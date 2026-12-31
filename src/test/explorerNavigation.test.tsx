import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VariableExplorer from '../components/variables/VariableExplorer';
import type { Variable } from '../types/Variable';
import type { StoredCatalog } from './catalogAnswers';
import { renderParameterExplorer } from './renderParameterExplorer';

const variable = (name: string, label: string, moduleName: string): Variable => ({
  name, label, moduleName, documentation: null, entity: 'person', valueType: 'float',
  definitionPeriod: 'year', unit: null, isInputVariable: false,
  defaultValue: null, adds: null, subtracts: null, hidden_input: false,
});

const click = (element: HTMLElement) => fireEvent.click(element);

function switchVariablesToReforms(resultLabel: string) {
  vi.useFakeTimers();
  const search = screen.getByPlaceholderText(/^Search/);
  fireEvent.change(search, { target: { value: 'wealth_tax' } });
  act(() => { vi.advanceTimersByTime(200); });
  fireEvent.click(screen.getByText('Reforms'));
  expect(screen.getByText(resultLabel)).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '' } });
  act(() => { vi.advanceTimersByTime(200); });
  expect(screen.getByRole('heading')).toHaveTextContent('Reforms');
  expect(screen.getByText(/^UBI Center$/i)).toBeInTheDocument();
}

async function switchParametersToReforms(resultLabel: string) {
  const search = screen.getByPlaceholderText(/^Search/);
  fireEvent.change(search, { target: { value: 'wealth_tax' } });
  click(await screen.findByText('Reforms'));
  expect(await screen.findByText(resultLabel)).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '' } });
  expect(await screen.findByRole('heading')).toHaveTextContent('Reforms');
  expect(await screen.findByText(/^UBI Center$/i)).toBeInTheDocument();
}

