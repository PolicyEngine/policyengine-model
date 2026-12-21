import type { Parameter, ParameterNode } from '../types/Variable';

/** A last part of a name that names one case of a parameter, such as `CONTIGUOUS_US` or `1`. */
export const CASE_NAME = /^([A-Z][A-Z_0-9]+|\d+)$/;

/**
 * The logical parameter that a stored parameter belongs to, as the explorer
 * before API v2 counted them: a bracket's parameters, and values named in
 * capitals or by number, such as a region or a household size, belong to the
 * parameter they break down.
 */
export function logicalParameterOf(path: string): string {
  const parts = path.replace(/\[\d+\].*/, '').split('.');
  while (parts.length > 1 && CASE_NAME.test(parts.at(-1)!)) parts.pop();
  return parts.join('.');
}

/** How many logical parameters these parameters belong to. */
export function countLogicalParameters(paths: readonly string[]): number {
  return new Set(paths.map(logicalParameterOf)).size;
}

/** The logical parameters below a list of items, as a heading describes them. */
export interface ContentsCount {
  /** Every logical parameter below the items; null while a folder's count is unknown. */
  total: number | null;
  /** Folders that hold logical parameters of their own: a US heading's "programs", a UK heading's "groups". */
  folders: number;
  /** The logical parameters that the other items belong to. */
  singles: number;
}

/**
 * Count the logical parameters below a folder's items, and split them as the
 * explorer before API v2 did. A folder that holds two or more logical
 * parameters, or one item, counts as a folder of its own. Any other folder
 * holds the cases of one parameter: its brackets, or values named in
 * capitals or by number. Such a folder counts as that parameter, which its
 * neighbours may share, as a parameter directly inside does.
 */
export function countContents(
  items: readonly Parameter[],
  countOf: (folder: ParameterNode) => number | null,
): ContentsCount {
  let total: number | null = 0;
  let folders = 0;
  const singles = new Set<string>();
  for (const item of items) {
    if (item.type === 'parameter') {
      singles.add(logicalParameterOf(item.parameter));
      continue;
    }
    const count = countOf(item);
    if (count === null) {
      total = null;
      folders += 1;
    } else if (count >= 2 || (count === 1 && item.childCount === 1 && logicalParameterOf(item.parameter) === item.parameter)) {
      if (total !== null) total += count;
      folders += 1;
    } else if (count === 1) {
      singles.add(logicalParameterOf(item.parameter));
    }
  }
  return { total: total === null ? null : total + singles.size, folders, singles: singles.size };
}
