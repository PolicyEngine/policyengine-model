import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface Checks {
  us: {
    taxsim: {
      model: string;
      computed: string;
      years: { year: number; households: number; federal: number; state: number; stateWithinOnePercent: number; stateWithoutRebates: number }[];
      /** For the last year: the states that agree least, and how many agree for 95% or more. */
      lowestStates: { state: string; share: number }[];
      statesAbove95: number;
    };
    cbo: {
      model: string;
      computed: string;
      median: number;
      within25: number;
      numberedOptions: number;
      options: { name: string; ours: number; cbo: number; gap: number }[];
    };
  };
  uk: {
    twoChildLimit: Record<'children_ahc' | 'individuals_ahc' | 'children_bhc', { ours: number; dwp: number; model: string; computed: string }>;
    obr: {
      model: string;
      measures: number;
      measuresEstimated: number;
      bothZero: number;
      amounts: number;
      amountsPartOnly: number;
      close: number;
    };
  };
}

/** What scripts/extract_checks.py collected from the comparisons we publish. */
export function loadChecks(): Checks {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'checks.json'), 'utf8')) as Checks;
}