describe('UK explorer navigation', () => {
  const pip = variable('pip', 'Personal Independence Payment', 'gov.dwp.pip.pip');
  const pipFolder = 'Personal Independence Payment (PIP)';
  const originalObserver = window.IntersectionObserver;

  afterEach(() => {
    vi.useRealTimers();
    window.IntersectionObserver = originalObserver;
  });

  /** Let a test scroll to the end of the list: only a mounted, observed sentinel can show more. */
  function observeScrolling() {
    const scrolling: { toEnd?: () => void } = {};
    window.IntersectionObserver = class extends originalObserver {
      constructor(private callback: IntersectionObserverCallback) { super(callback); }
      observe(target: Element) {
        scrolling.toEnd = () => {
          if (target.isConnected) this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this);
        };
      }
      disconnect() { scrolling.toEnd = undefined; }
    };
    return () => act(() => { scrolling.toEnd?.(); });
  }

  const resultPaths = (root: string, count: number) =>
    Array.from({ length: count }, (_, index) => `${index < 86 ? root : 'gov.dwp'}.result_${index}`);

  it.each([150, 86])('loads more variables after switching search level from %i matches to 86', (count) => {
    vi.useFakeTimers();
    const scrollToEnd = observeScrolling();
    const paths = resultPaths('gov.local_authorities', count);
    const variables = Object.fromEntries(paths.map((path, index) => [path, variable(path, `Result ${index}`, path)]));
    render(<VariableExplorer country="uk" folderLabels={{}} variables={variables} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'gov' } });
    act(() => { vi.advanceTimersByTime(200); });
    scrollToEnd();
    if (count > 100) scrollToEnd();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(count);
    fireEvent.click(screen.getByText('Local authorities'));
    expect(screen.getByText('86 variables')).toBeInTheDocument();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(50);
    scrollToEnd();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(86);
  });

  it.each([150, 86])('loads more parameters after switching search level from %i matches to 86', async (count) => {
    const scrollToEnd = observeScrolling();
    const paths = resultPaths('gov.revenue_scotland', count);
    await renderParameterExplorer('uk', {
      parameters: Object.fromEntries(paths.map((path, index) => [path, { label: `Result ${index}` }])),
    });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'gov' } });
    expect(await screen.findByText(`${count} parameters`)).toBeInTheDocument();
    scrollToEnd();
    if (count > 100) scrollToEnd();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(count);
    fireEvent.click(screen.getByText('Devolved'));
    expect(screen.getByText('86 parameters')).toBeInTheDocument();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(50);
    scrollToEnd();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(86);
  });

  it('shows the parameter inside the last DWP folder on page two', async () => {
    await renderParameterExplorer('uk', { parameters: Object.fromEntries(Array.from({ length: 51 }, (_, index) => {
      const id = String(index).padStart(2, '0');
      return [`gov.dwp.benefit_${id}.rate`, { label: `Rate ${id}` }];
    })) });
    click(await screen.findByText('UK government'));
    click(await screen.findByText(/Department for Work and Pensions/));
    click(await screen.findByText('2', { selector: 'button' }));
    click(screen.getByText('Benefit 50'));
    expect(await screen.findByText('Rate 50')).toBeInTheDocument();
  });

  it('shows PIP variables after opening PIP from page two of DWP', () => {
    const variables = Object.fromEntries(Array.from({ length: 51 }, (_, index) => {
      const id = String(index).padStart(2, '0');
      const name = `benefit_${id}`;
      return [name, variable(name, `Benefit ${id}`, `gov.dwp.${name}`)];
    }));
    render(<VariableExplorer country="uk" folderLabels={{}} variables={{ ...variables, pip }} />);

    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText('2', { selector: 'button' }));
    expect(screen.getByText('Benefit 50')).toBeInTheDocument();
    fireEvent.click(screen.getByText(pipFolder));
    expect(screen.getByRole('heading')).toHaveTextContent(pipFolder);
    expect(screen.getByText(pipFolder, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(pip.label)).toBeInTheDocument();
  });

  it.each([
    ['UK government', /Department for Work and Pensions/, 'gov.dwp', 'dla', 'Disability Living Allowance (DLA)'],
    ['UK government', /HM Revenue and Customs/, 'gov.hmrc', 'isa', 'ISAs'],
    ['Reforms', /PolicyEngine/, 'contrib.policyengine', 'employer_ni', 'Employer National Insurance'],
    ['UK government', /Department of Health and Social Care/, 'gov.dhsc', 'a_and_e', 'Accident and emergency (A&E)'],
    ['Household variables', /Demographics/, 'household.demographic', 'hbai', 'Households Below Average Income (HBAI)'],
  ] as const)('names the %s / %s / %s / %s variable folder throughout navigation', (level, group, root, folder, label) => {
    render(<VariableExplorer country="uk" folderLabels={{}} variables={{
      direct: variable('direct', 'Direct', `${root}.direct`),
      nested: variable('nested', 'Nested', `${root}.${folder}.nested`),
    }} />);
    fireEvent.click(screen.getByText(level));
    fireEvent.click(screen.getByText(group));
    fireEvent.click(screen.getByText(label));
    expect(screen.getByRole('heading')).toHaveTextContent(label);
    expect(screen.getByText(label, { selector: 'span' })).toBeInTheDocument();
  });

  it('names the Care to Learn variable folder despite the parameter README heading', () => {
    const path = 'gov.dfe.care_to_learn';
    render(<VariableExplorer country="uk" folderLabels={{ [path]: 'Care to Learn amount history' }} variables={{
      direct: variable('direct', 'Direct', 'gov.dfe.direct'),
      eligible: variable('eligible', 'Eligible for Care to Learn', `${path}.care_to_learn_eligible`),
    }} />);
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Education/));
    fireEvent.click(screen.getByText('Care to Learn'));
    expect(screen.getByRole('heading', { name: 'Care to Learn' })).toBeInTheDocument();
    expect(screen.getByText('Care to Learn', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Eligible for Care to Learn')).toBeInTheDocument();
  });

  it.each(['yoy_growth', 'indices'])('keeps the ORR source and subject when %s skips to per_capita', async (series) => {
    const root = `gov.economic_assumptions.${series}`;
    const path = `${root}.orr.per_capita`;
    const label = 'ORR rail passenger journeys per person';
    await renderParameterExplorer('uk', {
      folders: { [path]: { label: 'per capita' } },
      parameters: {
        [`${path}.rail_passenger_journeys`]: { label: 'Rail journeys' },
        [`${root}.obr.per_capita.spending`]: { label: 'Spending' },
      },
    });
    click(await screen.findByText('Assumptions and settings'));
    click(screen.getByText('Economic assumptions'));
    click(await screen.findByText('ORR rail passenger journeys'));
    expect(await screen.findByRole('heading', { name: label })).toBeInTheDocument();
    expect(screen.getByText(label, { selector: 'span' })).toBeInTheDocument();
    expect(await screen.findByText('Rail journeys')).toBeInTheDocument();
  });

  it("ignores API v2's generated label on a bracketed parameter's folder card, heading and breadcrumb", async () => {
    const path = 'gov.hmrc.example_rates';
    await renderParameterExplorer('uk', {
      folders: { [path]: { label: 'example rates' } },
      parameters: {
        'gov.hmrc.direct': { label: 'Direct' },
        [`${path}[0].rate`]: { label: 'First rate' },
        [`${path}[1].rate`]: { label: 'Second rate' },
      },
    });
    click(await screen.findByText('UK government'));
    click(await screen.findByText(/HM Revenue and Customs/));
    const card = (await screen.findByText('Example Rates')).closest('button')!;
    expect(card).toHaveTextContent('1 parameter');
    click(card);
    expect(await screen.findByRole('heading', { name: 'Example Rates' })).toBeInTheDocument();
    expect(screen.getByText('Example Rates', { selector: 'span' })).toBeInTheDocument();
    expect(await screen.findByText('Bracket 1')).toBeInTheDocument();
  });

  it('uses the UK folder name even for an abbreviated parameter folder label', async () => {
    await renderParameterExplorer('uk', {
      folders: { 'gov.dwp.dla': { label: 'Dla' } },
      parameters: { 'gov.dwp.dla.rate': { label: 'DLA rate' }, 'gov.dwp.pip.rate': { label: 'PIP rate' } },
    });
    click(await screen.findByText('UK government'));
    click(await screen.findByText(/Department for Work and Pensions/));
    expect(await screen.findByText(pipFolder)).toBeInTheDocument();
    const dlaFolder = 'Disability Living Allowance (DLA)';
    click(screen.getByText(dlaFolder));
    expect(await screen.findByRole('heading', { name: dlaFolder })).toBeInTheDocument();
    expect(screen.getByText(dlaFolder, { selector: 'span' })).toBeInTheDocument();
  });

  describe.each(['parameters', 'variables'])('%s folder labels', (kind) => {
    const cps = 'gov.contrib.cps.marriage_tax_reforms';
    const hmrc = 'gov.hmrc';

    async function openFolder(root: string, folder: string, folderLabel: string | undefined, expected: string) {
      const path = `${root}.${folder}`;
      if (kind === 'parameters') {
        const stored: StoredCatalog = {
          folders: folderLabel ? { [path]: { label: folderLabel } } : {},
          parameters: { [`${root}.direct`]: { label: 'Direct' }, [`${path}.nested`]: { label: 'Nested' } },
        };
        await renderParameterExplorer('uk', stored);
      } else {
        render(<VariableExplorer country="uk" folderLabels={folderLabel ? { [path]: folderLabel } : {}} variables={{
          direct: variable('direct', 'Direct', `${root}.direct`),
          nested: variable('nested', 'Nested', `${path}.nested`),
        }} />);
      }
      click(await screen.findByText(root === cps ? 'Reforms' : 'UK government'));
      click(await screen.findByText(root === cps ? /Centre for Policy Studies/ : /HM Revenue and Customs/));
      click(await screen.findByText(expected));
      expect(await screen.findByRole('heading', { name: expected })).toBeInTheDocument();
      expect(screen.getByText(expected, { selector: 'span' })).toBeInTheDocument();
    }

    describe.each([
      [cps, 'expanded_ma', 'Expanded Marriage Allowance'],
      [cps, 'marriage_neutral_it', 'Marriage-neutral Income Tax'],
      [hmrc, 'cgt', 'Capital Gains Tax'],
      [`${hmrc}.cgt`, 'badr', "Business Asset Disposal Relief and Investors' Relief"],
    ])('%s.%s', (root, folder, label) => {
      it('uses the mapped name without a folder label', () => openFolder(root, folder, undefined, label));
      it('prefers the mapped name over a folder label', () => openFolder(root, folder, 'Short name', label));
    });

    it('uses a real folder label throughout navigation', () =>
      openFolder(hmrc, 'example_rates', 'Rates for employees', 'Rates for employees'));

    it('ignores a label that only repeats the folder name throughout navigation', () =>
      openFolder(hmrc, 'example_rates', 'example rates', 'Example Rates'));
  });

  it('uses singular variable counts for levels and folder cards', () => {
    const { rerender } = render(<VariableExplorer country="uk" folderLabels={{}} variables={{ pip }} />);
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('1 variable across 1 group')).toBeInTheDocument();
    rerender(<VariableExplorer country="uk" folderLabels={{}} variables={{
      pip, direct: variable('direct', 'Direct', 'gov.dwp.direct'),
    }} />);
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    expect(screen.getByText('1 variable')).toBeInTheDocument();
  });

  it('leaves the DWP folder when changing variable search level', () => {
    render(<VariableExplorer country="uk" folderLabels={{}} variables={{
      pip,
      is_on_universal_credit: variable('is_on_universal_credit', 'On Universal Credit', 'gov.dwp.is_on_universal_credit'),
      wealth_tax: variable('wealth_tax', 'Wealth tax', 'contrib.ubi_center.wealth_tax'),
    }} />);

    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText(pipFolder));
    fireEvent.click(screen.getByText(pip.label));
    switchVariablesToReforms('Wealth tax');
    expect(screen.queryByText(pipFolder)).not.toBeInTheDocument();
  });

  it('leaves the HMRC folder when changing parameter search level', async () => {
    await renderParameterExplorer('uk', { parameters: {
      'gov.hmrc.income_tax.rates.dividends': { label: 'Dividend rates' },
      'gov.hmrc.vat.standard_rate': { label: 'Standard VAT rate' },
      'gov.contrib.ubi_center.wealth_tax[0].rate': { label: 'First wealth tax rate' },
    } });

    click(await screen.findByText('UK government'));
    click(await screen.findByText(/HM Revenue and Customs/));
    click(await screen.findByText('Income Tax'));
    click(await screen.findByText('Dividend rates'));
    await switchParametersToReforms('First wealth tax rate');
    expect(screen.queryByText('Dividend rates')).not.toBeInTheDocument();
  });
});
