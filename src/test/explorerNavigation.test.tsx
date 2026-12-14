import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ParameterExplorer from '../components/parameters/ParameterExplorer';
import VariableExplorer from '../components/variables/VariableExplorer';
import type { ParameterLeaf, ParameterNode, Variable } from '../types/Variable';

const variable = (name: string, label: string, moduleName: string): Variable => ({
  name, label, moduleName, documentation: null, entity: 'person', valueType: 'float',
  definitionPeriod: 'year', unit: null, indexInModule: 0, isInputVariable: false,
  defaultValue: null, adds: null, subtracts: null, hidden_input: false, category: null,
});

const parameter = (parameter: string, label: string): ParameterLeaf => ({
  type: 'parameter', parameter, label, description: null, unit: null, period: null, values: {},
});

function switchToReforms(resultLabel: string) {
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

describe('UK explorer navigation', () => {
  const pip = variable('pip', 'Personal Independence Payment', 'gov.dwp.pip.pip');
  const pipFolder = 'Personal Independence Payment (PIP)';
  const originalObserver = window.IntersectionObserver;

  afterEach(() => {
    vi.useRealTimers();
    window.IntersectionObserver = originalObserver;
  });

  it.each([
    ['variables', 150],
    ['parameters', 150],
    ['variables', 86],
    ['parameters', 86],
  ] as const)('loads more %s after switching search level from %i matches to 86', (kind, count) => {
    vi.useFakeTimers();
    // Only a mounted, observed sentinel can trigger another page.
    let scroll: (() => void) | undefined;
    window.IntersectionObserver = class extends originalObserver {
      constructor(private callback: IntersectionObserverCallback) { super(callback); }
      observe(target: Element) {
        scroll = () => {
          if (target.isConnected) this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this);
        };
      }
      disconnect() { scroll = undefined; }
    };

    const isVariable = kind === 'variables';
    const root = isVariable ? 'gov.local_authorities' : 'gov.revenue_scotland';
    const paths = Array.from({ length: count }, (_, i) => `${i < 86 ? root : 'gov.dwp'}.result_${i}`);
    if (isVariable) {
      const variables = Object.fromEntries(paths.map((path, i) => [path, variable(path, `Result ${i}`, path)]));
      render(<VariableExplorer country="uk" parameters={{}} variables={variables} />);
    } else {
      const parameters = Object.fromEntries(paths.map((path, i) => [path, parameter(path, `Result ${i}`)]));
      render(<ParameterExplorer country="uk" parameters={parameters} />);
    }

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'gov' } });
    act(() => { vi.advanceTimersByTime(200); });
    act(() => { scroll?.(); });
    if (count > 100) act(() => { scroll?.(); });
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(count);
    fireEvent.click(screen.getByText(isVariable ? 'Local authorities' : 'Devolved'));
    expect(screen.getByText(`86 ${kind}`)).toBeInTheDocument();
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(50);
    act(() => { scroll?.(); });
    expect(screen.getAllByText(/^Result \d+$/)).toHaveLength(86);
  });

  it('shows the parameter inside the last DWP folder on page two', () => {
    const parameters = Object.fromEntries(Array.from({ length: 51 }, (_, i) => {
      const id = String(i).padStart(2, '0');
      const path = `gov.dwp.benefit_${id}.rate`;
      return [path, parameter(path, `Rate ${id}`)];
    }));
    render(<ParameterExplorer country="uk" parameters={parameters} />);
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText('2', { selector: 'button' }));
    fireEvent.click(screen.getByText('Benefit 50'));
    expect(screen.getByText('Rate 50')).toBeInTheDocument();
  });

  it('shows PIP variables after opening PIP from page two of DWP', () => {
    const variables = Object.fromEntries(Array.from({ length: 51 }, (_, index) => {
      const id = String(index).padStart(2, '0');
      const name = `benefit_${id}`;
      return [name, variable(name, `Benefit ${id}`, `gov.dwp.${name}`)];
    }));
    render(<VariableExplorer country="uk" parameters={{}} variables={{ ...variables, pip }} />);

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
    render(<VariableExplorer country="uk" parameters={{}} variables={{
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
    render(<VariableExplorer country="uk" parameters={{
      [path]: { type: 'parameterNode', parameter: path, label: 'Care to Learn amount history', description: null },
    }} variables={{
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

  it.each(['yoy_growth', 'indices'])('keeps the ORR source and subject when %s skips to per_capita', series => {
    const root = `gov.economic_assumptions.${series}`;
    const path = `${root}.orr.per_capita`;
    const label = 'ORR rail passenger journeys per person';
    render(<ParameterExplorer country="uk" parameters={{
      [path]: { type: 'parameterNode', parameter: path, label: 'per capita', description: null },
      [`${path}.rail_passenger_journeys`]: parameter(`${path}.rail_passenger_journeys`, 'Rail journeys'),
      [`${root}.obr.per_capita.spending`]: parameter(`${root}.obr.per_capita.spending`, 'Spending'),
    }} />);
    fireEvent.click(screen.getByText('Assumptions and settings'));
    fireEvent.click(screen.getByText('Economic assumptions'));
    fireEvent.click(screen.getByText('ORR rail passenger journeys'));
    expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    expect(screen.getByText(label, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Rail journeys')).toBeInTheDocument();
  });

  it('ignores the API fallback on a bracketed parameter group card, heading and breadcrumb', () => {
    const path = 'gov.hmrc.example_rates';
    render(<ParameterExplorer country="uk" parameters={{
      [path]: { type: 'parameterNode', parameter: path, label: 'example rates', description: null },
      [`${path}[0].rate`]: parameter(`${path}[0].rate`, 'First rate'),
      [`${path}[1].rate`]: parameter(`${path}[1].rate`, 'Second rate'),
    }} />);
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    fireEvent.click(screen.getByRole('button', { name: /^Example Rates .*2 values$/ }));
    expect(screen.getByRole('heading', { name: 'Example Rates' })).toBeInTheDocument();
    expect(screen.getByText('Example Rates', { selector: 'span' })).toBeInTheDocument();
  });

  it('uses the UK folder name even for an abbreviated parameter node label', () => {
    render(<ParameterExplorer country="uk" parameters={{
      'gov.dwp.dla': { type: 'parameterNode', parameter: 'gov.dwp.dla', label: 'Dla', description: null },
      'gov.dwp.dla.rate': parameter('gov.dwp.dla.rate', 'DLA rate'),
      'gov.dwp.pip.rate': parameter('gov.dwp.pip.rate', 'PIP rate'),
    }} />);
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    expect(screen.getByText(pipFolder)).toBeInTheDocument();
    const dlaFolder = 'Disability Living Allowance (DLA)';
    fireEvent.click(screen.getByText(dlaFolder));
    expect(screen.getByRole('heading')).toHaveTextContent(dlaFolder);
    expect(screen.getByText(dlaFolder, { selector: 'span' })).toBeInTheDocument();
  });

  describe.each(['parameters', 'variables'])('%s folder labels', kind => {
    const cps = 'gov.contrib.cps.marriage_tax_reforms';
    const hmrc = 'gov.hmrc';

    function openFolder(root: string, folder: string, nodeLabel: string | undefined, expected: string) {
      const path = `${root}.${folder}`;
      const nodes: Record<string, ParameterNode> = nodeLabel ? {
        [path]: { type: 'parameterNode', parameter: path, label: nodeLabel, description: null },
      } : {};
      if (kind === 'parameters') {
        render(<ParameterExplorer country="uk" parameters={{
          ...nodes,
          [`${root}.direct`]: parameter(`${root}.direct`, 'Direct'),
          [`${path}.nested`]: parameter(`${path}.nested`, 'Nested'),
        }} />);
      } else {
        render(<VariableExplorer country="uk" parameters={nodes} variables={{
          direct: variable('direct', 'Direct', `${root}.direct`),
          nested: variable('nested', 'Nested', `${path}.nested`),
        }} />);
      }
      fireEvent.click(screen.getByText(root === cps ? 'Reforms' : 'UK government'));
      fireEvent.click(screen.getByText(root === cps ? /Centre for Policy Studies/ : /HM Revenue and Customs/));
      fireEvent.click(screen.getByText(expected));
      expect(screen.getByRole('heading', { name: expected })).toBeInTheDocument();
      expect(screen.getByText(expected, { selector: 'span' })).toBeInTheDocument();
    }

    describe.each([
      [cps, 'expanded_ma', 'Expanded Marriage Allowance'],
      [cps, 'marriage_neutral_it', 'Marriage-neutral Income Tax'],
      [hmrc, 'cgt', 'Capital Gains Tax'],
      [`${hmrc}.cgt`, 'badr', "Business Asset Disposal Relief and Investors' Relief"],
    ])('%s.%s', (root, folder, label) => {
      it('uses the mapped name without a node', () => openFolder(root, folder, undefined, label));
      it('prefers the mapped name over a node label', () => openFolder(root, folder, 'Short name', label));
    });

    it('uses a real node label throughout navigation', () => {
      openFolder(hmrc, 'example_rates', 'Rates for employees', 'Rates for employees');
    });

    it('ignores the API fallback throughout navigation', () => {
      openFolder(hmrc, 'example_rates', 'example rates', 'Example Rates');
    });
  });

  it('uses singular variable counts for levels and folder cards', () => {
    const { rerender } = render(<VariableExplorer country="uk" parameters={{}} variables={{ pip }} />);
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('1 variable across 1 group')).toBeInTheDocument();
    rerender(<VariableExplorer country="uk" parameters={{}} variables={{
      pip, direct: variable('direct', 'Direct', 'gov.dwp.direct'),
    }} />);
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    expect(screen.getByText('1 variable')).toBeInTheDocument();
  });

  it('leaves the DWP folder when changing variable search level', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      pip,
      is_on_universal_credit: variable('is_on_universal_credit', 'On Universal Credit', 'gov.dwp.is_on_universal_credit'),
      wealth_tax: variable('wealth_tax', 'Wealth tax', 'contrib.ubi_center.wealth_tax'),
    }} />);

    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText(pipFolder));
    fireEvent.click(screen.getByText(pip.label));
    switchToReforms('Wealth tax');
    expect(screen.queryByText(pipFolder)).not.toBeInTheDocument();
  });

  it('leaves the HMRC group when changing parameter search level', () => {
    const params = [
      parameter('gov.hmrc.income_tax.rates.dividends', 'Dividend rates'),
      parameter('gov.hmrc.vat.standard_rate', 'Standard VAT rate'),
      parameter('gov.contrib.ubi_center.wealth_tax[0].rate', 'First wealth tax rate'),
    ];
    render(<ParameterExplorer country="uk" parameters={Object.fromEntries(params.map(p => [p.parameter, p]))} />);

    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    fireEvent.click(screen.getByText('Income Tax'));
    fireEvent.click(screen.getByText('Dividend rates'));
    switchToReforms('First wealth tax rate');
    expect(screen.queryByText('Dividend rates')).not.toBeInTheDocument();
  });
});
