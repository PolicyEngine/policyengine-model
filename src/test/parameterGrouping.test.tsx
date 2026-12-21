import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getSubGroupDescription, levelConfig } from '../components/shared/categoryUtils';
import { renderParameterExplorer } from './renderParameterExplorer';

const click = (element: HTMLElement) => fireEvent.click(element);
const cardOf = (label: string) => screen.getByText(label).closest('button')!;

/** Open the UK explorer for a catalog that holds these parameters, each labelled by its path. */
function renderParameters(...paths: string[]) {
  return renderParameterExplorer('uk', { parameters: Object.fromEntries(paths.map((path) => [path, { label: path }])) });
}

async function openGroup(level: string, group: string | RegExp) {
  click(await screen.findByText(level));
  click(await screen.findByText(group));
}

describe('UK parameter explorer grouping', () => {
  it('describes the household parameters level and groups, which no parameter under `gov` is in', () => {
    expect(levelConfig('household', 'uk', 'parameters')).toMatchObject({
      label: 'Household parameters', description: 'Consumption, demographics, poverty thresholds and wealth assumptions',
    });
    expect.soft(getSubGroupDescription('wealth', 'household', 'uk', 'parameters')).toBe('Corporate wealth, financial assets, land and property values');
    expect.soft(getSubGroupDescription('demographic', 'household', 'uk', 'parameters')).toBe('Child age limits, benefit unit rules and equivalence scales');
    expect.soft(getSubGroupDescription('consumption', 'household', 'uk', 'parameters')).toBe('Spending by category, carbon emissions, fuel prices and duty inputs');
  });

  it('uses the singular for one group, and counts the items in it', async () => {
    await renderParameters('gov.dwp.dla.rate', 'gov.dwp.pip.rate');
    expect((await screen.findByText('UK government')).closest('button')).toHaveTextContent('1 item');
    click(screen.getByText('UK government'));
    expect(await screen.findByText('1 group')).toBeInTheDocument();
    expect(cardOf('Department for Work and Pensions (DWP)')).toHaveTextContent('2 items');
  });

  it('counts the two PIP components and the items directly in each', async () => {
    const components = ['daily_living', 'mobility'];
    const rates = ['enhanced', 'standard', 'points_thresholds.enhanced', 'points_thresholds.standard'];
    await renderParameters('gov.dwp.dla.rate', ...components.flatMap((component) =>
      rates.map((rate) => `gov.dwp.pip.${component}.${rate}`)));
    await openGroup('UK government', /Department for Work and Pensions/);
    expect((await screen.findByText('Personal Independence Payment (PIP)')).closest('button')).toHaveTextContent('2 items');
    click(screen.getByText('Personal Independence Payment (PIP)'));
    expect(await screen.findByText('2 folders')).toBeInTheDocument();
    click(screen.getByText('Daily Living'));
    expect(await screen.findByText('1 folder and 2 parameters')).toBeInTheDocument();
  });

  it('opens the only folder of HMRC, and separates its folders from its parameters', async () => {
    const rates = ['basic_rate', 'higher_rate', 'additional_rate'];
    const catalog = await renderParameters(...[
      ...rates, 'annual_exempt_amount', 'badr.lifetime_limit', 'badr.rate',
      ...rates.map((rate) => `residential_property.${rate}`),
      ...rates.map((rate) => `carried_interest.${rate}`),
    ].map((path) => `gov.hmrc.cgt.${path}`));
    await openGroup('UK government', /HM Revenue and Customs/);
    expect(await screen.findByText('3 folders and 4 parameters')).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('HM Revenue and Customs (HMRC)');
    click(screen.getByText('Carried Interest'));
    expect(await screen.findByText('3 parameters')).toBeInTheDocument();
    // The UK first view also reads the income tax rates folder, which holds the Scottish rates.
    expect(catalog.foldersRead()).toEqual([
      'gov', 'gov.hmrc.income_tax.rates', 'gov.hmrc', 'gov.hmrc.cgt', 'gov.hmrc.cgt.carried_interest',
    ]);
  });

  it('shows the three lowercase children of embedded_electricity_vat.yaml', async () => {
    const path = 'gov.economic_assumptions.energy_prices.embedded_electricity_vat';
    await renderParameters(`${path}.great_britain`, `${path}.northern_ireland`, `${path}.northern_ireland_share`);
    click(await screen.findByText('Assumptions and settings'));
    expect(await screen.findByText('1 group')).toBeInTheDocument();
    click(screen.getByText('Economic assumptions'));
    expect(await screen.findByText('3 parameters')).toBeInTheDocument();
  });

  it('opens the brackets of a parameter as folders', async () => {
    await renderParameters('gov.hmrc.rates[0].rate', 'gov.hmrc.rates[1].rate');
    click(await screen.findByText('UK government'));
    expect((await screen.findByText(/HM Revenue and Customs/)).closest('button')).toHaveTextContent('1 item');
    click(screen.getByText(/HM Revenue and Customs/));
    // The bracketed parameter is HMRC's only folder, but a parameter's cases are never skipped into.
    click(await screen.findByText('Rates'));
    expect(await screen.findByText('2 folders')).toBeInTheDocument();
    expect(cardOf('Bracket 1')).toHaveTextContent('1 item');
    click(cardOf('Bracket 2'));
    expect(await screen.findByText('gov.hmrc.rates[1].rate', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('Bracket 2');
  });

  it('uses singular counts for a folder and one direct parameter', async () => {
    await renderParameters('gov.hmrc.cgt.rate', 'gov.hmrc.allowance');
    await openGroup('UK government', /HM Revenue and Customs/);
    expect(await screen.findByText('1 folder and 1 parameter')).toBeInTheDocument();
    expect(cardOf('Capital Gains Tax')).toHaveTextContent('1 item');
  });

  it('shows one item in both the list parameter card and its value history', async () => {
    await renderParameterExplorer('uk', { parameters: {
      'gov.hmrc.allowances': { label: 'Available allowances', values: { '2025-01-01': ['example'] } },
    } });
    await openGroup('UK government', /HM Revenue and Customs/);
    await waitFor(() => expect(cardOf('Available allowances')).toHaveTextContent('1 item'));
    click(cardOf('Available allowances'));
    expect(await screen.findAllByText('1 item')).toHaveLength(2);
  });

  it('shows Scottish income tax under Devolved', async () => {
    const catalog = await renderParameters(
      'gov.hmrc.income_tax.rates.scotland.rates[0].rate', 'gov.hmrc.income_tax.rates.uk[0].rate', 'gov.revenue_scotland.lbtt.rate',
    );
    expect((await screen.findByText('Devolved')).closest('button')).toHaveTextContent('2 items');
    await openGroup('Devolved', 'Scottish income tax');
    expect(screen.getByRole('heading')).toHaveTextContent('Scottish income tax');
    // The Scottish rates here are one bracketed parameter, which opens from its own card.
    click(await screen.findByText('Rates'));
    expect(await screen.findByText('Bracket 1')).toBeInTheDocument();
    expect(catalog.foldersRead()).toContain('gov.hmrc.income_tax.rates');
  });

  it("leaves Scottish income tax out of HMRC's income tax rates, as search under UK government does", async () => {
    await renderParameters(
      'gov.hmrc.income_tax.rates.scotland.rates[0].rate', 'gov.hmrc.income_tax.rates.uk[0].rate', 'gov.hmrc.vat.standard_rate',
    );
    await openGroup('UK government', /HM Revenue and Customs/);
    click(await screen.findByText('Income Tax'));
    expect(await screen.findByText('1 folder')).toBeInTheDocument();
    expect(screen.queryByText(/scotland/i)).not.toBeInTheDocument();
  });

  it('stops before a folder that breaks one parameter down, as master did', async () => {
    const catalog = await renderParameters(
      'gov.hmrc.business_rates.statistics.revenue.ENGLAND', 'gov.hmrc.business_rates.statistics.revenue.WALES',
      'gov.hmrc.vat.standard_rate',
    );
    await openGroup('UK government', /HM Revenue and Customs/);
    click(await screen.findByText('Business Rates'));
    // The folder `revenue`, read last, decides where the skip stops.
    await waitFor(() => expect(catalog.foldersRead()).toContain('gov.hmrc.business_rates.statistics.revenue'));
    expect(await screen.findByText('1 folder')).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('Business rates statistics');
    expect(cardOf('Revenue')).toHaveTextContent('2 items');
  });

  it('describes the UK government and each assumptions index or setting', async () => {
    await renderParameters('gov.boe.rate', 'gov.dynamic.obr_labour_supply_assumptions',
      'gov.indices.private_rent_index', 'gov.benefit_uprating_cpi');
    expect((await screen.findByText('UK government')).closest('button')).toHaveTextContent(
      'HMRC, DWP, DfE, DfT, HM Treasury and other UK departments and public bodies',
    );
    click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('OBR labour supply assumptions')).toBeInTheDocument();
    expect(screen.getByText('Private rent index')).toBeInTheDocument();
    expect(screen.getByText('Benefit uprating index')).toBeInTheDocument();
  });

  it('names the household and unclassified search filters for parameters', async () => {
    await renderParameters('gov.hmrc.wealth');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'wealth' } });
    expect(await screen.findByText('Unclassified parameters', { selector: 'button' })).toBeInTheDocument();
    expect(screen.getByText('Household parameters', { selector: 'button' })).toBeInTheDocument();
    expect(screen.queryByText(/variables/i)).not.toBeInTheDocument();
  });

  it('describes the full range of Ofgem parameters', async () => {
    await renderParameters('gov.ofgem.energy_price_cap', 'gov.ofgem.warm_home_discount.amount');
    click(await screen.findByText('UK government'));
    expect(await screen.findByText('Warm Home Discount, the energy price cap and Energy Price Guarantee')).toBeInTheDocument();
  });

  it('keeps wider simulation settings and DfC in the parameters explorer', async () => {
    await renderParameters('gov.simulation.price_base_year', 'gov.dfc.LHA.rates');
    expect(await screen.findByText('Economic forecasts, uprating indices, and simulation settings')).toBeInTheDocument();
    expect(screen.getByText(/Northern Ireland’s Department for Communities/)).toBeInTheDocument();
    click(screen.getByText('Assumptions and settings'));
    expect(screen.getByText('Simulation settings')).toBeInTheDocument();
    expect(screen.getByText('Behavioural response elasticities and other simulation settings')).toBeInTheDocument();
  });
});
