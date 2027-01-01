/** The model defaults that the Assumptions page describes, by parameter path. */
export const PAGE_DEFAULTS = {
  us: {
    incomeElasticity: 'gov/simulation/labor_supply_responses/elasticities/income',
    substitutionElasticity: 'gov/simulation/labor_supply_responses/elasticities/substitution',
    gainsElasticity: 'gov/simulation/capital_gains_responses/elasticity',
  },
  uk: {
    incomeElasticity: 'gov/simulation/labour_supply_responses/income_elasticity',
    substitutionElasticity: 'gov/simulation/labour_supply_responses/substitution_elasticity',
    gainsElasticity: 'gov/simulation/capital_gains_responses/elasticity',
    employerNiOnPay: 'gov/contrib/policyengine/employer_ni/employee_incidence',
  },
};
