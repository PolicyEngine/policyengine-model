import { useEffect } from 'react';

import type { Parameter, ParameterNode } from '../types/Variable';
import { policyengine, servedCountry } from './apiClient';
import { dynamicChildren, isShown, parameterFromChild, readDynamics } from './catalogParameters';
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

const labelOrder = new Intl.Collator('en', { numeric: true });

async function readFolder(country: string, path: string): Promise<void> {
  await readInto(folderReads, folderKey(country, path), async () =>
    (await readItems(country, path)).filter(isShown).sort((first, second) => labelOrder.compare(first.label, second.label)));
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
 * The folders shown for the ones opened: a folder that holds nothing but one
 * other folder is skipped for that one, as far as they have been read.
 */
export function useShownFolders(country: string, opened: ParameterNode[]): ParameterNode[] {
  const reads = useReads(folderReads);
  return opened.map((folder) => {
    for (;;) {
      const read = reads.get(folderKey(country, folder.parameter));
      const onlyItem = read?.phase === 'ready' && read.result.length === 1 ? read.result[0] : null;
      if (onlyItem?.type !== 'parameterNode' || onlyItem.parameter.endsWith(']')) return folder;
      folder = onlyItem;
    }
  });
}
