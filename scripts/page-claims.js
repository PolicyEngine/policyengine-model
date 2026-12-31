/**
 * The model defaults that the Assumptions page states in words. The build
 * reads each one from the release the calculator runs and stops when it no
 * longer matches, so somebody rewrites the sentence first.
 */
export const PAGE_CLAIMS = {
  us: {
    'gov/simulation/labor_supply_responses/elasticities/income': 0,
    'gov/simulation/capital_gains_responses/elasticity': 0,
  },
  uk: {
    'gov/simulation/labour_supply_responses/income_elasticity': 0,
    'gov/simulation/labour_supply_responses/substitution_elasticity': 0,
    'gov/simulation/capital_gains_responses/elasticity': 1,
    'gov/contrib/policyengine/employer_ni/employee_incidence': 1,
  },
};
