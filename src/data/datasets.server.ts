import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Country } from '../hooks/useCountry';

export interface Dataset {
  name: string;
  households: number;
  year: number;
  repo: string;
}

type Release = { version: string } & Record<Country, { national: Dataset; local: Dataset }>;

export interface Datasets {
  fetchedAt: string;
  /** The policyengine release the calculator runs. */
  live: Release;
  latest: Release;
}

/** What scripts/fetch-metadata.js read from inside the two released packages. */
export function loadDatasets(directory = path.join(process.cwd(), 'public')): Datasets {
  return JSON.parse(readFileSync(path.join(directory, 'datasets.json'), 'utf8')) as Datasets;
}
