import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Country } from '../hooks/useCountry';
import { buildCoverageRows, type CoverageRow, type Review, type Unlisted } from './coverage';
import { isRecord, transformPrograms } from './programRegistry';

interface ReviewFile {
  /** The release somebody read each entry's code in, and when. */
  version: string;
  date: string;
  entries: Review;
  unlisted?: Unlisted[];
}

export interface Coverage {
  rows: CoverageRow[];
  /** The release the calculator on policyengine.org runs. */
  liveVersion: string;
  /** The defaults scripts/page-defaults.js names, as that release sets them. */
  assumptions: Record<string, number>;
  latestVersion: string;
  /** The release whose code we checked each entry against. */
  checked: { version: string; date: string };
  /** When the build read both registries. */
  readAt: string;
}

/**
 * Reads the registries that scripts/fetch-metadata.js saved for this build.
 * Throws when either is missing: the page must never show an older list
 * without saying so.
 */
export function loadCoverage(
  country: Country,
  directory = path.join(process.cwd(), 'public'),
  reviewFile = path.join(process.cwd(), 'data', 'coverage-review.json'),
): Coverage {
  const review = (JSON.parse(readFileSync(reviewFile, 'utf8')) as Record<Country, ReviewFile>)[country];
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
      review.entries,
      review.unlisted,
    ),
    liveVersion: String(snapshot.live.version),
    assumptions: (snapshot.live.assumptions ?? {}) as Record<string, number>,
    latestVersion: String(snapshot.version),
    checked: { version: review.version, date: review.date },
    readAt: String(snapshot.source.fetchedAt),
  };
}
