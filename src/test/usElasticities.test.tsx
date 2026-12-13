import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import BehavioralResponses, { formatAxisAmount } from '../components/theory/BehavioralResponses';

// Parameter paths below are from PolicyEngine/policyengine-us at
// ee1b3e79b63bf60901c7512f4b48e331b68e0c14. They default to zero.
it('displays the US sensitivity estimates with their labels', () => {
  render(<BehavioralResponses country="us" />);

  // policyengine_us/parameters/gov/simulation/labor_supply_responses/elasticities/income.yaml
  const income = within(screen.getByRole('heading', { name: 'Income elasticity (all earners)' }).parentElement!);
  for (const [label, value] of [['Lower', '-0.10'], ['Central', '-0.05'], ['Upper', '0.00']]) {
    expect(within(income.getByText(label).parentElement!).getByText(value)).toBeInTheDocument();
  }

  // policyengine_us/parameters/gov/simulation/labor_supply_responses/elasticities/substitution.yaml
  const substitution = within(
    screen.getByRole('heading', { name: 'Substitution elasticity by earnings decile' }).parentElement!,
  );
  expect(substitution.getByText(/Primary earners by earnings decile/)).toHaveTextContent(
    'CBO, "How the Supply of Labor Responds to Changes in Fiscal Policy" (2012), Table 1.',
  );
  const [heading, ...deciles] = within(substitution.getByRole('table')).getAllByRole('row');
  expect(within(heading).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual([
    'Decile', 'Lower', 'Central', 'Upper',
  ]);
  expect(deciles.map(row => within(row).getAllByRole('cell').map(cell => cell.textContent))).toEqual([
    ['0-10%', '0.15', '0.31', '0.47'],
    ['10-20%', '0.15', '0.28', '0.42'],
    ['20-30%', '0.15', '0.27', '0.38'],
    ['30-40%', '0.15', '0.27', '0.38'],
    ['40-50%', '0.15', '0.25', '0.35'],
    ['50-60%', '0.15', '0.25', '0.35'],
    ['60-70%', '0.15', '0.22', '0.29'],
    ['70-80%', '0.15', '0.22', '0.29'],
    ['80-90%', '0.15', '0.22', '0.29'],
    ['90-100%', '0.15', '0.22', '0.29'],
  ]);

  // policyengine_us/parameters/gov/simulation/capital_gains_responses/elasticity.yaml
  for (const [label, value] of [['Persistent', '-0.79'], ['Transitory', '-1.20']]) {
    expect(within(screen.getByText(label).parentElement!).getByText(value)).toBeInTheDocument();
  }
});

it('labels the weekly budget chart in whole currency units', () => {
  // $900 and $1,350 a week both read "$1k" under the old thousands format.
  expect(['$', '£'].flatMap(symbol => [0, 900, 1350, 1441].map(v => formatAxisAmount(v, symbol)))).toEqual([
    '$0', '$900', '$1,350', '$1,441', '£0', '£900', '£1,350', '£1,441',
  ]);
});
