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
    const overview = screen.getByText('Assumptions and settings');
    expect(overview.closest('button')).toHaveTextContent('Labour supply elasticities and changes in wages and income');
    fireEvent.click(overview);
    expect(screen.getByText('Changes in wages, income and labour supply')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Labour supply responses'));
    expect(screen.getByRole('heading')).toHaveTextContent('Labour supply responses');
    expect(screen.getByText('Relative wage change')).toBeInTheDocument();
  });

  it('finds age under Demographics and savings under Wealth', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      age: variable('age', 'Age', 'input.demographic'),
      gender: variable('gender', 'Gender', 'household.demographic.gender'),
      savings: variable('savings', 'Savings', 'household.wealth.savings'),
      private_pension_wealth: variable('private_pension_wealth', 'Pension wealth', 'input.private_pension_wealth'),
    }} />);

    fireEvent.click(screen.getByText('Household variables'));
    fireEvent.click(screen.getByText('Demographics'));
    fireEvent.click(screen.getByText('Input'));
    expect(screen.getByText('Age')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Household variables'));
    expect(screen.getByText('Wealth').closest('button')).toHaveTextContent('Savings');
    fireEvent.click(screen.getByText('Wealth'));
    fireEvent.click(screen.getByText('Household'));
    expect(screen.getByText('Savings')).toBeInTheDocument();
  });

  it('describes household results and opens calculated carer and disability variables', () => {
    render(<VariableExplorer country="uk" parameters={{}} variables={{
      region: variable('region', 'Region', 'household.region'),
      receives_carer_benefit: variable('receives_carer_benefit', 'Receives a carer benefit', 'input.care'),
      pip_dl_category: variable('pip_dl_category', 'PIP daily living category', 'input.pip_dl_category'),
      savings_interest_income: variable('savings_interest_income', 'Savings interest income', 'input.savings_interest_income'),
    }} />);
    fireEvent.click(screen.getByText('Household variables'));
    expect(screen.getByText('Household').closest('button')).toHaveTextContent('Geography, post-tax income and work incentives');
    const other = screen.getByText('Other household variables');
    expect(other.closest('button')).toHaveTextContent('ISA balances, savings interest');
    fireEvent.click(other);
    expect(screen.getByText('Receives a carer benefit')).toBeInTheDocument();
    expect(screen.getByText('PIP daily living category')).toBeInTheDocument();
    expect(screen.getByText('Savings interest income')).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'Household consumption' })).toBeInTheDocument();
    expect(screen.getByText('Household consumption', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('housing_costs')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Consumption', { selector: 'button' }));
    fireEvent.click(screen.getByText('Input'));
    expect(screen.getByRole('heading', { name: 'Consumption inputs' })).toBeInTheDocument();
    expect(screen.getByText('Consumption inputs', { selector: 'span' })).toBeInTheDocument();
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
    expect(screen.getByText('3 variables across 1 group')).toBeInTheDocument();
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
