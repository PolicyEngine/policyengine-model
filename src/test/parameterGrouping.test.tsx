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
    expect(screen.getByText(/Northern Ireland’s Department for Communities/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('Simulation settings')).toBeInTheDocument();
    expect(screen.getByText('Behavioural response elasticities and other simulation settings')).toBeInTheDocument();
  });
});
