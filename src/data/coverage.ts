import type { CoverageStatus, Program } from '../types/Program';
import type { Country } from '../hooks/useCountry';
import {
  ALL_STATES,
  STATE_NAMES,
  UNIVERSAL_STATE_PROGRAMS,
  getJurisdiction,
  localCoverageState,
} from './programStatus';

/**
 * Coverage as a reader needs it: what the calculator on policyengine.org
 * covers today, with what a newer release adds marked as such.
 */
export type CoverageLabel = 'calculated' | 'entered' | 'building' | 'newer';

/** What somebody found who read one entry's code in the release the calculator runs. */
export interface Reviewed {
  label: Exclude<CoverageLabel, 'newer'>;
  sentence: string;
  /** The official name, where the registry's own is wrong. */
  name?: string;
  /** The year the program stopped paying or taking applications, for one that has ended. */
  ended?: string;
  /** Where the release calculates it, where the registry's own place is wrong. */
  where?: string;
  /** We work out an amount, and household income leaves it out. */
  outsideIncome?: boolean;
  /** The app’s household form has no field for an amount this needs. */
  packageOnly?: boolean;
  states?: Record<string, { label?: Exclude<CoverageLabel, 'newer'>; note?: string }>;
}
export type Review = Record<string, Reviewed>;

/** Something the release counts that its own registry leaves out. */
export interface Unlisted extends Reviewed { id: string; name: string; area: string; where: string }

export interface PlaceCoverage {
  code: string;
  label: CoverageLabel;
  name?: string;
  note?: string;
}

export interface CoverageRow {
  id: string;
  name: string;
  fullName: string;
  area: string;
  scope: 'national' | 'region' | 'local';
  where: string;
  label: CoverageLabel;
  /** What we calculate and what is missing, in a reader's words. */
  note?: string;
  /** Other words a reader may search for. */
  also?: string;
  ended?: string;
  outsideIncome?: boolean;
  packageOnly?: boolean;
  /** US only: the states the entry reaches, each with its own label. */
  places?: PlaceCoverage[];
}

/**
 * The registry also tells complete from partial. Nearly every tax leaves out
 * something, so the page names what is missing and doesn't grade it.
 */
const LABEL: Record<CoverageStatus, CoverageLabel> = {
  complete: 'calculated',
  partial: 'calculated',
  inProgress: 'building',
  notStarted: 'building',
};

/** Most useful first: a place reads calculated when any of its entries is. */
const USEFUL: CoverageLabel[] = ['calculated', 'entered', 'building', 'newer'];
const best = (a: CoverageLabel, b: CoverageLabel) => (USEFUL.indexOf(a) <= USEFUL.indexOf(b) ? a : b);

const UNEMPLOYMENT = /^[a-z]{2}_(ui|uc|unemployment_insurance)$/;
const CODE_BY_NAME = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name, code]));

function stateCode(program: Program): string | null {
  const coverage = (program.coverage ?? '').trim();
  if (STATE_NAMES[coverage]) return coverage;
  return CODE_BY_NAME.get(coverage) ?? null;
}

/** Familiar names of credits that sit inside a broader entry. */
const ALSO: Record<string, string> = {
  federal_income_tax: 'Child Tax Credit CTC Earned Income Tax Credit EITC standard deduction capital gains tax',
  income_tax: 'personal allowance dividend tax savings tax',
};

/** A label a reader can rely on today. */
const inUse = (label: CoverageLabel) => label === 'calculated' || label === 'entered';

/** The registry gives Head Start as "US, WA": nationwide, with Washington's own extras. */
const isNationwide = (program: Program) =>
  UNIVERSAL_STATE_PROGRAMS.has(program.id) || /^US,/.test(program.coverage ?? '');

function statePlaces(program: Program, review?: Reviewed): Map<string, PlaceCoverage> | null {
  const own = program.stateImplementations ?? [];
  const everywhere = program.hasStateVariation || isNationwide(program);
  const label = review?.label ?? LABEL[program.status];
  // A list of states limits the entry to them, unless national rules apply too.
  if (!own.length && !everywhere) return null;
  const places = new Map<string, PlaceCoverage>();
  if (isNationwide(program) || !own.length) {
    for (const code of ALL_STATES) places.set(code, { code, label });
  }
  const seen = new Set<string>();
  for (const entry of own) {
    const own = review?.states?.[entry.state]?.label ?? LABEL[entry.status];
    const before = seen.has(entry.state) ? places.get(entry.state) : undefined;
    const names = [entry.name, entry.fullName].filter((name, i, all) => name && all.indexOf(name) === i).join(', ');
    seen.add(entry.state);
    places.set(entry.state, {
      code: entry.state,
      label: best(isNationwide(program) ? label : before?.label ?? own, own),
      name: [before?.name, names].filter(Boolean).join('; ') || undefined,
      note: review?.states?.[entry.state]?.note,
    });
  }
  return places;
}

function whereText(places: PlaceCoverage[]): string {
  const now = places.filter(place => inUse(place.label));
  if (now.length === ALL_STATES.length) return 'Every state and DC';
  if (now.length === 0) return places.length === ALL_STATES.length ? 'Every state and DC' : places.map(place => STATE_NAMES[place.code] ?? place.code).join(', ');
  if (now.length <= 3) return now.map(place => STATE_NAMES[place.code] ?? place.code).join(', ');
  // DC counts as a place here, not as a state.
  const states = now.filter(place => place.code !== 'DC').length;
  return states === now.length ? `${states} states` : `${states} states and DC`;
}

