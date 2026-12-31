import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Country } from '../hooks/useCountry';

export interface WorkedCase {
  pay: number;
  lines: { name: string; amount: number }[];
  net: number;
}

export interface WorkedExample {
  today: WorkedCase;
  raise: WorkedCase;
  reform: WorkedCase;
  year: number;
  computed: string;
  versions: Record<string, string>;
}

/** The families scripts/worked_examples.py computed with the published package. */
export function loadWorkedExample(country: Country): WorkedExample {
  const file = path.join(process.cwd(), 'data', 'worked-examples.json');
  return (JSON.parse(readFileSync(file, 'utf8')) as Record<Country, WorkedExample>)[country];
}
