import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import VariableExplorer from '../components/variables/VariableExplorer';
import type { Variable } from '../types/Variable';

const variable = (name: string, label: string, moduleName: string | null): Variable => ({
  name, label, moduleName, documentation: null, entity: 'household', valueType: 'float',
  definitionPeriod: 'year', unit: null, indexInModule: 0, isInputVariable: false,
  defaultValue: null, adds: null, subtracts: null, hidden_input: false, category: null,
});

describe('Variable explorer grouping', () => {
  it('browses and searches UK Reforms while keeping US exclusions', async () => {
    const variables = {
      basic_income: variable('basic_income', 'Basic income', 'contrib.ubi_center.basic_income.basic_income'),
      wealth_tax: variable('wealth_tax', 'Wealth tax', 'contrib.ubi_center.wealth_tax'),
      education_budget_change: variable('education_budget_change', 'Education budget change', 'contrib.policyengine.education_budget_change'),
      puf: variable('puf', 'PUF variable', 'gov.puf.example'),
    };
    const { rerender } = render(<VariableExplorer country="us" parameters={{}} variables={variables} />);
    expect(screen.queryByText('Reforms')).not.toBeInTheDocument();
    expect(screen.queryByText('Federal')).not.toBeInTheDocument();

    rerender(<VariableExplorer country="uk" parameters={{}} variables={variables} />);
    const reforms = screen.getByText('Reforms');
    expect(screen.getByText('UK government')).toBeInTheDocument();
    fireEvent.click(reforms);
    expect(screen.getByText('PolicyEngine')).toBeInTheDocument();
    fireEvent.click(screen.getByText('UBI Center'));
    expect(screen.getByText('Wealth tax')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Basic Income'));
    expect(screen.getByText('Basic income')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Search variables/), { target: { value: 'wealth_tax' } });
    expect(await screen.findByText('1 variable')).toBeInTheDocument();
    expect(screen.getByText('Wealth tax')).toBeInTheDocument();
    expect(screen.queryByText('Basic income')).not.toBeInTheDocument();
  });

  it('describes the UK variables available under Devolved and Ofgem', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      warm_home_discount: variable('warm_home_discount', 'Warm Home Discount', 'gov.ofgem.warm_home_discount'),
      scottish_child_payment: variable('scottish_child_payment', 'Scottish Child Payment', 'gov.social_security_scotland.scottish_child_payment'),
    }} />);

    expect.soft(screen.getByText(/Revenue Scotland, Social Security Scotland/)).not.toHaveTextContent('Department for Communities');
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('Warm Home Discount')).toBeInTheDocument();
  });

  it('describes UK simulation variables as labour supply responses', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      relative_wage_change: variable('relative_wage_change', 'Relative wage change', 'gov.simulation.labour_supply_response.relative_wage_change'),
    }} />);
    fireEvent.click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('Changes in wages, income and labour supply')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Labour supply responses'));
    expect(screen.getByRole('heading')).toHaveTextContent('Labour supply responses');
    expect(screen.getByText('Relative wage change')).toBeInTheDocument();
  });

  it('opens both roots of UK Consumption', () => {
    const food = 'food_and_non_alcoholic_beverages_consumption';
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      housing_costs: variable('housing_costs', 'Housing costs', 'household.consumption.housing_costs'),
      [food]: variable(food, 'Food and non-alcoholic beverages', `input.consumption.${food}`),
    }} />);

    fireEvent.click(screen.getByText('Household variables'));
    fireEvent.click(screen.getByText('Consumption'));
    fireEvent.click(screen.getByText('Household'));
    expect(screen.getByText('housing_costs')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Consumption', { selector: 'button' }));
    fireEvent.click(screen.getByText('Input'));
    expect(screen.getByText(food)).toBeInTheDocument();
  });

  it.each([
    ['tax_unit', 'Tax Unit', 'Tax unit'],
    ['spm_unit', 'SPM Unit', 'SPM unit'],
    ['marital_unit', 'Marital Unit', 'Marital unit'],
    ['benunit', 'Benefit Unit', 'Benefit unit'],
  ])('uses country-specific %s labels on cards and details', (entity, usLabel, ukLabel) => {
    const variables = { income: { ...variable('income', 'Sample income', 'household.income.example'), entity } };
    const { rerender } = render(<VariableExplorer country="us" parameters={{}} variables={variables} />);
    fireEvent.click(screen.getByText('Household inputs'));
    fireEvent.click(screen.getByText('Income'));
    fireEvent.click(screen.getByText('Sample income'));
    expect(screen.getAllByText(usLabel)).toHaveLength(2);

    rerender(<VariableExplorer country="uk" parameters={{}} variables={variables} />);
    expect(screen.getAllByText(ukLabel)).toHaveLength(2);
  });

  it('keeps UK variables with unknown modules visible in their own group', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      unknown: variable('unknown', 'Unknown source variable', null),
      empty: variable('empty', 'Empty module variable', ''),
      misc: variable('misc', 'Unrecognised root variable', 'misc.result'),
      household_net_income: variable('household_net_income', 'Household net income', 'household.income.household_net_income'),
    }} />);

    fireEvent.click(screen.getByRole('button', { name: /Unclassified variables/ }));
    expect(screen.getByText('3 variables across 1 groups')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Other/ }));

    expect(screen.getByText('Unknown source variable')).toBeInTheDocument();
    expect(screen.getByText('Empty module variable')).toBeInTheDocument();
    expect(screen.getByText('Unrecognised root variable')).toBeInTheDocument();
    expect(screen.queryByText('Household net income')).not.toBeInTheDocument();
  });

  it('preserves the US household label and grouping', () => {
    render(<VariableExplorer country="us" parameters={{}} variables={{
      employment_income: variable('employment_income', 'Employment income', 'household.income.employment_income'),
    }} />);

    expect(screen.queryByText('Unclassified variables')).not.toBeInTheDocument();
    expect(screen.queryByText('Household variables')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Household inputs/ }));
    expect(screen.getByText('Employment, self-employment, investment, and other income sources')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Income/ }));
    expect(screen.getByText('Employment income')).toBeInTheDocument();
  });
});
