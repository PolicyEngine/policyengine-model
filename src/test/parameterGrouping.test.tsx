import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ParameterExplorer from '../components/parameters/ParameterExplorer';
import type { ParameterLeaf } from '../types/Variable';

function renderParameters(...paths: string[]) {
  const parameters = Object.fromEntries(paths.map(parameter => [parameter, {
    type: 'parameter', parameter, label: parameter, description: null, unit: null, period: null, values: {},
  } satisfies ParameterLeaf]));
  render(<ParameterExplorer country="uk" parameters={parameters} />);
}

describe('UK parameter explorer grouping', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('describes household parameters on the card and in the heading', () => {
    renderParameters('household.wealth.financial_assets');
    expect(screen.getByText('Consumption, demographics, poverty thresholds and wealth assumptions')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Household parameters'));
    expect(screen.getByRole('heading')).toHaveTextContent('Household parameters');
    expect(screen.getByText('Corporate wealth, financial assets, land and property values')).toBeInTheDocument();
  });

  it.each([
    ['Demographics', 'Child age limits, benefit unit rules and equivalence scales'],
    ['Consumption', 'Spending by category, carbon emissions, fuel prices and duty inputs'],
  ])('describes the %s parameter card', (group, description) => {
    renderParameters('household.demographic.equiv.child_age_threshold', 'household.consumption.total_by_category');
    fireEvent.click(screen.getByText('Household parameters'));
    expect(screen.getByText(group).closest('button')).toHaveTextContent(description);
  });

  it('opens unclassified parameters with different roots as direct groups', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(['misc/foo.yaml', 'extra/bar.yaml']));
    renderParameters('misc.foo', 'extra.bar');
    fireEvent.click(screen.getByText('Unclassified parameters'));
    fireEvent.click(screen.getByRole('button', { name: /^Other 2/ }));
    expect(screen.getByRole('button', { name: /misc\.foo/ })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /extra\.bar/ })); });
    expect(screen.getByRole('heading')).toHaveTextContent('extra.bar');
  });

  it('uses the singular for one parameter group', () => {
    renderParameters('gov.dwp.dla.rate', 'gov.dwp.pip.rate');
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('2 parameters across 1 group')).toBeInTheDocument();
  });

  it('describes the UK government and each assumptions index or setting', () => {
    renderParameters('gov.boe.rate', 'gov.dynamic.obr_labour_supply_assumptions',
      'gov.indices.private_rent_index', 'gov.benefit_uprating_cpi');
    expect(screen.getByText('UK government').closest('button')).toHaveTextContent(
      'HMRC, DWP, DfE, DfT, HM Treasury and other UK departments and public bodies',
    );
    fireEvent.click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('OBR labour supply assumptions')).toBeInTheDocument();
    expect(screen.getByText('Private rent index')).toBeInTheDocument();
    expect(screen.getByText('Benefit uprating index')).toBeInTheDocument();
  });

  it('names the household and unclassified search filters for parameters', () => {
    vi.useFakeTimers();
    renderParameters('household.wealth.financial_assets');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'wealth' } });
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByText('Unclassified parameters', { selector: 'button' })).toBeInTheDocument();
    expect(screen.getByText('Household parameters', { selector: 'button' })).toBeInTheDocument();
    expect(screen.queryByText(/variables/i)).not.toBeInTheDocument();
  });

  it('describes the full range of Ofgem parameters', () => {
    renderParameters('gov.ofgem.energy_price_cap', 'gov.ofgem.warm_home_discount.amount');
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('Warm Home Discount, the energy price cap and Energy Price Guarantee')).toBeInTheDocument();
  });

  it('keeps wider simulation settings and DfC in the parameters explorer', () => {
    renderParameters('gov.simulation.price_base_year', 'gov.dfc.LHA.rates');
    expect(screen.getByText('Economic forecasts, uprating indices, and simulation settings')).toBeInTheDocument();
    expect(screen.getByText(/Northern Ireland’s Department for Communities/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('Simulation settings')).toBeInTheDocument();
    expect(screen.getByText('Behavioural response elasticities and other simulation settings')).toBeInTheDocument();
  });
});
