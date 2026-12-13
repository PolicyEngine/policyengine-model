import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  getLevel, getSubGroup, getSubGroupLabel, getSubGroupDescription, levelsFor, levelConfig, LEVEL_CONFIG, type Level,
} from '../components/shared/categoryUtils';
import { fillModuleNames } from '../data/fetchMetadata';
import type { Variable } from '../types/Variable';

const US_ONLY: Level[] = ['federal', 'state', 'local', 'territory'];
const UK_ONLY: Level[] = ['uk_government', 'devolved', 'local_authority', 'assumptions', 'unclassified'];

describe('UK parameter and variable taxonomy', () => {
  it.each([
    ['gov.hmrc.income_tax.rates.uk[0].rate', 'uk_government', 'hmrc', 'HM Revenue and Customs (HMRC)'],
    ['gov.dwp.universal_credit.elements.standard_allowance', 'uk_government', 'dwp', 'Department for Work and Pensions (DWP)'],
    ['gov.social_security_scotland.scottish_child_payment.amount', 'devolved', 'social_security_scotland', 'Social Security Scotland'],
    ['gov.wra.land_transaction_tax.rates', 'devolved', 'wra', 'Welsh Revenue Authority'],
    ['gov.welsh_government.childcare_offer', 'devolved', 'welsh_government', 'Welsh Government'],
    ['gov.dfc', 'devolved', 'dfc', 'Department for Communities (NI)'],
    ['gov.local_authorities.domestic_rates.rates', 'local_authority', 'domestic_rates', 'Northern Ireland domestic rates'],
    ['gov.local_authorities.newham.council_tax_reduction.max', 'local_authority', 'newham', 'Newham'],
    ['gov.economic_assumptions.yoy_growth.obr.cpi', 'assumptions', 'economic_assumptions', 'Economic assumptions'],
    ['gov.simulation.labour_supply_responses.income_elasticity', 'assumptions', 'simulation', 'Simulation settings'],
    ['gov.dynamic.labour_supply_response', 'assumptions', 'dynamic', 'Dynamic response settings'],
    ['gov.gov_tax', 'uk_government', 'all_government_totals', 'Totals across all levels of government'],
    ['gov.gov_spending', 'uk_government', 'all_government_totals', 'Totals across all levels of government'],
    ['gov.gov_balance', 'uk_government', 'all_government_totals', 'Totals across all levels of government'],
    ['gov.contrib.policyengine.disable_simulated_benefits', 'reform', 'policyengine', 'Policyengine'],
    ['household.income.employment_income', 'household', 'income', 'Income'],
    ['input.vehicle.num_vehicles', 'household', 'vehicle', 'Vehicles'],
    ['input.rent', 'household', 'input', 'Other inputs'],
  ])('%s is %s / %s', (path, level, group, label) => {
    expect(getLevel(path, 'uk')).toBe(level);
    expect(getSubGroup(path, 'uk')).toBe(group);
    expect(getSubGroupLabel(group, level as Level, 'uk')).toBe(label);
  });

  it('names and describes the Welsh Government and Northern Ireland’s Department for Communities', () => {
    const { description } = levelConfig('devolved', 'uk');
    expect(description).toContain('Welsh Government');
    expect(description).toContain('Northern Ireland’s Department for Communities');
    expect(getSubGroupDescription('welsh_government', 'devolved', 'uk')).toBe('Childcare Offer for Wales');
    expect(getSubGroupDescription('dfc', 'devolved', 'uk')).toBe('Local Housing Allowance rates for Northern Ireland');
  });

  it('lists Council Tax alongside reductions and domestic rates for UK local authorities', () => {
    expect(levelConfig('local_authority', 'uk').description)
      .toBe('Council Tax, Council Tax Reduction schemes and Northern Ireland domestic rates');
  });

  it('keeps unknown UK modules separate from household variables', () => {
    for (const path of [null, '', 'misc.unknown']) {
      expect(getLevel(path, 'uk')).toBe('unclassified');
      expect(getSubGroup(path, 'uk')).toBe('Other');
    }
    expect(levelConfig('unclassified', 'uk').label).toBe('Unclassified variables');
    expect(getLevel('household.income.household_net_income', 'uk')).toBe('household');
    expect(getLevel('input.demographic', 'uk')).toBe('household');
  });

  it('describes UK inputs, calculated results, reform assumptions, and cross-government totals', () => {
    expect(levelConfig('household', 'uk')).toMatchObject({
      label: 'Household variables',
      description: 'Demographic, income, consumption, and wealth inputs, and calculated household results such as household net income',
    });
    expect(levelConfig('reform', 'uk').description).toBe('Contributed reform proposals and modelling assumptions, some enabled by default');
    expect(getSubGroupDescription('all_government_totals', 'uk_government', 'uk')).toBe('Tax, spending, and balance totals across UK, devolved, and local government');
  });

  it('never puts a UK path in a US level, or a US path in a UK level', () => {
    const segment = fc.stringMatching(/^[a-z][a-z_0-9]{0,12}$/);
    fc.assert(fc.property(fc.array(segment, { minLength: 1, maxLength: 6 }), (parts) => {
      for (const root of ['gov', 'household', 'input', 'contrib', 'misc']) {
        const path = [root, ...parts].join('.');
        expect(levelsFor('uk')).toContain(getLevel(path, 'uk'));
        expect(US_ONLY).not.toContain(getLevel(path, 'uk'));
        expect(UK_ONLY).not.toContain(getLevel(path, 'us'));
        expect(levelsFor('us')).toContain(getLevel(path, 'us'));
      }
    }));
  });

  it('keeps the US taxonomy unchanged when no country is given', () => {
    expect(getLevel('gov.irs.credits.ctc.amount')).toBe('federal');
    expect(getLevel('gov.states.ca.tax.income.rates')).toBe('state');
    expect(getSubGroup('gov.states.ca.tax.income.rates')).toBe('CA');
    expect(levelsFor()).toEqual(['federal', 'state', 'local', 'territory', 'reform', 'household']);
    expect(levelConfig('household', 'us')).toEqual({
      label: 'Household inputs', description: 'Demographics, income, expenses, and geographic inputs', color: '#475569', order: 5,
    });
    expect(levelConfig('reform', 'us')).toEqual({
      label: 'Reforms', description: 'Contributed reform proposals and policy experiments', color: '#2C7A7B', order: 4,
    });
    expect(getSubGroupLabel('income', 'household', 'us')).toBe('Income');
    expect(getSubGroupDescription('income', 'household', 'us')).toBe('Employment, self-employment, investment, and other income sources');
    expect(getSubGroup('gov.gov_tax', 'us')).toBe('gov_tax');
    expect(getSubGroupLabel('gov_tax', 'federal', 'us')).toBe('GOV_TAX');
    expect(getLevel(null, 'us')).toBe('household');
    expect(getLevel('misc.unknown', 'us')).toBe('household');
  });

  it('describes UK levels without US agencies', () => {
    for (const level of levelsFor('uk')) {
      const { label, description } = levelConfig(level, 'uk');
      expect(`${label} ${description}`).not.toMatch(/IRS|HHS|USDA|SSA|HUD|federal|state|county|city/i);
    }
    expect(Object.keys(LEVEL_CONFIG).sort()).toEqual([...US_ONLY, ...UK_ONLY, 'reform', 'household'].sort());
  });
});

