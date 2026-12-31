import type { CatalogVariable } from '@policyengine/api-client';

import type { Variable } from '../types/Variable';
import { publicBasePrefixFromPath } from '../hooks/usePublicBasePrefix';
import { policyengine, servedCountry } from './apiClient';

/** What the Variables page shows for one country. */
export interface CountryVariables {
  variables: Record<string, Variable>;
  /** The UK's stored folder labels, by path. The US page names folders by their paths. */
  folderLabels: Record<string, string>;
}

// API v1 gives a default only for these types, so dates and text show none.
const TYPES_WITH_DEFAULTS = new Set(['float', 'int', 'bool', 'Enum']);

/** Rename a catalog variable's fields to the page's own. */
export function variableFromCatalog(variable: CatalogVariable): Variable {
  const valueType = variable.enum_values ? 'Enum' : variable.data_type;
  return {
    name: variable.name,
    label: variable.label ?? variable.name,
    documentation: variable.description,
    entity: variable.entity,
    valueType: valueType as Variable['valueType'],
    definitionPeriod: variable.definition_period ?? '',
    unit: variable.unit,
    moduleName: variable.module_name,
    isInputVariable: variable.is_input_variable ?? false,
    defaultValue: TYPES_WITH_DEFAULTS.has(valueType ?? '')
      ? variable.default_value as Variable['defaultValue']
      : null,
    // The client's lists are read-only; the page's own type is a plain list.
    adds: variable.adds && [...variable.adds],
    subtracts: variable.subtracts && [...variable.subtracts],
    hidden_input: variable.hidden_input ?? false,
    possibleValues: variable.enum_values?.map(({ value, label }) => ({ value, label: String(label ?? value) })),
  };
}

const variableCache = new Map<string, CountryVariables>();

/** Read and cache a country's variables, with the UK's modules and folder labels. */
export async function fetchVariables(country: string): Promise<CountryVariables> {
  const cached = variableCache.get(country);
  if (cached) return cached;

  const served = servedCountry(country);
  const readVariables = async () => Object.fromEntries(
    (await policyengine.getVariables(served)).variables.map((variable) => [variable.name, variableFromCatalog(variable)]),
  );
  let result: CountryVariables;
  if (served === 'uk') {
    const [variables, { version }, { nodes }] = await Promise.all([
      readVariables(),
      policyengine.getMetadata<{ version?: string }>(served),
      policyengine.getParameterSearchFile(served),
    ]);
    result = {
      variables: await withModuleNames(country, variables, version),
      folderLabels: Object.fromEntries(nodes.map(({ path, label }) => [path, label])),
    };
  } else {
    result = { variables: await readVariables(), folderLabels: {} };
  }

  variableCache.set(country, result);
  return result;
}

// The repository each country's module map must come from.
const MODULE_MAP_REPO: Record<string, string> = { uk: 'PolicyEngine/policyengine-uk' };
const MODULE_MAP_TIMEOUT_MS = 5000;

export interface ModuleMapSnapshot {
  source: { repo: string; version: string; commit: string };
  modules: Record<string, string>;
}

/** Fill missing modules from a class-to-module map; names it lacks stay unclassified. */
export function fillModuleNames(
  variables: Record<string, Variable>,
  modules: Record<string, string>,
  sourceCommit?: string,
): Record<string, Variable> {
  return Object.fromEntries(
    Object.entries(variables).map(([name, v]) => {
      if (v.moduleName) return [name, v];
      const moduleName = Object.hasOwn(modules, name) ? modules[name] : undefined;
      return typeof moduleName === 'string' && moduleName ? [name, { ...v, moduleName, sourceCommit }] : [name, v];
    }),
  );
}

/**
 * Whether a module map describes the variables an API response serves: it must
 * come from the country's repository, at the package version the API reports.
 */
export function moduleMapMatches(snapshot: unknown, country: string, apiVersion: unknown): snapshot is ModuleMapSnapshot {
  const s = snapshot as ModuleMapSnapshot | null;
  return (
    typeof apiVersion === 'string' &&
    apiVersion !== '' &&
    s?.source?.repo === MODULE_MAP_REPO[country] &&
    s.source.version === apiVersion &&
    typeof s.source.commit === 'string' &&
    /^[0-9a-f]{40}$/.test(s.source.commit) &&
    !!s.modules &&
    typeof s.modules === 'object' &&
    !Array.isArray(s.modules)
  );
}

/** Fill missing UK module names from the build-time map for the same release. */
async function withModuleNames(
  country: string,
  variables: Record<string, Variable>,
  apiVersion: unknown,
): Promise<Record<string, Variable>> {
  if (country !== 'uk' || !Object.values(variables).some((v) => !v.moduleName)) return variables;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const prefix = typeof window === 'undefined' ? '' : publicBasePrefixFromPath(window.location.pathname);
    const request = fetch(`${prefix}/variable-modules-${country}.json`, { signal: controller.signal })
      .then((res) => res.ok ? res.json() : null);
    // Bound both response and body reads even if the request ignores cancellation.
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, MODULE_MAP_TIMEOUT_MS);
    });
    const snapshot: unknown = await Promise.race([request, deadline]);
    return moduleMapMatches(snapshot, country, apiVersion)
      ? fillModuleNames(variables, snapshot.modules, snapshot.source.commit)
      : variables;
  } catch {
    return variables;
  } finally {
    clearTimeout(timer);
  }
}