/** What every row says, from the review where it covers this entry. */
function describe(program: Program, live: Program | undefined, review: Reviewed | undefined) {
  const current = live ?? program;
  return {
    id: program.id,
    name: review?.name ?? current.name,
    fullName: review?.name ?? current.fullName,
    area: current.category ?? 'Other',
    label: live ? review?.label ?? LABEL[live.status] : ('newer' as const),
    note: live ? review?.sentence : undefined,
    also: ALSO[program.id],
    ended: live ? review?.ended : undefined,
    outsideIncome: live ? review?.outsideIncome : undefined,
    packageOnly: live ? review?.packageOnly : undefined,
  };
}

function usRow(program: Program, live: Program | undefined, review?: Reviewed): CoverageRow {
  const current = { ...(live ?? program), ...(review?.where && { coverage: review.where }) };
  const base = describe(program, live, review);
  const state = stateCode(current);
  if (state) {
    return {
      ...base,
      scope: 'region',
      where: STATE_NAMES[state],
      places: [{ code: state, label: base.label }],
    };
  }
  if (getJurisdiction(current) === 'local') {
    const code = localCoverageState(current.coverage);
    // "Denver, CO" already names its state, so spell it out once.
    const place = code ? current.coverage!.replace(new RegExp(`, ${code}$`), '') : current.coverage;
    return {
      ...base,
      scope: 'local',
      where: [place, code && !place?.includes(STATE_NAMES[code]) ? STATE_NAMES[code] : null]
        .filter(Boolean).join(', '),
      places: code ? [{ code, label: base.label }] : undefined,
    };
  }
  const today = live ? statePlaces(live, review) : null;
  const latest = statePlaces(program);
  if (!today && !latest) return { ...base, scope: 'national', where: 'Nationwide' };
  const places = new Map(today ?? []);
  for (const [code, place] of latest ?? []) {
    if (!places.has(code)) places.set(code, { ...place, label: 'newer' });
  }
  const sorted = [...places.values()].sort((a, b) =>
    (STATE_NAMES[a.code] ?? a.code).localeCompare(STATE_NAMES[b.code] ?? b.code));
  return { ...base, scope: 'national', where: whereText(sorted), places: sorted };
}

/** Each state runs its own unemployment insurance; one row holds them all. */
function groupUnemployment(rows: CoverageRow[]): CoverageRow[] {
  const mine = rows.filter(row => UNEMPLOYMENT.test(row.id) && row.places?.length === 1);
  if (mine.length < 2) return rows;
  const places = new Map<string, PlaceCoverage>();
  for (const row of mine) {
    const place = { ...row.places![0], name: row.name, note: row.note };
    const before = places.get(place.code);
    // A renamed entry appears once under its old id and once as newer.
    if (!before || before.label === 'newer') places.set(place.code, place);
  }
  const sorted = [...places.values()].sort((a, b) => STATE_NAMES[a.code].localeCompare(STATE_NAMES[b.code]));
  const now = sorted.filter(place => place.label !== 'newer');
  const grouped: CoverageRow = {
    id: 'unemployment_insurance',
    name: 'Unemployment insurance',
    fullName: 'State unemployment insurance',
    area: 'Benefits',
    scope: 'national',
    where: whereText(sorted),
    label: now.length ? now.map(place => place.label).reduce(best) : 'newer',
    note: 'We estimate the weekly benefit in these states from the past wages you enter, and in New Jersey and Pennsylvania the weeks you worked. We don’t check why you left your job. Household income counts only the unemployment benefits you enter.',
    places: sorted,
  };
  return [...rows.filter(row => !mine.includes(row)), grouped];
}

function ukRow(program: Program, live: Program | undefined, review?: Reviewed): CoverageRow {
  const where = review?.where ?? (live ?? program).coverage ?? 'UK';
  return { ...describe(program, live, review), scope: where === 'UK' ? 'national' : 'region', where };
}

export function buildCoverageRows(country: Country, live: Program[], latest: Program[], review: Review = {}, unlisted: Unlisted[] = []): CoverageRow[] {
  const liveById = new Map(live.map(program => [program.id, program]));
  const latestById = new Map(latest.map(program => [program.id, program]));
  const ids = [...new Set([...liveById.keys(), ...latestById.keys()])];
  const toRow = country === 'us' ? usRow : ukRow;
  const rows = ids.map(id => toRow(latestById.get(id) ?? liveById.get(id)!, liveById.get(id), review[id]));
  const extra = unlisted.filter(item => !liveById.has(item.id)).map((item): CoverageRow => ({
    id: item.id, name: item.name, fullName: item.name, area: item.area, where: item.where,
    scope: item.where === 'UK' ? 'national' : 'region', label: item.label, note: item.sentence, ended: item.ended, outsideIncome: item.outsideIncome, packageOnly: item.packageOnly,
  }));
  const known = new Set(extra.map(row => row.id));
  const all = [...rows.filter(row => !known.has(row.id)), ...extra];
  const grouped = country === 'us' ? groupUnemployment(all) : all;
  return grouped.sort((a, b) => a.name.localeCompare(b.name));
}

export function countLabels(rows: CoverageRow[]): Record<CoverageLabel, number> {
  const counts: Record<CoverageLabel, number> = { calculated: 0, entered: 0, building: 0, newer: 0 };
  for (const row of rows) counts[row.label]++;
  return counts;
}

/** What a row says for one state, or null when it doesn't reach that state. */
export function placeIn(row: CoverageRow, code: string): PlaceCoverage | null {
  if (row.places) return row.places.find(place => place.code === code) ?? null;
  return row.scope === 'national' ? { code, label: row.label } : null;
}
