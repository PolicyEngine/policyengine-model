import type { Program } from '../types/Program';
import type { Country } from '../hooks/useCountry';
import { publicBasePrefixFromPath } from '../hooks/usePublicBasePrefix';
import { isRecord, transformPrograms } from './programRegistry';

export type ProgramsSource =
  | {
      kind: 'snapshot';
      repo: string;
      branch: string;
      commit: string;
      fetchedAt: string;
      version: string;
      apiVersion?: string;
    }
  | { kind: 'fallback' };

export interface ProgramsWithSource {
  programs: Program[];
  source: ProgramsSource;
}

const cache = new Map<string, ProgramsWithSource>();

export async function fetchProgramsWithSource(country: Country = 'us'): Promise<ProgramsWithSource> {
  const prefix = typeof window === 'undefined'
    ? ''
    : publicBasePrefixFromPath(window.location.pathname);
  const cacheKey = `${prefix}:${country}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey)!;

  const repo = `PolicyEngine/policyengine-${country}`;
  const githubBase = (ref: string) =>
    `https://github.com/${repo}/tree/${ref}/policyengine_${country}`;

  try {
    const response = await fetch(`${prefix}/programs-${country}.json`);
    if (!response.ok) throw new Error(`Snapshot returned ${response.status}`);
    const snapshot: unknown = await response.json();
    if (!isRecord(snapshot) || !isRecord(snapshot.source)) {
      throw new Error('Snapshot has no source');
    }
    const { source, version } = snapshot;
    if (source.repo !== repo ||
      typeof source.branch !== 'string' || !source.branch ||
      typeof source.commit !== 'string' || !source.commit ||
      typeof source.fetchedAt !== 'string' || !Number.isFinite(Date.parse(source.fetchedAt)) ||
      typeof version !== 'string' || !version) {
      throw new Error('Snapshot has invalid provenance');
    }
    const result: ProgramsWithSource = {
      programs: transformPrograms(snapshot.programs, githubBase(source.commit)),
      source: {
        kind: 'snapshot', repo, branch: source.branch, commit: source.commit,
        fetchedAt: source.fetchedAt, version,
        apiVersion: typeof snapshot.apiVersion === 'string' ? snapshot.apiVersion : undefined,
      },
    };
    cache.set(cacheKey, result);
    return result;
  } catch (err) {
    console.warn(`Failed to load ${country} program snapshot:`, err);
    // The bundled fallback registry is the US one; never show it for another country.
    if (country !== 'us') return { programs: [], source: { kind: 'fallback' } };
    const { programs } = await import('./programs');
    return { programs, source: { kind: 'fallback' } };
  }
}

/** Retain the programs-only interface used by the parameter and variable lists. */
export async function fetchPrograms(country: Country = 'us'): Promise<Program[]> {
  return (await fetchProgramsWithSource(country)).programs;
}
