import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';

interface Stamp { model: string; computed?: string; commit: string }

export interface Checks {
  us: {
    taxsim: Stamp & { computed: string; years: { year: number; households: number; federal: number; state: number; stateWithoutRebates: number }[] };
    cbo: Stamp & { computed: string; median: number; within25: number; options: { name: string; ours: number; cbo: number; gap: number }[] };
  };
  uk: {
    twoChildLimit: Record<string, { ours: number; dwp: number; model: string; computed: string }>;
    obr: Stamp & { measures: number; computed: number; amounts: number; close: number };
  };
}

/** What scripts/extract_checks.py collected from the comparisons we publish. */
export function loadChecks(): Checks {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'checks.json'), 'utf8')) as Checks;
}
