import { colors } from '../../designTokens';

export type Level =
  // US
  | 'federal' | 'state' | 'local' | 'territory'
  // UK
  | 'uk_government' | 'devolved' | 'local_authority' | 'assumptions' | 'unclassified'
  // Both
  | 'reform' | 'household';

export type TaxonomyCountry = 'us' | 'uk' | string;
type ExplorerKind = 'variables' | 'parameters';

// UK parameter and variable roots under gov.*, grouped by who sets them.
const UK_DEVOLVED = new Set([
  'revenue_scotland', 'social_security_scotland', 'scottish_government',
  'wra', 'welsh_government', 'dfc',
]);
const UK_ASSUMPTIONS = new Set(['economic_assumptions', 'simulation', 'dynamic', 'indices', 'benefit_uprating_cpi']);
const UK_GOVERNMENT_TOTALS = new Set(['gov_tax', 'gov_spending', 'gov_balance']);
const UK_INCOME_INPUTS = new Set([
  'employment_income', 'employment_income_before_lsr', 'self_employment_income',
  'pension_income', 'private_pension_income', 'state_pension',
]);

// HMRC administers these rates, but the Scottish Parliament sets them.
export const SCOTTISH_INCOME_TAX = 'gov.hmrc.income_tax.rates.scotland';

function isScottishIncomeTax(path: string): boolean {
  return path === SCOTTISH_INCOME_TAX || path.startsWith(`${SCOTTISH_INCOME_TAX}.`);
}

function getUkLevel(path: string | null): Level {
  if (!path) return 'unclassified';
  const parts = path.split('.');
  if (parts[0] === 'contrib' || (parts[0] === 'gov' && parts[1] === 'contrib')) return 'reform';
  if (parts[0] === 'household' || parts[0] === 'input') return 'household';
  if (parts[0] !== 'gov') return 'unclassified';
  if (!parts[1]) return 'assumptions';
  if (parts[1] === 'local_authorities') return 'local_authority';
  if (UK_DEVOLVED.has(parts[1]) || isScottishIncomeTax(path)) return 'devolved';
  if (UK_ASSUMPTIONS.has(parts[1])) return 'assumptions';
  return 'uk_government';
}

function getUkSubGroup(path: string | null): string {
  if (!path) return 'Other';
  const parts = path.split('.');
  const level = getUkLevel(path);
  if (isScottishIncomeTax(path)) return 'scottish_income_tax';
  if (parts[0] === 'gov' && UK_GOVERNMENT_TOTALS.has(parts[1])) return 'all_government_totals';
  if (level === 'unclassified') return 'Other';
  if (level === 'reform') return parts[0] === 'gov' ? (parts[2] ?? 'Other') : (parts[1] ?? 'Other');
  if (level === 'household') {
    if (parts.length > 2) return parts[1];
    if (parts[0] === 'input') {
      if (parts[1] === 'demographic') return 'demographic';
      if (UK_INCOME_INPUTS.has(parts[1])) return 'income';
      if (parts[1] === 'private_pension_wealth') return 'wealth';
    }
    return parts[0];
  }
  if (level === 'local_authority') return parts[2] ?? 'Other';
  if (level === 'assumptions') return parts[1] ?? 'Other';
  return parts[1];
}

/** Categorize an item by its path prefix (moduleName for variables, parameter path for parameters). */
export function getLevel(path: string | null, country: TaxonomyCountry = 'us'): Level {
  if (country === 'uk') return getUkLevel(path);
  if (!path) return 'household';
  if (path.startsWith('gov.local')) return 'local';
  if (path.startsWith('gov.states')) return 'state';
  if (path.startsWith('gov.territories')) return 'territory';
  if (path.startsWith('gov.contrib') || path.startsWith('contrib')) return 'reform';
  if (path.startsWith('household') || path.startsWith('input')) return 'household';
  if (path.startsWith('gov.')) return 'federal';
  return 'household';
}

