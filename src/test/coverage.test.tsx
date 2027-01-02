import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { docsDataProblems } from '../../scripts/check-docs-data.js';
import { buildCoverageRows, countLabels, placeIn } from '../data/coverage';
import { loadCoverage } from '../data/coverage.server';
import { ALL_STATES } from '../data/programStatus';
import type { Program } from '../types/Program';
import CoverageView from '../views/rules/CoverageView';

const program = (fields: Partial<Program> & Pick<Program, 'id' | 'status'>): Program => ({
  name: fields.id, fullName: fields.id, category: 'Benefits', agency: 'HHS', coverage: 'US', ...fields,
} as Program);
const states = (...entries: [string, Program['status'], string?][]) =>
  entries.map(([state, status, notes]) => ({ state, status, notes }));
const row = (rows: ReturnType<typeof buildCoverageRows>, id: string) => rows.find(item => item.id === id)!;

describe('coverage rows', () => {
  it('labels by the calculator’s release and marks what only the newest code covers', () => {
    const rows = buildCoverageRows('us',
      [program({ id: 'housing', status: 'inProgress' }), program({ id: 'old', status: 'complete' })],
      [program({ id: 'housing', status: 'complete' }), program({ id: 'loans', status: 'partial' })]);
    expect(rows.map(({ id, label }) => [id, label])).toEqual([
      ['housing', 'building'], ['loans', 'newer'], ['old', 'calculated'],
    ]);
    expect(countLabels(rows)).toEqual({ calculated: 1, entered: 0, building: 1, newer: 1 });
  });

  it('counts only the states the calculator covers and lists newer ones apart', () => {
    const heating = row(buildCoverageRows('us',
      [program({ id: 'liheap', status: 'partial', stateImplementations: states(['MA', 'complete'], ['DC', 'complete'], ['TX', 'partial'], ['IL', 'complete'], ['OR', 'inProgress']) })],
      [program({ id: 'liheap', status: 'partial', stateImplementations: states(['MA', 'partial'], ['DC', 'partial'], ['TX', 'partial'], ['IL', 'partial'], ['OH', 'partial']) })],
    ), 'liheap');
    expect(heating.where).toBe('3 states and DC');
    expect(placeIn(heating, 'MA')?.label).toBe('calculated');
    expect(placeIn(heating, 'OH')?.label).toBe('newer');
    // An unfinished state stays visible and doesn't count.
    expect(placeIn(heating, 'OR')?.label).toBe('building');
    expect(placeIn(heating, 'NV')).toBeNull();
  });

  it('gives a state one label when it has two entries', () => {
    const list = [program({ id: 'school_meals', status: 'complete', stateImplementations: states(['CO', 'complete', 'First.'], ['CO', 'partial', 'Second.']) })];
    const meals = row(buildCoverageRows('us', list, list), 'school_meals');
    expect(placeIn(meals, 'CO')).toMatchObject({ label: 'calculated' });
    // The national rules still reach every other state.
    expect(meals.where).toBe('Every state and DC');
  });

  it('keeps a national program nationwide when one state adds its own', () => {
    const list = [program({ id: 'head_start', status: 'partial', coverage: 'US, WA', stateImplementations: states(['WA', 'complete']) })];
    const row = buildCoverageRows('us', list, list)[0];
    expect(row.where).toBe('Every state and DC');
    expect([placeIn(row, 'OH')?.label, placeIn(row, 'WA')?.label]).toEqual(['calculated', 'calculated']);
  });

  it('prefers what the review found to the registry’s status and notes', () => {
    const list = [program({ id: 'maternity_allowance', status: 'complete', coverage: 'UK', registryNotes: 'See issue 12.' })];
    const review = { maternity_allowance: { label: 'entered' as const, sentence: 'We use the amount you enter.' } };
    const unlisted = [{ id: 'domestic_rates', name: 'Domestic rates', area: 'Taxes', where: 'Northern Ireland', label: 'entered' as const, sentence: 'You enter the bill.' }];
    const rows = buildCoverageRows('uk', list, list, review, unlisted);
    expect(rows.map(({ id, label, note }) => [id, label, note])).toEqual([
      ['domestic_rates', 'entered', 'You enter the bill.'],
      ['maternity_allowance', 'entered', 'We use the amount you enter.'],
    ]);
    // Without a review, the registry's own notes stay off the page.
    expect(buildCoverageRows('uk', list, list)[0].note).toBeUndefined();
  });

  it('reads a full state name as a state, not a city or county', () => {
    const list = [program({ id: 'credit', status: 'complete', agency: 'Colorado Department of Revenue' as Program['agency'], coverage: 'Colorado' })];
    expect(buildCoverageRows('us', list, list)[0]).toMatchObject({ scope: 'region', where: 'Colorado' });
  });

  it('puts the states’ unemployment insurance entries in one row', () => {
    const rows = buildCoverageRows('us',
      [program({ id: 'pa_uc', status: 'complete', coverage: 'PA' }), program({ id: 'ny_ui', status: 'partial', coverage: 'NY' })],
      [program({ id: 'pa_ui', status: 'complete', coverage: 'PA' }), program({ id: 'ny_ui', status: 'complete', coverage: 'NY' }), program({ id: 'oh_ui', status: 'complete', coverage: 'OH' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ where: 'New York, Pennsylvania', label: 'calculated' });
    expect(rows[0].places?.map(({ code, label }) => [code, label])).toEqual([['NY', 'calculated'], ['OH', 'newer'], ['PA', 'calculated']]);
  });
});

describe('coverage page', () => {
  let directory: string;
  const raw = (id: string, extra = {}) => ({ id, name: id.toUpperCase(), full_name: `${id} in full`, agency: 'HHS', category: 'Benefits', status: 'complete', coverage: 'US', ...extra });
  const save = (country: string, data: unknown) => writeFileSync(join(directory, `programs-${country}.json`), JSON.stringify(data));
  const snapshot = {
    source: { repo: 'r', commit: 'c', fetchedAt: '2026-12-31T20:00:00Z' }, version: '2.3.0', apiVersion: '2.2.5',
    programs: [raw('snap'), raw('loans')],
    live: { version: '2.2.5', assumptions: { gainsElasticity: 0 }, programs: [raw('snap', { notes: 'Internal note.' })] },
  };
  const review = { version: '2.2.5', date: '2026-12-31', entries: { snap: { label: 'calculated', sentence: 'We leave out one deduction.' } } };
  const load = (country: 'us' | 'uk') => loadCoverage(country, directory, join(directory, 'review.json'));
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'coverage-test-'));
    writeFileSync(join(directory, 'review.json'), JSON.stringify({ us: review, uk: review }));
  });
  afterEach(() => rmSync(directory, { recursive: true }));

  it('puts the whole list and its source in the server’s HTML', () => {
    save('us', snapshot);
    const html = renderToStaticMarkup(<CoverageView country="us" coverage={load('us')} />);
    for (const text of ['SNAP', 'LOANS', 'We leave out one deduction.', 'policyengine-us 2.2.5', 'December 31, 2026']) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('Internal note.');
  });

  it('narrows the list by name', () => {
    save('us', snapshot);
    render(<CoverageView country="us" coverage={load('us')} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'loan' } });
    expect(screen.getByText('LOANS')).toBeVisible();
    expect(screen.getByText('SNAP')).not.toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 entries');
  });

  it('stops the build when the calculator’s own list is missing', () => {
    save('us', snapshot);
    save('uk', { ...snapshot, live: undefined });
    writeFileSync(join(directory, 'datasets.json'), JSON.stringify({ live: { version: '1' }, latest: { version: '2' } }));
    expect(docsDataProblems(directory)).toEqual(['uk: no program list for the release the calculator runs']);
    expect(() => load('uk')).toThrow('lacks the calculator');
  });

  it('says when household income leaves an entry out', () => {
    const plan = program({ id: 'plan', status: 'complete' });
    const review = { plan: { label: 'calculated' as const, sentence: 'We estimate it.', outsideIncome: true } };
    expect(buildCoverageRows('us', [plan], [plan], review)[0].outsideIncome).toBe(true);
    expect(buildCoverageRows('us', [], [plan], review)[0].outsideIncome).toBeUndefined();
  });

  it('names a city’s state once', () => {
    const city = program({ id: 'denver_tax', status: 'complete', agency: 'Local' as Program['agency'], coverage: 'Denver, CO' });
    expect(buildCoverageRows('us', [city], [city])[0].where).toBe('Denver, Colorado');
  });

  it('never opens an empty list of states', () => {
    const own = ALL_STATES.map(state => ({ state, status: 'complete', name: state === 'CA' ? 'CalWORKs' : undefined }));
    const programs = [raw('tanf', { state_implementations: own })];
    save('us', { ...snapshot, programs, live: { ...snapshot.live, programs } });
    const { container } = render(<CoverageView country="us" coverage={load('us')} />);
    const panels = [...container.querySelectorAll('.doc-states')];
    expect(panels).toHaveLength(1);
    expect(panels[0]).toHaveTextContent('California: CalWORKs');
  });

  it('searches only the chosen state’s program names', () => {
    const own = [{ state: 'CA', status: 'complete', name: 'CalWORKs' }, { state: 'OH', status: 'complete', name: 'Ohio Works First' }];
    const programs = [raw('tanf', { state_implementations: own }), raw('federal_income_tax')];
    save('us', { ...snapshot, programs, live: { ...snapshot.live, programs } });
    render(<CoverageView country="us" coverage={load('us')} />);
    const search = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    search('calworks');
    expect(screen.getByText('TANF')).toBeVisible();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'OH' } });
    expect(screen.getByText('TANF')).not.toBeVisible();
    search('eitc');
    expect(screen.getByText('FEDERAL_INCOME_TAX')).toBeVisible();
  });
});
