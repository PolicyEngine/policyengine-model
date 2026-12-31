import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Country } from '../hooks/useCountry';
import { buildCoverageRows, type CoverageRow } from './coverage';
import { isRecord, transformPrograms } from './programRegistry';

export interface Coverage {
  rows: CoverageRow[];
  /** The release the calculator on policyengine.org runs. */
  liveVersion: string;
  latestVersion: string;
  /** When the build read both registries. */
  readAt: string;
}

/**
 * Reads the registries that scripts/fetch-metadata.js saved for this build.
 * Throws when either is missing: the page must never show an older list
 * without saying so.
 */
export function loadCoverage(country: Country, directory = path.join(process.cwd(), 'public')): Coverage {
  const file = path.join(directory, `programs-${country}.json`);
  const snapshot: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isRecord(snapshot) || !isRecord(snapshot.source) || !isRecord(snapshot.live)) {
    throw new Error(`${file} lacks the calculator's program list`);
  }
  const base = `https://github.com/PolicyEngine/policyengine-${country}/tree/${snapshot.source.commit}/policyengine_${country}`;
  return {
    rows: buildCoverageRows(
      country,
      transformPrograms(snapshot.live.programs, base),
      transformPrograms(snapshot.programs, base),
    ),
    liveVersion: String(snapshot.live.version),
    latestVersion: String(snapshot.version),
    readAt: String(snapshot.source.fetchedAt),
  };
}