/** Get a sub-group key from a path. */
export function getSubGroup(path: string | null, country: TaxonomyCountry = 'us'): string {
  if (country === 'uk') return getUkSubGroup(path);
  if (!path) return 'Other';
  const parts = path.split('.');

  if (path.startsWith('gov.states.tax') || path.startsWith('gov.states.general') ||
      path.startsWith('gov.states.unemployment') || path.startsWith('gov.states.workers')) {
    return 'Cross-state';
  }
  if (path.startsWith('gov.states.') && parts.length >= 3 && parts[2].length === 2) {
    return parts[2].toUpperCase();
  }
  if (path.startsWith('gov.local.')) {
    const state = parts[2].toUpperCase();
    return parts.length >= 4 ? `${state}-${parts[3]}` : state;
  }
  if (path.startsWith('gov.territories.') && parts.length >= 3) {
    return parts[2].toUpperCase();
  }
  if (path.startsWith('gov.contrib.') && parts.length >= 3) {
    return parts[2];
  }
  if (path.startsWith('contrib.') && parts.length >= 2) {
    return parts[1];
  }
  if (path.startsWith('gov.')) {
    return parts[1];
  }
  if (path.startsWith('household.')) {
    return parts[1];
  }
  return 'Other';
}

const humanize = (key: string) =>
  key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const UK_FOLDER_LABELS: Record<string, string> = {
  // A parameter README describes amount history, while the variables cover the scheme.
  'gov.dfe.care_to_learn': 'Care to Learn',
  // Single-child folders collapse to these paths. Keep the skipped subject or source.
  'gov.dfe.childcare_grant.eligible_child.max_age': 'Maximum age for an eligible child',
  'gov.dwp.housing_benefit.ineligible_charges.meals': 'Ineligible meal charges',
  'gov.dwp.housing_benefit.means_test.childcare.child_age_limit': 'Childcare age limits',
  'gov.dwp.universal_credit.benefit_cap.earnings_exception': 'Earnings exception to the benefit cap',
  'gov.dwp.universal_credit.company_owner.intermediary_exclusion': 'Intermediary exclusion from the company owner rule',
  'gov.dwp.universal_credit.elements.housing.non_dep_deduction': 'Non-dependant deduction for the housing element',
  'gov.economic_assumptions.indices.orr.per_capita': 'ORR rail passenger journeys per person',
  'gov.economic_assumptions.yoy_growth.orr.per_capita': 'ORR rail passenger journeys per person',
  'gov.economic_assumptions.local_authority_targets.ons_income': 'ONS income and housing cost targets for local authorities',
  'gov.hmrc.business_rates.statistics': 'Business rates statistics',
  'gov.hmrc.council_tax.high_value_surcharge': 'High Value Council Tax Surcharge',
  'gov.hmrc.gambling_duty.general_betting.rates': 'General Betting Duty rates',
  'gov.hmrc.national_insurance.class_1.directors.full_year_category_a_2022_23': 'Full-year category A directors in 2022–23',
  'gov.hmrc.tobacco_duty.rates': 'Tobacco Duty rates',
  'gov.local_authorities.england.council_tax_reduction.default_scheme.means_test': 'Means test for England’s default Council Tax Reduction scheme',
  'household.consumption.fuel.prices': 'Fuel prices',
  'household.demographic.benefit_unit.presumed_child': 'Presumed children in a benefit unit',
  'household.demographic.hbai.dependent_child': 'Dependent children in Households Below Average Income (HBAI)',
  'household.consumption': 'Household consumption',
  'input.consumption': 'Consumption inputs',
  'household.demographic': 'Household demographics',
  'household.income': 'Household income',
  'household.wealth': 'Household wealth',

  expanded_ma: 'Expanded Marriage Allowance',
  marriage_neutral_it: 'Marriage-neutral Income Tax',
  cgt: 'Capital Gains Tax',
  badr: "Business Asset Disposal Relief and Investors' Relief",
  max_age: 'Maximum child age',
  'gov.dwp.jsa.contrib': "Contributory Jobseeker's Allowance",
  ssmg: 'Sure Start Maternity Grant',
  min_hours: 'Minimum hours requirement',
  ons_income: 'ONS income and housing costs',
  embedded_electricity_vat: 'VAT embedded in electricity prices and forecasts',
  yoy_growth: 'Year-on-year growth',
  obr: 'OBR',
  ons: 'Office for National Statistics (ONS)',
  finance_ni: 'Department of Finance (Northern Ireland)',
  orr: 'ORR rail passenger journeys',
  private_school_vat: 'Private school VAT',
  uc_deductions: 'Universal Credit deductions',
  pawhp: 'Pension Age Winter Heating Payment',
  equiv: 'Equivalence scale',
  ahc: 'After housing costs',
  bhc: 'Before housing costs',
  pip: 'Personal Independence Payment (PIP)',
  dla: 'Disability Living Allowance (DLA)',
  isa: 'ISAs',
  employer_ni: 'Employer National Insurance',
  uc: 'Universal Credit (UC)',
  hb: 'Housing Benefit (HB)',
  ctr: 'Council Tax Reduction (CTR)',
  lha: 'Local Housing Allowance (LHA)',
  esa: 'Employment and Support Allowance (ESA)',
  jsa: 'Jobseeker’s Allowance (JSA)',
  vat: 'Value Added Tax (VAT)',
  a_and_e: 'Accident and emergency (A&E)',
  bbc: 'BBC',
  tv_licence: 'TV licence',
  hbai: 'Households Below Average Income (HBAI)',
  class_1a: 'Class 1A',
  benunit: 'Benefit unit',
  non_dep_deduction: 'Non-dependant deduction',
};

