export interface SubstitutionElasticity {
  decile: string;
  lower: number;
  central: number;
  higher: number;
}

export interface ElasticityDefaults {
  incomeElasticity: { lower: number; central: number; higher: number };
  substitutionElasticities: SubstitutionElasticity[];
  capitalGainsPersistent: number;
  capitalGainsTransitory: number;
}

// CBO sensitivity estimates. PolicyEngine US defaults to zero for these responses.
export const cboDefaults: ElasticityDefaults = {
  incomeElasticity: { lower: -0.10, central: -0.05, higher: 0.00 },
  substitutionElasticities: [
    { decile: '0-10%', lower: 0.15, central: 0.31, higher: 0.47 },
    { decile: '10-20%', lower: 0.15, central: 0.28, higher: 0.42 },
    { decile: '20-30%', lower: 0.15, central: 0.27, higher: 0.38 },
    { decile: '30-40%', lower: 0.15, central: 0.27, higher: 0.38 },
    { decile: '40-50%', lower: 0.15, central: 0.25, higher: 0.35 },
    { decile: '50-60%', lower: 0.15, central: 0.25, higher: 0.35 },
    { decile: '60-70%', lower: 0.15, central: 0.22, higher: 0.29 },
    { decile: '70-80%', lower: 0.15, central: 0.22, higher: 0.29 },
    { decile: '80-90%', lower: 0.15, central: 0.22, higher: 0.29 },
    { decile: '90-100%', lower: 0.15, central: 0.22, higher: 0.29 },
  ],
  capitalGainsPersistent: -0.79,
  capitalGainsTransitory: -1.20,
};

// UK capital gains realisation response (policyengine-uk
// gov.simulation.capital_gains_responses): realised gains scale by
// ((1 - t1) / (1 - t0)) ^ elasticity. The central value and the sensitivities
// are Advani, Lonsdale and Summers's; the separate Business Asset Disposal
// Relief value is the OBR's, used only when switched on.
export const ukCapitalGains = {
  retentionElasticity: 1.0,
  sensitivities: [0.5, 2.0],
  separateBadrElasticity: 1.4,
};

// UK labour supply response (policyengine-uk
// gov.simulation.labour_supply_responses): both elasticities are 0 unless a
// reform sets them, and each relative change is capped at 100% (bounds.*).
// These are the values PolicyEngine uses when it turns the response on, from
// its UK behavioural responses report (the CBO's central estimates; the
// substitution value is the CBO's average over primary earners).
// policyengine.py reads only these two elasticities; the OBR model in
// policyengine_uk.dynamics runs only when an analysis calls it.
export const ukLabourSupply = {
  incomeElasticity: -0.05,
  substitutionElasticity: 0.25,
};

export const UK_BEHAVIOURAL_REPORT_URL = 'https://www.policyengine.org/uk/research/behavioural-responses';

export const OBR_LABOUR_SUPPLY_NOTE_URL = 'https://obr.uk/docs/dlm_uploads/NICS-Cut-Impact-on-Labour-Supply-Note.pdf';

const ukModel = 'https://github.com/PolicyEngine/policyengine-uk/blob/3.11.1/policyengine_uk';
const incidence = `${ukModel}/parameters/gov/contrib/policyengine/employer_ni`;
const niVariables = `${ukModel}/variables/gov/hmrc/national_insurance`;

export const ukPaySources = {
  'Employment income': `${ukModel}/variables/input/employment_income.py`,
  'Employer costs': `${ukModel}/variables/contrib/policyengine/employer_ni/employer_ni_fixed_employer_cost_change.py`,
  'Employee share': `${incidence}/employee_incidence.yaml`,
  'Consumer share': `${incidence}/consumer_incidence.yaml`,
  'Capital share': `${incidence}/capital_incidence.yaml`,
  'Exemption cap': `${ukModel}/parameters/gov/hmrc/national_insurance/salary_sacrifice_pension_cap.yaml`,
  'NI earnings': `${niVariables}/salary_sacrifice_pension_ni_excess.py`,
  'Returned pay': `${ukModel}/variables/gov/hmrc/pensions/salary_sacrifice_returned_to_income.py`,
  'Pay reduction': `${niVariables}/salary_sacrifice_broad_base_haircut.py`,
  'Reduction rate': `${ukModel}/parameters/gov/contrib/behavioral_responses/salary_sacrifice_broad_base_haircut_rate.yaml`,
  'OBR calculation': `${ukModel}/dynamics/labour_supply.py`,
};

export const BLOG_URL = 'https://www.policyengine.org/us/research/us-behavioral-responses';

export const sources = {
  laborSupply: 'CBO, "How the Supply of Labor Responds to Changes in Fiscal Policy" (2012)',
  elasticityReview: 'Primary earners by earnings decile. CBO, "How the Supply of Labor Responds to Changes in Fiscal Policy" (2012), Table 1.',
  capitalGains: 'CBO, "New Evidence on the Tax Elasticity of Capital Gains" (Working Paper 2012-09). PolicyEngine US defaults to zero for the capital gains response.',
  ukCapitalGains: 'Advani, Lonsdale and Summers (2024), "Reforming Capital Gains Tax", CenTax, pages 36-37',
};

export const UK_CAPITAL_GAINS_SOURCE_URL =
  'https://centax.org.uk/wp-content/uploads/2024/10/AdvaniLonsdaleSummers2024_CGTReform.pdf';
