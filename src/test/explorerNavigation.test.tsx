import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ParameterExplorer from '../components/parameters/ParameterExplorer';
import VariableExplorer from '../components/variables/VariableExplorer';
import type { ParameterLeaf, Variable } from '../types/Variable';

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