/** Keep folder cards, headings and breadcrumbs consistent in both explorers. */
export function getFolderLabel(fullPath: string, country: TaxonomyCountry, nodeLabel?: string): string {
  const parts = fullPath.split('.');
  const segment = parts.at(-1)!;
  const words = segment.replace(/_/g, ' ');
  if (country === 'us' && fullPath.startsWith('gov.local.') && parts.length === 4 && US_LOCALITY_NAMES[segment]) {
    return US_LOCALITY_NAMES[segment];
  }
  if (country === 'uk') {
    // A segment like "contrib" can have a different meaning under JSA.
    for (const key of [fullPath.toLowerCase(), segment.toLowerCase()]) {
      if (Object.hasOwn(UK_FOLDER_LABELS, key)) return UK_FOLDER_LABELS[key];
    }
    // The API supplies the spaced segment when the folder has no label.
    if (nodeLabel === words) nodeLabel = undefined;
  }
  return nodeLabel || words.replace(/\b\w/g, c => c.toUpperCase());
}

export function formatCount(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
}

export function levelSummary(count: number, noun: 'parameter' | 'variable', groups: number, country: TaxonomyCountry): string {
  if (country === 'uk') return `${formatCount(count, noun)} across ${formatCount(groups, 'group')}`;
  return `${count.toLocaleString()} ${noun}s across ${groups} groups`;
}

// Department names follow GOV.UK's organisation titles.
const UK_SUBGROUP_LABELS: Record<string, string> = {
  hmrc: 'HM Revenue and Customs (HMRC)',
  dwp: 'Department for Work and Pensions (DWP)',
  dfe: 'Department for Education (DfE)',
  dft: 'Department for Transport (DfT)',
  dcms: 'Department for Culture, Media and Sport (DCMS)',
  dhsc: 'Department of Health and Social Care (DHSC)',
  treasury: 'HM Treasury',
  ofgem: 'Ofgem',
  boe: 'Bank of England',
  revenue_scotland: 'Revenue Scotland',
  social_security_scotland: 'Social Security Scotland',
  scottish_government: 'Scottish Government',
  scottish_income_tax: 'Scottish income tax',
  wra: 'Welsh Revenue Authority',
  welsh_government: 'Welsh Government',
  dfc: 'Department for Communities (NI)',
  economic_assumptions: 'Economic assumptions',
  simulation: 'Labour supply responses',
  dynamic: 'OBR labour supply assumptions',
  all_government_totals: 'Totals across all levels of government',
  indices: 'Private rent index',
  benefit_uprating_cpi: 'Benefit uprating index',
  domestic_rates: 'Northern Ireland domestic rates',
  england: 'England-wide schemes',
  wales: 'Wales-wide schemes',
  council_tax: 'Council Tax',
  council_tax_reduction: 'Council Tax Reduction',
  kingston_upon_thames: 'Kingston upon Thames',
  policyengine: 'PolicyEngine',
  ubi_center: 'UBI Center',
  cec: "Citizens' Economic Council (CEC)",
  cps: 'Centre for Policy Studies (CPS)',
  behavioral_responses: 'Behavioural responses',
  two_child_limit: 'Two-child limit',
  abolish_council_tax: 'Abolish Council Tax',
  abolish_state_pension: 'Abolish State Pension',
  freeze_pension_credit: 'Freeze Pension Credit',
  uk_totals: 'UK totals',
  demographic: 'Demographics',
  income: 'Income',
  consumption: 'Consumption',
  wealth: 'Wealth',
  vehicle: 'Vehicles',
  owned_company: 'Company ownership',
  input: 'Other household variables',
};

