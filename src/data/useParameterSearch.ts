import { useEffect, useMemo } from 'react';

import type { ParameterLeaf } from '../types/Variable';
import { policyengine, servedCountry } from './apiClient';
import { dynamicLeaf, isShown, pathWords, readDynamics } from './catalogParameters';
import { createReadStore, readInto, useReads } from './readStore';
import { ROOT_FOLDER } from './useParameterFolder';

const searchReads = createReadStore<ParameterLeaf[]>();
const labelOrder = new Intl.Collator('en');

/** Every parameter that a search can find, in the order of their labels. */
async function readSearchList(country: string): Promise<void> {
  await readInto(searchReads, country, async () => {
    const [file, dynamics] = await Promise.all([
      policyengine.getParameterSearchFile(servedCountry(country)),
      readDynamics(country),
    ]);
    const listed = [
      ...file.parameters,
      // The file gives no unit or description for a parameter that a reform can't change.
      ...file.other_parameters.map((entry) => ({ ...entry, unit: null, description: null })),
    ].map(({ path, label, unit, description }): ParameterLeaf => ({
      type: 'parameter', parameter: path, label: label ?? pathWords(path), unit, description,
    }));
    const listedDynamics = dynamics.parameters
      .filter(({ name }) => name.startsWith(`${ROOT_FOLDER}.`))
      .map(dynamicLeaf);
    return [...listed, ...listedDynamics].filter(isShown).sort((first, second) => labelOrder.compare(first.label, second.label));
  });
}

export interface ParameterSearch {
  /** The parameters that match every word; null until the list is read. */
  results: ParameterLeaf[] | null;
  error: string | null;
  retry: () => void;
}

/** Search a country's parameters. The list is read at the first search, and kept. */
export function useParameterSearch(country: string, search: string): ParameterSearch {
  const read = useReads(searchReads).get(country);

  useEffect(() => {
    if (search && !searchReads.current().has(country)) void readSearchList(country);
  }, [country, search]);

  const results = useMemo(() => {
    if (!search || read?.phase !== 'ready') return null;
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return read.result.filter((parameter) => {
      const text = [parameter.parameter, parameter.label, parameter.description ?? '', parameter.unit ?? '']
        .join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [read, search]);

  return {
    results,
    error: read?.phase === 'failed' ? read.message : null,
    retry: () => void readSearchList(country),
  };
}
