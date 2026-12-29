import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES, type StoredCatalog } from './catalogAnswers';
import { renderParameterExplorer } from './renderParameterExplorer';

const CTC_AMOUNT = 'gov.irs.credits.ctc.amount';
const US_CATALOG = {
  folders: { 'gov.irs.credits': { label: 'Credits', description: 'Tax credits' } },
  parameters: {
    [CTC_AMOUNT]: { label: 'CTC amount', unit: 'currency-USD', period: 'year', description: 'Amount of the credit', values: { '0001-01-01': 1000, '2026-01-01': 2200 } },
    'gov.irs.credits.ctc.phase_out.rate': { label: 'CTC phase-out rate', unit: '/1' },
    'gov.irs.credits.refundable': { values: { '2026-01-01': ['ctc', 'eitc'] } },
    'gov.irs.income.brackets[0].rate': {},
    'gov.usda.snap.max_allotment': {},
    'gov.simulation.labor_supply_responses.bounds.effective': { label: 'Bound', values: { '2020-01-01': 1 } },
    'gov.simulation.branch_to_determine_itemization': { label: 'Branch', values: { '2020-01-01': false } },
    'gov.abolitions.abolish_income_tax': { label: 'Abolish income tax' },
    'gov.hud.abolition': { label: 'Abolish HUD' },
    'gov.hud.rent': { label: 'Rent' },
  },
};

