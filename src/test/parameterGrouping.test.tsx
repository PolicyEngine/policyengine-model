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

  it('counts the two PIP components as groups and their nested parameters once', () => {
    const components = ['daily_living', 'mobility'];
    const rates = ['enhanced', 'standard', 'points_thresholds.enhanced', 'points_thresholds.standard'];
    renderParameters('gov.dwp.dla.rate', ...components.flatMap(component =>
      rates.map(rate => `gov.dwp.pip.${component}.${rate}`)));
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/Department for Work and Pensions/));
    fireEvent.click(screen.getByText('Personal Independence Payment (PIP)'));
    expect(screen.getByText('8 parameters in 2 groups')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Daily Living'));
    expect(screen.getByText('4 parameters: 1 group and 2 single parameters')).toBeInTheDocument();
  });

  it('separates Capital Gains Tax groups from single parameters', () => {
    const rates = ['basic_rate', 'higher_rate', 'additional_rate'];
    renderParameters(...[
      ...rates, 'annual_exempt_amount', 'badr.lifetime_limit', 'badr.rate',
      ...rates.map(rate => `residential_property.${rate}`),
      ...rates.map(rate => `carried_interest.${rate}`),
    ].map(path => `gov.hmrc.cgt.${path}`));
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    expect(screen.getByText('12 parameters: 3 groups and 4 single parameters')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Carried Interest'));
    expect(screen.getByText('3 parameters')).toBeInTheDocument();
  });

  it('counts the three lowercase children of embedded_electricity_vat.yaml separately', () => {
    const path = 'gov.economic_assumptions.energy_prices.embedded_electricity_vat';
    renderParameters(`${path}.great_britain`, `${path}.northern_ireland`, `${path}.northern_ireland_share`);
    fireEvent.click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('3 parameters across 1 group')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Economic assumptions'));
    expect(screen.getByText('3 parameters')).toBeInTheDocument();
  });

  it('counts one multi-value parameter at the level and in its folder', () => {
    renderParameters('gov.hmrc.rates[0].rate', 'gov.hmrc.rates[1].rate');
    fireEvent.click(screen.getByText('UK government'));
    expect(screen.getByText('1 parameter across 1 group')).toBeInTheDocument();
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    expect(screen.getByText('1 parameter')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Rates'));
    expect(screen.getByText('2 values')).toBeInTheDocument();
  });

  it('uses singular counts for a folder and one direct parameter', () => {
    renderParameters('gov.hmrc.cgt.rate', 'gov.hmrc.allowance');
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    expect(screen.getByText('2 parameters: 1 group and 1 single parameter')).toBeInTheDocument();
    expect(screen.getByText('1 parameter')).toBeInTheDocument();
  });

  it('shows one item in both the list parameter card and its value history', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(['gov/hmrc/allowances.yaml']));
    const path = 'gov.hmrc.allowances';
    render(<ParameterExplorer country="uk" parameters={{
      [path]: {
        type: 'parameter', parameter: path, label: 'Available allowances', description: null,
        unit: null, period: null, values: { '2025-01-01': ['example'] },
      },
    }} />);
    fireEvent.click(screen.getByText('UK government'));
    fireEvent.click(screen.getByText(/HM Revenue and Customs/));
    await act(async () => { fireEvent.click(screen.getByText('Available allowances')); });
    expect(screen.getAllByText('1 item')).toHaveLength(2);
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