// Each description lists programmes that policyengine-uk's programs.yaml
// assigns to that department, or the folder's contents.
const UK_SUBGROUP_DESCRIPTIONS: Record<string, string> = {
  all_government_totals: 'Tax, spending, and balance totals across UK, devolved, and local government',
  hmrc: 'Income tax, National Insurance, VAT, capital gains tax, duties, Child Benefit, and Tax-Free Childcare',
  dwp: 'Universal Credit, State Pension, Pension Credit, disability benefits, and legacy benefits',
  dfe: 'Free childcare entitlements and student support',
  dft: 'Vehicle excise duty, rail, and bus',
  dcms: 'The TV licence',
  treasury: 'Cost of Living and energy bill support payments',
  ofgem: 'Warm Home Discount',
  revenue_scotland: 'Land and Buildings Transaction Tax',
  social_security_scotland: 'Scottish Child Payment, Pension Age Winter Heating Payment, and Carer Support Payment',
  scottish_government: 'Funded early learning and childcare',
  wra: 'Land Transaction Tax in Wales',
  welsh_government: 'Childcare Offer for Wales',
  dfc: 'Local Housing Allowance rates for Northern Ireland',
  economic_assumptions: 'Forecasts used to uprate incomes, prices, and benefits',
  simulation: 'Changes in wages, income and labour supply',
  demographic: 'Age, family, disability, and household composition',
  income: 'Earnings, pensions, household income and poverty measures',
  consumption: 'Spending by category, used for VAT and duties',
  wealth: 'Savings, property, financial assets, private pensions and total wealth',
  household: 'Geography, post-tax income and work incentives',
  input: 'Rent, Council Tax bands, ISA balances, savings interest, debts, property, investments, other income, work status, carer benefit entitlement and disability categories',
};

const UK_PARAMETER_DESCRIPTIONS: Record<string, string> = {
  ofgem: 'Warm Home Discount, the energy price cap and Energy Price Guarantee',
  simulation: 'Behavioural response elasticities and other simulation settings',
  demographic: 'Child age limits, benefit unit rules and equivalence scales',
  consumption: 'Spending by category, carbon emissions, fuel prices and duty inputs',
  wealth: 'Corporate wealth, financial assets, land and property values',
};

/** Get a display label for a sub-group key. */
export function getSubGroupLabel(
  key: string, level: Level, country: TaxonomyCountry = 'us', kind: ExplorerKind = 'variables',
): string {
  if (country !== 'uk') return getUsSubGroupLabel(key, level);
  if (key === 'scotland' && level === 'local_authority') return 'Scotland-wide schemes';
  if (key === 'scotland' && level === 'reform') return 'Scottish Child Payment baby bonus';
  if (key === 'simulation' && kind === 'parameters') return 'Simulation settings';
  return UK_SUBGROUP_LABELS[key] ?? humanize(key);
}

/** Description for sub-groups. */
export function getSubGroupDescription(
  key: string, level: Level, country: TaxonomyCountry = 'us', kind: ExplorerKind = 'variables',
): string | null {
  if (country !== 'uk') return getUsSubGroupDescription(key, level);
  if (kind === 'parameters' && UK_PARAMETER_DESCRIPTIONS[key]) return UK_PARAMETER_DESCRIPTIONS[key];
  return UK_SUBGROUP_DESCRIPTIONS[key] ?? null;
}