const click = (element: HTMLElement) => fireEvent.click(element);
const search = (text: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
const cardOf = (label: string) => screen.getByText(label).closest('button')!;
/** The number on a level's or a group's card, as the explorer before API v2 showed it. */
const numberOn = async (label: string) =>
  within((await screen.findByText(label)).closest('button')!).getByText(/^[\d,]+$/).textContent;

async function openCredits(stored: StoredCatalog = US_CATALOG) {
  const catalog = await renderParameterExplorer('us', stored);
  click(await screen.findByText('Federal'));
  click(screen.getByText('Internal Revenue Service (IRS)'));
  click(await screen.findByText('Credits'));
  await screen.findByText('Ctc');
  return catalog;
}

describe('What the parameter explorer reads', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('shows the first view from the folder `gov` and the dynamics alone', async () => {
    const catalog = await renderParameterExplorer('us', US_CATALOG);
    expect(screen.getByText('Loading parameters...')).toBeInTheDocument();

    // Then the logical parameters in irs (4), usda, hud and simulation (2); abolitions are left out
    expect(await numberOn('Federal')).toBe('8');
    expect(catalog.foldersRead()).toEqual(['gov']);
    expect(catalog.count(ROUTES.dynamics)).toBe(1);
    expect(catalog.count(ROUTES.searchFile) + catalog.count(ROUTES.values) + catalog.count(ROUTES.variables)).toBe(0);
  });

  it('reads a folder once, however often it is opened', async () => {
    const catalog = await openCredits();
    expect(catalog.foldersRead()).toEqual(['gov', 'gov.irs', 'gov.irs.credits']);

    click(screen.getByText('Internal Revenue Service (IRS)'));
    click(screen.getByText('Credits'));
    expect(screen.getByText('Ctc')).toBeInTheDocument();
    expect(catalog.foldersRead()).toEqual(['gov', 'gov.irs', 'gov.irs.credits']);
  });

  it('counts the logical parameters in a folder and shows its description', async () => {
    await openCredits();
    expect(cardOf('Ctc')).toHaveTextContent('2 params');
    expect(screen.getByRole('heading')).toHaveTextContent('Credits');
    expect(screen.getByText('Tax credits')).toBeInTheDocument();
    expect(screen.getByText('3 parameters across 2 programs')).toBeInTheDocument();
  });

  it('counts a parameter broken down by case once, on the cards and in the headings', async () => {
    const allotment = 'gov.usda.snap.max_allotment';
    await renderParameterExplorer('us', { parameters: {
      [`${allotment}.main.CONTIGUOUS_US.1`]: {}, [`${allotment}.main.CONTIGUOUS_US.2`]: {},
      [`${allotment}.main.AK_URBAN.1`]: {}, [`${allotment}.main.AK_URBAN.2`]: {},
      [`${allotment}.additional.CONTIGUOUS_US`]: {}, [`${allotment}.additional.AK_URBAN`]: {},
      'gov.usda.snap.income.limit': {},
    } });
    expect(await numberOn('Federal')).toBe('3');
    click(screen.getByText('Federal'));
    expect(await numberOn('USDA')).toBe('3');
    click(screen.getByText('USDA'));
    expect(await screen.findByText('3 parameters across 2 programs')).toBeInTheDocument();
    expect(cardOf('Max allotment')).toHaveTextContent('2 params');
    expect(within(cardOf('Income')).getByText('1 param')).toBeInTheDocument();
    click(cardOf('Max allotment'));
    expect(await screen.findByText('2 parameters across 2 groups')).toBeInTheDocument();
    click(cardOf('Main'));
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(within(cardOf('CONTIGUOUS US')).getByText('1 param')).toBeInTheDocument();
  });

  it('hides a folder that holds no parameter it counts, as before', async () => {
    await renderParameterExplorer('us', { parameters: { 'gov.hud.abolition': {}, 'gov.irs.rate': {} } });
    click(await screen.findByText('Federal'));
    expect(await screen.findByText('Internal Revenue Service (IRS)')).toBeInTheDocument();
    expect(screen.queryByText('Housing & Urban Development (HUD)')).not.toBeInTheDocument();
  });

  it('shows folders without numbers when API v2 gives no counts', async () => {
    await renderParameterExplorer('us', { withoutCounts: true, parameters: {
      'gov.irs.credits.ctc.amount': {}, 'gov.irs.credits.ctc.rate': {}, 'gov.irs.rate': {},
    } });
    expect((await screen.findByText('Federal')).closest('button')).not.toHaveTextContent(/\d/);
    click(screen.getByText('Federal'));
    click(await screen.findByText('Internal Revenue Service (IRS)'));
    expect(await screen.findByText('Credits')).toBeInTheDocument();
    expect(cardOf('Credits')).not.toHaveTextContent('param');
    expect(screen.queryByText(/parameters/)).not.toBeInTheDocument();
  });

  it('asks once for each 500 items of a larger folder', async () => {
    const rates = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [`gov.doe.rate_${index}`, {}]));
    const catalog = await renderParameterExplorer('us', { parameters: { ...rates, 'gov.irs.rate': {} } });
    click(await screen.findByText('Federal'));
    click(screen.getByText('Dept. of Energy'));
    expect(await screen.findByText('501 parameters across 501 groups')).toBeInTheDocument();
    expect(catalog.foldersRead()).toEqual(['gov', 'gov.doe', 'gov.doe']);
  });

  it('opens a folder of dynamics from their own list, with the values that came with it', async () => {
    const catalog = await renderParameterExplorer('us', {
      ...US_CATALOG, folders: { 'gov.simulation.labor_supply_responses': { label: 'labor supply responses' } },
    });
    click(await screen.findByText('Federal'));
    click(screen.getByText('Simulation'));
    expect(await screen.findByText('Labor supply responses')).toBeInTheDocument();
    expect(cardOf('Branch')).toHaveTextContent('false');
    expect(within(cardOf('Labor supply responses')).getByText('1 param')).toBeInTheDocument();
    expect(catalog.foldersRead()).toEqual(['gov']);
    expect(catalog.valuesRead()).toEqual([]);
  });

  it('counts the logical parameters of dynamics from their own list', async () => {
    const responses = 'gov.simulation.labor_supply_responses';
    await renderParameterExplorer('us', { parameters: {
      [`${responses}.bounds.effective`]: {}, [`${responses}.elasticity.HIGH`]: {}, [`${responses}.elasticity.LOW`]: {},
      [`${responses}.abolition`]: {}, 'gov.simulation.branch_to_determine_itemization': {}, 'gov.irs.rate': {},
    } });
    expect(await numberOn('Federal')).toBe('4');
    click(screen.getByText('Federal'));
    click(await screen.findByText('Simulation'));
    expect(await screen.findByText('3 parameters across 2 programs')).toBeInTheDocument();
    expect(cardOf('Labor supply responses')).toHaveTextContent('2 params');
  });

  it("counts a folder of dynamics as API v2 counts a folder, leaving out a dynamic above it", async () => {
    const responses = 'gov.simulation.responses';
    await renderParameterExplorer('us', { parameters: {
      [`${responses}.HIGH.1`]: {}, [`${responses}.HIGH.elasticity`]: {}, [`${responses}.LOW.1`]: {}, 'gov.irs.rate': {},
    } });
    click(await screen.findByText('Federal'));
    click(await screen.findByText('Simulation'));
    click(await screen.findByText('Responses'));
    // HIGH holds a case of `responses` and a dynamic of its own; LOW holds only a case.
    expect(await screen.findByText('HIGH')).toBeInTheDocument();
    expect(within(cardOf('HIGH')).getByText('1 param')).toBeInTheDocument();
    expect(within(cardOf('LOW')).getByText('1 param')).toBeInTheDocument();
  });

  it("keeps the UK's other folder of dynamics beside its labour supply settings", async () => {
    const catalog = await renderParameterExplorer('uk', { parameters: {
      'gov.dynamic.obr_labour_supply_assumptions': { label: 'OBR assumptions on', values: { '2020-01-01': true } },
      'gov.simulation.price_base_year': { label: 'Price base year' },
    } });
    click(await screen.findByText('Assumptions and settings'));
    expect(screen.getByText('Simulation settings')).toBeInTheDocument();
    click(screen.getByText('OBR labour supply assumptions'));
    expect(await screen.findByText('OBR assumptions on')).toBeInTheDocument();
    expect(catalog.foldersRead()).not.toContain('gov.dynamic');
  });

  it("shows a dynamics folder's description on its card, as a policy folder's", async () => {
    const deductions = 'gov.simulation.uc_deductions';
    await renderParameterExplorer('uk', {
      folders: {
        [`${deductions}.type_combination`]: { label: 'Type combinations', description: 'Share of households with each combination.' },
        [`${deductions}.region_incidence_factor`]: { label: 'Regional factors' },
      },
      parameters: {
        [`${deductions}.type_combination.ADVANCE`]: {}, [`${deductions}.type_combination.OTHER`]: {},
        [`${deductions}.region_incidence_factor.LONDON`]: {}, [`${deductions}.region_incidence_factor.WALES`]: {},
        'gov.simulation.price_base_year': {},
      },
    });
    click(await screen.findByText('Assumptions and settings'));
    click(screen.getByText('Simulation settings'));
    click(await screen.findByText('Universal Credit deductions'));
    await screen.findByText('Type combinations');
    const textsOn = (label: string) => [...cardOf(label).querySelectorAll('div')]
      .filter(({ childElementCount }) => childElementCount === 0).map(({ textContent }) => textContent);
    expect(textsOn('Type combinations')).toEqual(['Type combinations', 'Share of households with each combination.']);
    expect(textsOn('Regional factors')).toEqual(['Regional factors']);
  });

  it('shows an error for a folder that fails, and reads it again on request', async () => {
    const catalog = await renderParameterExplorer('us', US_CATALOG);
    click(await screen.findByText('Federal'));
    catalog.refuse(ROUTES.children);
    click(screen.getByText('Internal Revenue Service (IRS)'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The API did not answer in time.');

    catalog.answerAgain(ROUTES.children);
    click(screen.getByText('Try again'));
    expect(await screen.findByText('Credits')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps a folder that was shown with its only folder as a card, once that folder reads on a second try', async () => {
    const catalog = await renderParameterExplorer('us', { parameters: {
      'gov.irs.credits.ctc.amount': { label: 'CTC amount' },
      'gov.irs.credits.ctc.rate': { label: 'CTC rate' },
      'gov.irs.income.rate': {},
    } });
    catalog.refuseFolder('gov.irs.credits.ctc');
    click(await screen.findByText('Federal'));
    click(await screen.findByText('Internal Revenue Service (IRS)'));
    // Credits holds only Ctc, which can't be read, so Credits shows Ctc as a card.
    click(await screen.findByText('Credits'));
    click(await screen.findByText('Ctc'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    catalog.answerFolderAgain('gov.irs.credits.ctc');
    click(screen.getByText('Try again'));
    expect(await screen.findByText('CTC amount')).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('Ctc');
    click(screen.getByRole('button', { name: 'Credits' }));
    expect(await screen.findByRole('heading')).toHaveTextContent('Credits');
    expect(cardOf('Ctc')).toHaveTextContent('2 params');
  });

  it('reads the first view again after its dynamics fail', async () => {
    const catalog = await renderParameterExplorer('us', { ...US_CATALOG, refused: [ROUTES.dynamics] });
    expect(await screen.findByRole('alert')).toHaveTextContent('The API did not answer in time.');
    expect(screen.queryByText('Federal')).not.toBeInTheDocument();

    catalog.answerAgain(ROUTES.dynamics);
    click(screen.getByText('Try again'));
    expect(await screen.findByText('Federal')).toBeInTheDocument();
  });

  it('reads the values of the parameters it shows, once, after a loading mark', async () => {
    const catalog = await openCredits();
    const answerValues = catalog.holdBack(ROUTES.values);
    click(screen.getByText('Ctc'));
    const card = (await screen.findByText('CTC amount')).closest('button')!;
    expect(within(card).getByLabelText('Loading value')).toBeInTheDocument();
    expect(within(card).getByText('Amount of the credit')).toBeInTheDocument();
    click(card);
    expect(screen.getByText('Loading values...')).toBeInTheDocument();
    answerValues();
    await waitFor(() => expect(card).toHaveTextContent('2,200'));
    expect(within(card).queryByLabelText('Loading value')).not.toBeInTheDocument();

    click(screen.getByText('Credits'));
    click(screen.getByText('Ctc'));
    expect(cardOf('CTC amount')).toHaveTextContent('2,200');
    expect(catalog.valuesRead()).toEqual([['gov.irs.credits.refundable'], [CTC_AMOUNT]]);
  });

  it("shows a parameter's current value in its row, without its unit or kind", async () => {
    await openCredits({ ...US_CATALOG, parameters: {
      ...US_CATALOG.parameters,
      'gov.irs.credits.refundable': { label: 'Refundable credits', unit: 'list', values: { '2026-01-01': ['ctc', 'eitc'] } },
    } });
    const listRow = cardOf('Refundable credits');
    await waitFor(() => expect(within(listRow).getByText('2 items')).toBeInTheDocument());
    for (const word of ['list', 'value']) expect(within(listRow).queryByText(word)).not.toBeInTheDocument();
  });

  it("shows an opened parameter's period and its value from each date", async () => {
    await openCredits();
    click(screen.getByText('Ctc'));
    await waitFor(() => expect(cardOf('CTC amount')).toHaveTextContent('2,200'));
    click(cardOf('CTC amount'));
    expect(screen.getByText('Period').parentElement).toHaveTextContent('Periodyear');
    expect(screen.getByText('0000-01-01 → 2026-01-01')).toBeInTheDocument();
    expect(screen.getByText('1,000.00')).toBeInTheDocument();
  });

  it.each([
    ['the request fails', { refused: [ROUTES.values] }],
    ['the catalog has no such name', { removed: [CTC_AMOUNT] }],
  ])('shows "—" when %s, and does not ask again', async (_reason, stored) => {
    const catalog = await renderParameterExplorer('us', { ...US_CATALOG, ...stored });
    click(await screen.findByText('Federal'));
    click(screen.getByText('Internal Revenue Service (IRS)'));
    click(await screen.findByText('Credits'));
    click(await screen.findByText('Ctc'));
    await screen.findByText('CTC amount');
    await waitFor(() => expect(cardOf('CTC amount')).toHaveTextContent('—'));
    expect(within(cardOf('CTC amount')).getByText('Amount of the credit')).toBeInTheDocument();

    click(cardOf('CTC amount'));
    expect(screen.getByText('Value history').parentElement).toHaveTextContent('Value history—');
    expect(screen.getByText('Period').parentElement).toHaveTextContent('Periodyear');
    const asked = catalog.valuesRead().length;
    click(screen.getByText('Credits'));
    click(screen.getByText('Ctc'));
    expect(cardOf('CTC amount')).toHaveTextContent('—');
    expect(catalog.valuesRead()).toHaveLength(asked);
  });

  it('asks for the values of one page of a folder at a time', async () => {
    const parameters = Object.fromEntries(Array.from({ length: 60 }, (_, index) =>
      [`gov.doe.rate_${index}`, { label: `Rate ${index}`, values: { '2026-01-01': index } }]));
    const catalog = await renderParameterExplorer('us', { parameters: { ...parameters, 'gov.irs.rate': {} } });
    click(await screen.findByText('Federal'));
    click(screen.getByText('Dept. of Energy'));
    await screen.findByText('Rate 49');
    expect(screen.queryByText('Rate 50')).not.toBeInTheDocument();
    expect(catalog.valuesRead().map((names) => names.length)).toEqual([50]);
    click(screen.getByText('2', { selector: 'button' }));
    await waitFor(() => expect(cardOf('Rate 59')).toHaveTextContent('59'));
    expect(catalog.valuesRead().map((names) => names.length)).toEqual([50, 10]);
  });
});

describe('Parameter search', () => {
  it('reads the search file only once a visitor types, and once for every search', async () => {
    const catalog = await renderParameterExplorer('us', US_CATALOG);
    await screen.findByText('Federal');
    expect(catalog.count(ROUTES.searchFile)).toBe(0);

    search('ctc');
    expect(await screen.findByText('2 parameters')).toBeInTheDocument();
    search('phase-out');
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(catalog.count(ROUTES.searchFile)).toBe(1);
    expect(catalog.count(ROUTES.dynamics)).toBe(1);
  });

  it('finds a parameter by every word of its name, label, description and unit', async () => {
    await renderParameterExplorer('us', US_CATALOG);
    search('Amount of IRS currency');
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(screen.getByText('CTC amount')).toBeInTheDocument();
    await waitFor(() => expect(cardOf('CTC amount')).toHaveTextContent('2,200'));
  });

  it('finds dynamics under `gov` and parameters that a reform cannot change, but no abolitions', async () => {
    await renderParameterExplorer('us', {
      notChangeable: ['gov.hud.rent'],
      parameters: { ...US_CATALOG.parameters, 'simulation.marginal_tax_rate_delta': { label: 'Delta' } },
    });
    search('a');
    expect(await screen.findByText('Branch')).toBeInTheDocument();
    expect(screen.queryByText('Delta')).not.toBeInTheDocument();
    expect(screen.queryByText(/Abolish/)).not.toBeInTheDocument();
    search('rent');
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(screen.getByText('Rent')).toBeInTheDocument();
  });

  it('counts each logical parameter among the results once, as before', async () => {
    const allotment = 'gov.usda.snap.max_allotment.main';
    await renderParameterExplorer('us', { parameters: {
      [`${allotment}.CONTIGUOUS_US.1`]: { label: 'One person' },
      [`${allotment}.CONTIGUOUS_US.2`]: { label: 'Two people' },
      [`${allotment}.AK_URBAN.1`]: { label: 'One person in urban Alaska' },
      'gov.usda.snap.income.limit': { label: 'Income limit' },
    } });
    search('snap');
    expect(await screen.findByText('2 parameters')).toBeInTheDocument();
    expect(screen.getByText('Two people')).toBeInTheDocument();
    search('allotment');
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(screen.getAllByText(/^(One person|Two people)/)).toHaveLength(3);
  });

  it("shows a result's current value without its unit or kind", async () => {
    await renderParameterExplorer('us', US_CATALOG);
    search('CTC amount');
    const resultRow = (await screen.findByText('CTC amount')).closest('button')!;
    await waitFor(() => expect(within(resultRow).getByText('2,200')).toBeInTheDocument());
    for (const word of ['$', 'value']) expect(within(resultRow).queryByText(word)).not.toBeInTheDocument();
  });

  it('names a result without a label by the last part of its path', async () => {
    await renderParameterExplorer('us', US_CATALOG);
    search('max_allotment');
    expect(await screen.findByText('max allotment')).toBeInTheDocument();
  });

  it('orders results by the numbers in their labels, as folders are ordered', async () => {
    await renderParameterExplorer('us', { parameters: {
      'gov.irs.example.rate_10': { label: 'Rate 10' },
      'gov.irs.example.rate_2': { label: 'Rate 2' },
    } });
    search('example');
    await screen.findByText('Rate 2');
    expect(screen.getAllByText(/^Rate \d+$/).map((result) => result.textContent)).toEqual(['Rate 2', 'Rate 10']);
  });

  it('says that it is loading until the search file arrives', async () => {
    const catalog = await renderParameterExplorer('us', US_CATALOG);
    // The first view is shown, so the only loading message left is the search's.
    await screen.findByText('Federal');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const answerSearchFile = catalog.holdBack(ROUTES.searchFile);
    search('ctc amount');
    expect(await screen.findByRole('status')).toHaveTextContent('Loading parameters...');
    expect(screen.queryByText('No parameters match your search.')).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+ parameters?$/)).not.toBeInTheDocument();
    answerSearchFile();
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows an error when the list fails, and reads it again on request', async () => {
    const catalog = await renderParameterExplorer('us', { ...US_CATALOG, refused: [ROUTES.searchFile] });
    search('ctc');
    expect(await screen.findByRole('alert')).toHaveTextContent('The API did not answer in time.');
    expect(screen.queryByText('No parameters match your search.')).not.toBeInTheDocument();
    catalog.answerAgain(ROUTES.searchFile);
    const answerSearchFile = catalog.holdBack(ROUTES.searchFile);
    click(screen.getByText('Try again'));
    expect(await screen.findByRole('status')).toHaveTextContent('Loading parameters...');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    answerSearchFile();
    expect(await screen.findByText('2 parameters')).toBeInTheDocument();
  });
});

describe('US levels', () => {
  const parameters = {
    'gov.states.ca.tax.rate': {}, 'gov.states.ca.calfresh.rate': {}, 'gov.states.household.state_agis': {},
    'gov.local.ny.nyc.tax.rate': {}, 'gov.local.ny.yonkers.rate': {}, 'gov.local.tx.harris.rate': {}, 'gov.local.tx.harris.cap': {},
    'gov.local.tax.assessment_rate': {}, 'gov.territories.pr.rate': {}, 'gov.contrib.ubi_center.flat_tax.rate': {},
  };

  it('counts and opens the states inside `gov.states`', async () => {
    const catalog = await renderParameterExplorer('us', { parameters });
    expect(await numberOn('State')).toBe('3');
    click(screen.getByText('State'));
    expect(await screen.findByText('3 parameters across 2 groups')).toBeInTheDocument();
    expect(await numberOn('CA')).toBe('2');
    expect(screen.getByText('Household (1)')).toBeInTheDocument();
    click(screen.getByText('CA'));
    expect(await screen.findByText('Calfresh')).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('California');
    expect(catalog.foldersRead()).toEqual(['gov', 'gov.states', 'gov.states.ca']);
  });

  it('names a state level group without a number when API v2 gives no count', async () => {
    await renderParameterExplorer('us', { parameters, withoutCounts: true });
    click(await screen.findByText('State'));
    expect(await screen.findByRole('button', { name: 'Household' })).toBeInTheDocument();
  });

  it('opens a state before its localities, and names them', async () => {
    const catalog = await renderParameterExplorer('us', { parameters });
    click(await screen.findByText('Local'));
    expect(await screen.findByText('Local taxes')).toBeInTheDocument();
    click(screen.getByText('New York'));
    expect(await screen.findByText('New York City')).toBeInTheDocument();
    expect(screen.getByText('Yonkers')).toBeInTheDocument();
    click(screen.getByText('Local'));
    click(screen.getByText('Texas'));
    expect(await screen.findByText('Harris County')).toBeInTheDocument();
    expect(catalog.foldersRead()).toEqual(['gov', 'gov.local', 'gov.local.ny', 'gov.local.tx']);
  });

  it('names an opened locality in the heading and breadcrumb, though its only folder is skipped', async () => {
    await renderParameterExplorer('us', { parameters });
    click(await screen.findByText('Local'));
    click(await screen.findByText('New York'));
    click(await screen.findByText('New York City'));
    // The locality's only folder, `tax`, holds one parameter, which shows once the skip is done.
    expect(await screen.findByText('1 parameter')).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent('New York City');
    expect(screen.getByText('New York City', { selector: 'span' })).toBeInTheDocument();
  });

  it('opens territories and reforms from their own folders', async () => {
    await renderParameterExplorer('us', { parameters });
    click(await screen.findByText('Territories'));
    expect(await screen.findByText('Puerto Rico')).toBeInTheDocument();
    click(screen.getAllByRole('button')[0]);
    click(screen.getByText('Reforms'));
    expect(await screen.findByText('Ubi Center')).toBeInTheDocument();
  });
});
