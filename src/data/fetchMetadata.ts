import { createPolicyEngineApiClient } from '@policyengine/api-client';

import type { Metadata, Variable } from '../types/Variable';
import { publicBasePrefixFromPath } from '../hooks/usePublicBasePrefix';

// www.policyengine.org's dashboard API, which forwards metadata reads to the
// PolicyEngine Public API with PolicyEngine's credential.
const policyengine = createPolicyEngineApiClient();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rawCache = new Map<string, any>();
const metadataCache = new Map<string, Metadata>();

/** Fetch and cache a country's metadata `result` (shared with fetchPrograms). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchMetadataRaw(country: string = 'us'): Promise<any> {
  if (rawCache.has(country)) return rawCache.get(country)!;

  if (country !== 'us' && country !== 'uk') {
    throw new Error(`No metadata for country "${country}"`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await policyengine.getMetadata<any>(country);

  rawCache.set(country, result);
  return result;
}

/** Fetch and cache structured metadata (variables + parameters). */
export async function fetchMetadata(country: string = 'us'): Promise<Metadata> {
  if (metadataCache.has(country)) return metadataCache.get(country)!;

  const raw = await fetchMetadataRaw(country);

  const result: Metadata = {
    variables: await withModuleNames(country, raw.variables ?? {}, raw.version),
    parameters: raw.parameters ?? {},
  };

  metadataCache.set(country, result);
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