const US_STATE_NAMES: Record<string, string> = {
  AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',
  CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',
  HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',
  LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',
  MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',
  NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',
  OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',
  SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',
  WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',
};

const US_LOCALITY_NAMES: Record<string, string> = {
  la: 'Los Angeles', riv: 'Riverside', nyc: 'New York City',
  ala: 'Alameda', sf: 'San Francisco', denver: 'Denver',
  harris: 'Harris County', montgomery: 'Montgomery County',
  multnomah_county: 'Multnomah County', tax: 'Local taxes',
};

function getUsSubGroupLabel(key: string, level: Level): string {
  if (level === 'federal') {
    const agencyNames: Record<string, string> = {
      irs: 'Internal Revenue Service (IRS)', hhs: 'Health & Human Services (HHS)',
      usda: 'USDA', ssa: 'Social Security Administration (SSA)',
      hud: 'Housing & Urban Development (HUD)', ed: 'Dept. of Education',
      aca: 'Affordable Care Act (ACA)', doe: 'Dept. of Energy',
      fcc: 'Federal Communications Commission (FCC)', puf: 'IRS Public Use File',
      simulation: 'Simulation',
    };
    return agencyNames[key] || key.toUpperCase();
  }
  if (level === 'state') {
    if (key === 'Cross-state') return 'Cross-state';
    return US_STATE_NAMES[key] || key;
  }
  if (level === 'local') {
    const [state, locality] = key.split('-');
    // The parameters explorer opens a state's folder before its localities.
    if (!locality) return state === 'TAX' ? US_LOCALITY_NAMES.tax : US_STATE_NAMES[state] || state;
    return `${US_LOCALITY_NAMES[locality] || locality} (${state})`;
  }
  if (level === 'territory') {
    const codes: Record<string, string> = { PR: 'Puerto Rico', GU: 'Guam', VI: 'US Virgin Islands' };
    return codes[key] || key;
  }
  if (level === 'reform') {
    // Reform sub-groups are typically program names
    return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (level === 'household') {
    const names: Record<string, string> = {
      demographic: 'Demographics', income: 'Income', expense: 'Expenses',
      assets: 'Assets', marginal_tax_rate: 'Marginal tax rates', cliff: 'Cliff analysis',
    };
    return names[key] || key;
  }
  return key;
}

function getUsSubGroupDescription(key: string, level: Level): string | null {
  if (level === 'federal') {
    const desc: Record<string, string> = {
      irs: 'Income tax, credits, deductions, and filing rules',
      hhs: 'Medicaid, CHIP, ACA subsidies, and poverty guidelines',
      usda: 'SNAP, school meals, WIC, and CSFP',
      ssa: 'Social Security benefits and payroll taxes',
      hud: 'Housing assistance and rental subsidies',
      ed: 'Pell grants and student aid',
      aca: 'Marketplace eligibility and premium subsidies',
      doe: 'Energy efficiency rebates and credits',
      fcc: 'Affordable Connectivity Program',
      simulation: 'Behavioral responses, labor supply elasticities, and simulation settings',
    };
    return desc[key] || null;
  }
  if (level === 'household') {
    const desc: Record<string, string> = {
      demographic: 'Age, marital status, disability, and household composition',
      income: 'Employment, self-employment, investment, and other income sources',
      expense: 'Childcare, medical, housing, and other deductible expenses',
      assets: 'Savings, property, and other asset holdings',
      marginal_tax_rate: 'Effective marginal rates on additional income',
      cliff: 'Benefit cliffs from income changes',
    };
    return desc[key] || null;
  }
  return null;
}

interface LevelInfo { label: string; description: string; color: string; order: number }

export const LEVEL_CONFIG: Record<Level, LevelInfo> = {
  federal:   { label: 'Federal',          description: 'IRS, HHS, USDA, SSA, HUD, and other federal agencies',            color: '#2C7A7B', order: 0 },
  state:     { label: 'State',            description: 'State-level tax and benefit programs across all 50 states + DC',   color: '#2C7A7B', order: 1 },
  local:     { label: 'Local',            description: 'City and county programs',                                          color: '#2C7A7B', order: 2 },
  territory: { label: 'Territories',      description: 'Puerto Rico and other US territories',                              color: '#2C7A7B', order: 3 },
  uk_government:   { label: 'UK government',      description: 'HMRC, DWP, DfE, DfT, HM Treasury and other UK departments and public bodies',                   color: '#2C7A7B', order: 0 },
  devolved:        { label: 'Devolved',           description: 'Revenue Scotland, Social Security Scotland, the Scottish Government, the Welsh Revenue Authority and the Welsh Government', color: '#2C7A7B', order: 1 },
  local_authority: { label: 'Local authorities',  description: 'Council Tax, Council Tax Reduction schemes and Northern Ireland domestic rates', color: '#2C7A7B', order: 2 },
  assumptions:     { label: 'Assumptions and settings', description: 'Labour supply elasticities and changes in wages and income', color: '#475569', order: 4 },
  unclassified:    { label: 'Unclassified variables', description: 'Variables whose source module is unknown or outside the recognised groups', color: colors.secondary[600], order: 6 },
  reform:    { label: 'Reforms',          description: 'Contributed reform proposals and policy experiments',               color: '#2C7A7B', order: 4 },
  household: { label: 'Household inputs', description: 'Demographics, income, expenses, and geographic inputs',             color: '#475569', order: 5 },
};

/** US level order; kept for callers that predate the country-aware taxonomy. */
export const LEVELS_ORDERED: Level[] = ['federal', 'state', 'local', 'territory', 'reform', 'household'];

const UK_LEVELS: Level[] = ['uk_government', 'devolved', 'local_authority', 'reform', 'assumptions', 'household', 'unclassified'];

/** The levels a country's explorer shows, in display order. */
export function levelsFor(country: TaxonomyCountry = 'us'): Level[] {
  return country === 'uk' ? UK_LEVELS : LEVELS_ORDERED;
}

const UK_PARAMETER_LEVELS: Partial<Record<Level, LevelInfo>> = {
  assumptions: {
    ...LEVEL_CONFIG.assumptions,
    description: 'Economic forecasts, uprating indices, and simulation settings',
  },
  household: {
    ...LEVEL_CONFIG.household,
    label: 'Household parameters',
    description: 'Consumption, demographics, poverty thresholds and wealth assumptions',
  },
  unclassified: {
    ...LEVEL_CONFIG.unclassified,
    label: 'Unclassified parameters',
    description: 'Parameters outside the recognised groups',
  },
  devolved: {
    ...LEVEL_CONFIG.devolved,
    description: 'Scottish income tax rates, Revenue Scotland, Social Security Scotland, the Scottish Government, the Welsh Revenue Authority, the Welsh Government and Northern Ireland’s Department for Communities',
  },
};

/** Display config for a level in the variables or parameters explorer. */
export function levelConfig(
  level: Level, country: TaxonomyCountry = 'us', kind: ExplorerKind = 'variables',
): LevelInfo {
  if (country === 'uk' && kind === 'parameters' && UK_PARAMETER_LEVELS[level]) {
    return UK_PARAMETER_LEVELS[level];
  }
  if (country === 'uk' && level === 'household') {
    return {
      ...LEVEL_CONFIG.household,
      label: 'Household variables',
      description: 'Demographic, income, consumption, and wealth inputs, and calculated household results such as household net income',
    };
  }
  if (country === 'uk' && level === 'reform') {
    return {
      ...LEVEL_CONFIG.reform,
      description: 'Contributed reform proposals and modelling assumptions, some enabled by default',
    };
  }
  return LEVEL_CONFIG[level];
}

/** A zeroed counter over every level. */
export function emptyLevelRecord<T>(make: () => T): Record<Level, T> {
  return Object.fromEntries((Object.keys(LEVEL_CONFIG) as Level[]).map((l) => [l, make()])) as Record<Level, T>;
}
