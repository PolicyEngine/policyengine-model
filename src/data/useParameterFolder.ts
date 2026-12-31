import { useEffect } from 'react';

import type { Parameter, ParameterNode } from '../types/Variable';
import { policyengine, servedCountry } from './apiClient';
import { byLabel, dynamicChildren, isShown, parameterFromChild, readDynamics } from './catalogParameters';
import { CASE_NAME } from './logicalParameters';
import { createReadStore, readInto, useReads } from './readStore';

/** The folder that holds every parameter the explorer shows. */
export const ROOT_FOLDER = 'gov';

const folderReads = createReadStore<Parameter[]>();
const folderKey = (country: string, path: string) => `${country}:${path}`;

async function readItems(country: string, path: string): Promise<Parameter[]> {
  const readChildren = async () =>
    (await policyengine.getParameterChildren(servedCountry(country), path)).map(parameterFromChild);
  if (path === ROOT_FOLDER) {
    const [children, dynamics] = await Promise.all([readChildren(), readDynamics(country)]);
    return [...children, ...dynamicChildren(dynamics, path)];
  }
  const dynamicItems = dynamicChildren(await readDynamics(country), path);
  return dynamicItems.length > 0 ? dynamicItems : readChildren();
}

/** A folder that holds no parameter the page counts, such as one of data files only, is hidden, as before. */
const holdsParameters = (item: Parameter) => item.type !== 'parameterNode' || item.logicalParameterCount !== 0;

async function readFolder(country: string, path: string): Promise<void> {
  await readInto(folderReads, folderKey(country, path), async () =>
    (await readItems(country, path)).filter((item) => isShown(item) && holdsParameters(item)).sort(byLabel));
}

export interface ParameterFolder {
  /** What is directly inside the folder; null until it is read. */
  items: Parameter[] | null;
  error: string | null;
  retry: () => void;
}

/** One folder's items, read the first time that the folder is opened. */
export function useParameterFolder(country: string, path: string | null): ParameterFolder {
  const read = useReads(folderReads).get(folderKey(country, path ?? ''));

  useEffect(() => {
    if (path !== null && !folderReads.current().has(folderKey(country, path))) void readFolder(country, path);
  }, [country, path]);

  return {
    items: read?.phase === 'ready' ? read.result : null,
    error: read?.phase === 'failed' ? read.message : null,
    retry: () => { if (path !== null) void readFolder(country, path); },
  };
}

/**
 * Whether a folder's items are the cases of one parameter: its brackets, or
 * values named in capitals or by number, judged by the last part of each item
 * directly inside. The explorer before API v2 listed such cases as one group
 * of parameters and never skipped into them, so a folder holding only such a
 * folder is not skipped either.
 */
function breaksOneParameterDown(items: Parameter[]): boolean {
  return items.length > 0 && items.every(({ parameter }) =>
    parameter.endsWith(']') || CASE_NAME.test(parameter.slice(parameter.lastIndexOf('.') + 1)));
}

export interface ShownFolders {
  /** The folder shown for each one opened. */
  folders: ParameterNode[];
  /** False while a folder is read to decide whether to skip to it. */
  settled: boolean;
}

/**
 * The folders shown for the ones opened: a folder that holds nothing but one
 * other folder is skipped for that one, unless that one breaks one parameter
 * down. The inner folder is read before the skip is decided. A folder in
 * `kept`, which the visitor saw as a page and opened a card from, is never
 * skipped, so going back to it shows that page again.
 */
export function useShownFolders(
  country: string, opened: ParameterNode[], kept: readonly string[] = [],
): ShownFolders {
  const reads = useReads(folderReads);
  const deciding: string[] = [];
  const folders = opened.map((folder) => {
    for (;;) {
      if (kept.includes(folder.parameter)) return folder;
      const read = reads.get(folderKey(country, folder.parameter));
      const onlyItem = read?.phase === 'ready' && read.result.length === 1 ? read.result[0] : null;
      if (onlyItem?.type !== 'parameterNode' || onlyItem.parameter.endsWith(']')) return folder;
      const inner = reads.get(folderKey(country, onlyItem.parameter));
      if (inner === undefined || inner.phase === 'loading') {
        deciding.push(onlyItem.parameter);
        return folder;
      }
      // A folder that can't be read stays a card, which shows its error when opened.
      if (inner.phase === 'failed' || breaksOneParameterDown(inner.result)) return folder;
      folder = onlyItem;
    }
  });

  const decidingPaths = deciding.join('\n');
  useEffect(() => {
    for (const path of decidingPaths ? decidingPaths.split('\n') : []) {
      if (!folderReads.current().has(folderKey(country, path))) void readFolder(country, path);
    }
  }, [country, decidingPaths]);

  return { folders, settled: deciding.length === 0 };
}
