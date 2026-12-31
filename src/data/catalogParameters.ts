import type {
  CatalogDatedValue, CatalogDynamicParameters, CatalogParameter, CatalogParameterChild,
} from '@policyengine/api-client';

import type { Parameter, ParameterLeaf, ParameterValue } from '../types/Variable';
import { policyengine, servedCountry } from './apiClient';
import { countFolder } from './logicalParameters';

// The date that country packages give a value with no start, and the form
// API v2 stores it in.
const ALWAYS = '0000-01-01';
const STORED_ALWAYS = '0001-01-01';

const labelOrder = new Intl.Collator('en', { numeric: true });

/** Folders, parameters and search results are listed by label, with numbers in order ("Bracket 2" before "Bracket 10"). */
export function byLabel(first: { label: string }, second: { label: string }): number {
  return labelOrder.compare(first.label, second.label);
}

/** Parameters that abolish a program are left out of every view. */
export function isShown({ parameter }: { parameter: string }): boolean {
  return !parameter.includes('.abolition');
}

/** The last part of a path in words, such as "standard rate" or "bracket 1". */
export function pathWords(path: string): string {
  const bracket = /\[(\d+)\]$/.exec(path);
  return bracket ? `bracket ${Number(bracket[1]) + 1}` : path.split('.').at(-1)!.replace(/_/g, ' ');
}

function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function valuesByDate(values: readonly CatalogDatedValue[]): Record<string, ParameterValue> {
  return Object.fromEntries(values.map(({ start_date, value }) => {
    const date = start_date.slice(0, 10);
    return [
      date === STORED_ALWAYS ? ALWAYS : date,
      Array.isArray(value) ? value.map(String) : value as ParameterValue,
    ];
  }));
}

/** What a parameter's own record adds to its entry in a folder or a search. */
export type ParameterRecord = Pick<ParameterLeaf, 'description' | 'unit' | 'period' | 'values'>;

export function parameterRecord({ description, unit, period, values }: CatalogParameter): ParameterRecord {
  return { description, unit, period, values: valuesByDate(values) };
}

export function parameterFromChild(child: CatalogParameterChild): Parameter {
  const { path, label } = child;
  return child.type === 'node'
    ? {
      type: 'parameterNode', parameter: path, label, description: child.description,
      // An API v2 deployed before E8 · 1a leaves the count out.
      childCount: child.child_count ?? 0, logicalParameterCount: child.logical_parameter_count ?? null,
    }
    : {
      type: 'parameter', parameter: path, label,
      description: child.parameter?.description ?? null,
      unit: child.parameter?.unit ?? null, period: child.parameter?.period ?? null,
    };
}

const dynamicReads = new Map<string, Promise<CatalogDynamicParameters>>();

/** A country's dynamics with their values, read once. */
export function readDynamics(country: string): Promise<CatalogDynamicParameters> {
  const started = dynamicReads.get(country);
  if (started) return started;
  const reading = policyengine.getDynamicParameters(servedCountry(country));
  dynamicReads.set(country, reading);
  // A failed read is asked for again the next time that it's needed.
  reading.catch(() => dynamicReads.delete(country));
  return reading;
}

export function dynamicLeaf(dynamic: CatalogParameter): ParameterLeaf {
  return {
    type: 'parameter',
    parameter: dynamic.name,
    label: dynamic.label ?? pathWords(dynamic.name),
    ...parameterRecord(dynamic),
  };
}

/** The part of `path` directly below `folder`, such as ".rates" or "[0]". */
function nextPart(path: string, folder: string): string | null {
  if (!path.startsWith(folder)) return null;
  return /^(\.[^.[]+|\[\d+\])/.exec(path.slice(folder.length))?.[0] ?? null;
}

/**
 * The items directly inside a folder of dynamics. Folders are worked out from
 * the dynamics' names, because GET /v2/parameters/children leaves them out.
 * Their labels and descriptions come with the dynamics.
 */
export function dynamicChildren(
  { parameters, node_labels, node_descriptions }: CatalogDynamicParameters, folder: string,
): Parameter[] {
  const items = new Map<string, Parameter>();
  for (const dynamic of parameters) {
    const part = nextPart(dynamic.name, folder);
    if (!part || items.has(folder + part)) continue;
    const path = folder + part;
    const partsInside = new Set(parameters.map(({ name }) => nextPart(name, path)).filter(Boolean));
    const label = capitalized(node_labels[path] ?? pathWords(path));
    const namesInside = parameters.map(({ name }) => name)
      .filter((name) => nextPart(name, path) && isShown({ parameter: name }));
    items.set(path, partsInside.size
      ? {
        type: 'parameterNode', parameter: path, label, description: node_descriptions[path] ?? null,
        childCount: partsInside.size, logicalParameterCount: countFolder(path, namesInside),
      }
      : { ...dynamicLeaf(dynamic), label: capitalized(dynamic.label ?? pathWords(path)) });
  }
  return [...items.values()];
}
