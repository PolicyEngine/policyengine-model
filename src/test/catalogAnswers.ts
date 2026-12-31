import { vi } from 'vitest';
import type { CatalogParameterChild, CatalogVariable } from '@policyengine/api-client';

/** www.policyengine.org's routes that the explorers read, and this app's own files. */
export const ROUTES = {
  children: '/api/metadata/v2/parameters/children',
  values: '/api/metadata/v2/model-catalog/parameters',
  dynamics: '/api/metadata/v2/model-catalog/dynamic-parameters',
  searchFile: '/api/metadata/v2/parameters/search-file',
  variables: '/api/metadata/v2/model-catalog/variables',
  version: '/api/metadata/uk',
  moduleMap: '/variable-modules-uk.json',
} as const;

const VERSION = '6.25.2';
const DYNAMIC_PREFIXES = ['gov.simulation.', 'gov.dynamic.', 'simulation.'];

interface StoredParameter {
  label?: string | null;
  description?: string | null;
  unit?: string | null;
  period?: string | null;
  /** Values by start date. */
  values?: Record<string, unknown>;
}

export interface StoredCatalog {
  parameters?: Record<string, StoredParameter>;
  folders?: Record<string, { label?: string; description?: string }>;
  /** Parameters that a reform can't change, which the search file lists by label only. */
  notChangeable?: string[];
  variables?: (Partial<CatalogVariable> & { name: string })[];
  countryPackageVersion?: string;
  moduleMap?: unknown;
  /** Parameters in a folder that the catalog no longer holds when their values are read. */
  removed?: string[];
  /** Routes that fail until `answerAgain` is called for them. */
  refused?: string[];
  /** Answer folders without `logical_parameter_count`, as an API v2 deployed before E8 · 1a does. */
  withoutCounts?: boolean;
}

const isDynamic = (name: string) => DYNAMIC_PREFIXES.some((prefix) => name.startsWith(prefix));
const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('.'), path.lastIndexOf('['), 0));
const isBelow = (name: string, folder: string) => name.startsWith(`${folder}.`) || name.startsWith(`${folder}[`);

/**
 * The logical parameter that a stored parameter belongs to, by the rule of the explorer
 * before API v2 (`getParameterGroup`): drop a bracket and what follows it, then each
 * last part of the name in capitals or digits.
 */
