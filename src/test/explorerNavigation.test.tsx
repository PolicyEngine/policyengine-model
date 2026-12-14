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

  afterEach(() => { vi.useRealTimers(); });

  it('shows Pip variables after opening Pip from page two of DWP', () => {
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
    fireEvent.click(screen.getByText('Pip'));
    expect(screen.getByText(pip.label)).toBeInTheDocument();
  });

  it('leaves the DWP folder when changing variable search level', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      pip,
      is_on_universal_credit: variable('is_on_universal_credit', 'On Universal Credit', 'gov.dwp.is_on_universal_credit'),
      wealth_tax: variable('wealth_tax', 'Wealth tax', 'contrib.ubi_center.wealth_tax'),
    }} />);

    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText('Pip'));
    fireEvent.click(screen.getByText(pip.label));
    switchToReforms('Wealth tax');
    expect(screen.queryByText('Pip')).not.toBeInTheDocument();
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
