import { useEffect } from 'react';

import type { ParameterLeaf } from '../types/Variable';
import { policyengine, servedCountry } from './apiClient';
import { parameterRecord, type ParameterRecord } from './catalogParameters';
import { createReadStore, useReads, type Read } from './readStore';

const MOST_NAMES_PER_READ = 50;

const valueReads = createReadStore<ParameterRecord>();
const valueKey = (country: string, name: string) => `${country}:${name}`;

async function readValues(country: string, names: string[]): Promise<void> {
  const record = (readFor: (name: string) => Read<ParameterRecord>) =>
    valueReads.record(names.map((name) => [valueKey(country, name), readFor(name)]));
  record(() => ({ phase: 'loading' }));
  try {
    const { parameters } = await policyengine.getParameters(servedCountry(country), names);
    const byName = new Map(parameters.map((parameter) => [parameter.name, parameter]));
    record((name) => {
      const parameter = byName.get(name);
      return parameter
        ? { phase: 'ready', result: parameterRecord(parameter) }
        : { phase: 'failed', message: `The catalog has no parameter "${name}"` };
    });
  } catch (error) {
    console.warn('Failed to read parameter values:', error);
    record(() => ({ phase: 'failed', message: String(error) }));
  }
}

/**
 * The parameters with their values, units, periods and descriptions. `values`
 * is absent while they load, and empty when they can't be read. Each parameter
 * is asked for once; one that already has values, as every dynamic does, never.
 */
export function useParameterValues(country: string, parameters: ParameterLeaf[]): ParameterLeaf[] {
  const reads = useReads(valueReads);

  useEffect(() => {
    const unread = parameters
      .filter(({ parameter, values }) => !values && !valueReads.current().has(valueKey(country, parameter)))
      .map(({ parameter }) => parameter);
    for (let start = 0; start < unread.length; start += MOST_NAMES_PER_READ) {
      void readValues(country, unread.slice(start, start + MOST_NAMES_PER_READ));
    }
  }, [country, parameters]);

  return parameters.map((parameter) => {
    const read = reads.get(valueKey(country, parameter.parameter));
    if (read?.phase === 'ready') return { ...parameter, ...read.result };
    return read?.phase === 'failed' ? { ...parameter, values: {} } : parameter;
  });
}