function logicalParameterOf(name: string): string {
  const parts = name.replace(/\[\d+\].*/, '').split('.');
  while (parts.length > 1 && /^([A-Z][A-Z_0-9]+|\d+)$/.test(parts.at(-1)!)) parts.pop();
  return parts.join('.');
}
const displayed = (label: string) => {
  const words = label.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const inOneAnswer = (result: unknown) => Response.json({ status: 'ok', message: null, result });

/** Answer `fetch` as the website's routes would for a catalog that holds these records. */
export function serveCatalog(stored: StoredCatalog) {
  const { parameters = {}, folders = {}, notChangeable = [], removed = [] } = stored;
  const names = Object.keys(parameters);
  const refused = new Set(stored.refused);
  const refusedFolders = new Set<string>();
  const requests: URL[] = [];
  const heldBack = new Map<string, Promise<void>>();

  const childPaths = new Map<string, Set<string>>();
  for (const name of names.filter((candidate) => !isDynamic(candidate))) {
    for (let path = name; path; path = parentOf(path)) {
      childPaths.set(parentOf(path), (childPaths.get(parentOf(path)) ?? new Set()).add(path));
    }
  }

  /**
   * What E8 · 1a stores at catalog publication: the logical parameters whose key is the
   * folder or below it, as `master`'s folder cards counted them, or 1 for a folder that
   * holds only parts of a logical parameter above it, such as a bracket.
   */
  const storedCount = (folder: string) => {
    const keys = new Set(names.filter((name) => !isDynamic(name) && !name.includes('.abolition') && isBelow(name, folder))
      .map(logicalParameterOf));
    const atOrBelow = [...keys].filter((key) => key === folder || isBelow(key, folder)).length;
    return atOrBelow || Math.min(keys.size, 1);
  };
  const summary = (name: string) => ({
    id: `id of ${name}`, name, label: parameters[name].label ?? null,
    description: parameters[name].description ?? null, data_type: 'float',
    unit: parameters[name].unit ?? null, period: parameters[name].period ?? null,
    economy: true, household: true,
  });
  const record = (name: string) => ({
    ...summary(name),
    values: Object.entries(parameters[name].values ?? {})
      .map(([startDate, value]) => ({ start_date: `${startDate}T00:00:00Z`, end_date: null, value })),
  });
  const child = (path: string): CatalogParameterChild => {
    const inside = childPaths.get(path);
    const bracket = /\[(\d+)\]$/.exec(path);
    const entry = inside ? folders[path] : parameters[path];
    return {
      path,
      label: bracket ? `Bracket ${Number(bracket[1]) + 1}` : displayed(entry?.label ?? path.split('.').at(-1)!),
      type: inside ? 'node' : 'parameter',
      child_count: inside?.size ?? null,
      logical_parameter_count: inside ? storedCount(path) : null,
      // A folder's description; a parameter's own is in `parameter`.
      description: inside ? entry?.description ?? null : null,
      parameter: inside ? null : summary(path),
    };
  };
  const answeredChild = (path: string) => {
    const answer = child(path);
    if (!stored.withoutCounts) return answer;
    return Object.fromEntries(Object.entries(answer).filter(([field]) => field !== 'logical_parameter_count'));
  };

  const answers: Record<string, (query: URLSearchParams) => Response> = {
    [ROUTES.children]: (query) => {
      const offset = Number(query.get('offset') ?? 0);
      const limit = Number(query.get('limit') ?? 500);
      const all = [...childPaths.get(query.get('parent_path') ?? '') ?? []].sort();
      return inOneAnswer({
        items: all.slice(offset, offset + limit).map(answeredChild),
        policyengine_version: VERSION, offset, limit, has_more: offset + limit < all.length,
      });
    },
    [ROUTES.values]: (query) => {
      const asked = query.getAll('name');
      const isHeld = (name: string) => name in parameters && !removed.includes(name);
      return inOneAnswer({
        policyengine_version: VERSION, catalog_format: 2, node_labels: {},
        parameters: asked.filter(isHeld).map(record),
        missing_names: asked.filter((name) => !isHeld(name)),
      });
    },
    [ROUTES.dynamics]: () => inOneAnswer({
      policyengine_version: VERSION, catalog_format: 2,
      parameters: names.filter(isDynamic).map(record),
      node_labels: Object.fromEntries(Object.entries(folders).map(([path, { label }]) => [path, label ?? null])),
      node_descriptions: Object.fromEntries(Object.entries(folders).map(([path, { description }]) => [path, description ?? null])),
    }),
    [ROUTES.searchFile]: (query) => {
      const listed = names.filter((name) => !isDynamic(name));
      return Response.json({
        format: 2, country_id: query.get('country_id'), policyengine_version: VERSION,
        parameters: listed.filter((name) => !notChangeable.includes(name)).map((name) => ({
          path: name, label: parameters[name].label ?? null, unit: parameters[name].unit ?? null,
          description: parameters[name].description ?? null, editable: true,
        })),
        other_parameters: listed.filter((name) => notChangeable.includes(name))
          .map((name) => ({ path: name, label: parameters[name].label ?? null })),
        nodes: Object.entries(folders).filter(([, { label }]) => label).map(([path, { label }]) => ({ path, label })),
      });
    },
    [ROUTES.variables]: () => inOneAnswer({
      policyengine_version: VERSION, catalog_format: 2, part_parameter_values: {},
      variables: (stored.variables ?? []).map(catalogVariable),
    }),
    [ROUTES.version]: () => inOneAnswer({ version: stored.countryPackageVersion }),
    [ROUTES.moduleMap]: () => Response.json(stored.moduleMap ?? null),
  };

  vi.mocked(fetch).mockImplementation(async (input) => {
    const url = new URL(String(input), 'https://this.app');
    const answer = answers[url.pathname];
    if (!answer) throw new TypeError(`Failed to fetch ${url.pathname}`);
    requests.push(url);
    await heldBack.get(url.pathname);
    const refusedFolder = url.pathname === ROUTES.children && refusedFolders.has(url.searchParams.get('parent_path') ?? '');
    if (refused.has(url.pathname) || refusedFolder) {
      return Response.json({ status: 'error', message: 'The API did not answer in time.', result: null }, { status: 504 });
    }
    return answer(url.searchParams);
  });

  const asked = (route: string) => requests.filter(({ pathname }) => pathname === route);
  return {
    /** The folders asked for, in order, once for each request. */
    foldersRead: () => asked(ROUTES.children).map(({ searchParams }) => searchParams.get('parent_path')),
    /** The names in each request for values, in order. */
    valuesRead: () => asked(ROUTES.values).map(({ searchParams }) => searchParams.getAll('name')),
    count: (route: string) => asked(route).length,
    refuse: (route: string) => { refused.add(route); },
    answerAgain: (route: string) => { refused.delete(route); },
    /** Fail the reads of one folder's contents until `answerFolderAgain` is called for it. */
    refuseFolder: (path: string) => { refusedFolders.add(path); },
    answerFolderAgain: (path: string) => { refusedFolders.delete(path); },
    /** Keep a route's requests waiting until the returned function is called. */
    holdBack: (route: string) => {
      let release = () => {};
      heldBack.set(route, new Promise((resolve) => { release = resolve; }));
      return () => { heldBack.delete(route); release(); };
    },
  };
}

/** A catalog variable with every field, as GET /v2/model-catalog/variables gives it. */
export function catalogVariable(fields: Partial<CatalogVariable> & { name: string }): CatalogVariable {
  return {
    id: `id of ${fields.name}`, label: null, entity: 'person', description: null, data_type: 'float',
    possible_values: null, default_value: 0, adds: null, subtracts: null, is_input_variable: false,
    hidden_input: false, module_name: null, adds_parameter_path: null, subtracts_parameter_path: null,
    enum_values: null, unit: null, definition_period: 'year', ...fields,
  };
}