describe('fillModuleNames', () => {
  const v = (name: string, moduleName: string | null = ''): Variable =>
    ({ name, moduleName } as unknown as Variable);

  it('maps a variable to its class’s module and keeps modules the API already gives', () => {
    const out = fillModuleNames(
      { income_tax: v('income_tax'), CB_HITC: v('CB_HITC'), kept: v('kept', 'gov.dwp.kept') },
      { income_tax: 'gov.hmrc.income_tax.income_tax', CB_HITC: 'gov.hmrc.income_tax.charges.child_benefit_hitc', kept: 'gov.other' },
    );
    expect(out.income_tax.moduleName).toBe('gov.hmrc.income_tax.income_tax');
    expect(out.CB_HITC.moduleName).toBe('gov.hmrc.income_tax.charges.child_benefit_hitc');
    expect(out.kept.moduleName).toBe('gov.dwp.kept');
  });

  it('only ever assigns the module the map gives for that exact name', () => {
    const name = fc.stringMatching(/^[a-zA-Z][a-zA-Z_]{0,10}$/);
    fc.assert(fc.property(
      fc.uniqueArray(name, { maxLength: 8 }),
      fc.dictionary(name, fc.stringMatching(/^gov(\.[a-z_]{1,6}){1,3}$/), { maxKeys: 8 }),
      (vars, modules) => {
        const out = fillModuleNames(Object.fromEntries(vars.map((n) => [n, v(n)])), modules);
        for (const [n, variable] of Object.entries(out)) {
          if (Object.hasOwn(modules, n)) expect(variable.moduleName).toBe(modules[n]);
          else expect(variable.moduleName).toBe('');
        }
      },
    ));
  });
});
