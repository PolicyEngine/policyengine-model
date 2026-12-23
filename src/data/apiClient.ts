import { createPolicyEngineApiClient, type Country } from '@policyengine/api-client';

// www.policyengine.org's dashboard API, which forwards reads to API v1's
// service with PolicyEngine's credential.
export const policyengine = createPolicyEngineApiClient();

/** The country as the dashboard API names it; refuses one it doesn't serve. */
export function servedCountry(country: string): Country {
  if (country !== 'us' && country !== 'uk') throw new Error(`No metadata for country "${country}"`);
  return country;
}
