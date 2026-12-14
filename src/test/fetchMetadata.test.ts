import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DASHBOARD_API_METADATA_URL = 'https://www.policyengine.org/api/metadata/uk';

const METADATA_RESULT = {
  version: '2.40.0',
  variables: { income_tax: { label: 'Income tax' } },
  parameters: { 'gov.hmrc.income_tax.rates.uk[0].rate': { label: 'Basic rate' } },
};

function jsonAnswer(body: unknown, statusCode = 200): Response {
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers only the dashboard API; any other address is unreachable. */
function answerFromDashboardApi(answer: () => Response) {
  vi.mocked(fetch).mockImplementation(async (input) => {
    if (String(input) !== DASHBOARD_API_METADATA_URL) {
      throw new TypeError(`Failed to fetch ${String(input)}`);
    }
    return answer();
  });
}

describe('fetchMetadata through the dashboard API', () => {
  beforeEach(() => {
    // The module caches metadata per country, so each test loads a fresh copy.
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("given a country then it reads the variables and parameters from the dashboard API's metadata", async () => {
    // Given
    answerFromDashboardApi(() => jsonAnswer({ status: 'ok', message: null, result: METADATA_RESULT }));
    const { fetchMetadata } = await import('../data/fetchMetadata');

    // When
    const metadata = await fetchMetadata('uk');

    // Then
    expect(metadata).toEqual({
      variables: METADATA_RESULT.variables,
      parameters: METADATA_RESULT.parameters,
    });
  });

  it('given two reads for one country then it asks the dashboard API once', async () => {
    // Given
    answerFromDashboardApi(() => jsonAnswer({ status: 'ok', message: null, result: METADATA_RESULT }));
    const { fetchMetadata, fetchMetadataRaw } = await import('../data/fetchMetadata');

    // When
    await fetchMetadata('uk').catch(() => null);
    await fetchMetadataRaw('uk').catch(() => null);

    // Then: one dashboard API read; the only other request is the UK module
    // map, a static file this app serves.
    const requested = vi.mocked(fetch).mock.calls.map(([input]) => String(input));
    expect(requested.filter((url) => url === DASHBOARD_API_METADATA_URL)).toHaveLength(1);
    expect(requested.filter((url) => url !== DASHBOARD_API_METADATA_URL)).toEqual(['/variable-modules-uk.json']);
  });

  it('given a country the dashboard API does not serve then it refuses without a request', async () => {
    // Given
    const { fetchMetadataRaw } = await import('../data/fetchMetadata');

    // When
    const reading = fetchMetadataRaw('ca');

    // Then
    await expect(reading).rejects.toThrow('No metadata for country "ca"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('given the dashboard API fails then the error carries its message', async () => {
    // Given
    answerFromDashboardApi(() =>
      jsonAnswer({ status: 'error', message: 'The Public API did not answer in time.', result: null }, 504),
    );
    const { fetchMetadata } = await import('../data/fetchMetadata');

    // When
    const reading = fetchMetadata('uk');

    // Then
    await expect(reading).rejects.toThrow('The Public API did not answer in time.');
  });
});

describe('UK variable modules from the build-time map', () => {
  const modules = {
    CB_HITC: 'gov.hmrc.income_tax.charges.child_benefit_hitc',
    armed_forces_independence_payment: 'gov.dwp.afip',
  };
  const snapshot = { source: { repo: 'PolicyEngine/policyengine-uk', version: '2.40.0', commit: 'a'.repeat(40) }, modules };
  const variables = { CB_HITC: { label: 'HITC', moduleName: '' }, armed_forces_independence_payment: { label: 'AFIP', moduleName: '' } };

  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function loadUk(served: unknown, apiVariables: unknown = variables) {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input) === DASHBOARD_API_METADATA_URL) {
        return jsonAnswer({ status: 'ok', message: null, result: { version: '2.40.0', variables: apiVariables, parameters: {} } });
      }
      if (String(input) === '/variable-modules-uk.json') {
        if (served instanceof Error) throw served;
        return jsonAnswer(served);
      }
      throw new TypeError(`Failed to fetch ${String(input)}`);
    });
    const { fetchMetadata } = await import('../data/fetchMetadata');
    return fetchMetadata('uk');
  }

  it('files UK variables by the map when it comes from the release the API serves', async () => {
    const metadata = await loadUk(snapshot);
    for (const [name, moduleName] of Object.entries(modules)) expect(metadata.variables[name].moduleName).toBe(moduleName);
  });

  it('fills only missing UK modules from a partial map when most are supplied', async () => {
    const mixed = {
      ...variables,
      armed_forces_independence_payment: { moduleName: 'gov.dwp.from_api' },
      income_tax: { moduleName: 'gov.hmrc.income_tax' },
      basic_income: { moduleName: 'contrib.basic_income' },
      unknown: { moduleName: null },
    };
    const metadata = await loadUk(snapshot, mixed);
    expect(metadata.variables).toEqual({
      ...mixed,
      CB_HITC: { ...mixed.CB_HITC, moduleName: modules.CB_HITC, sourceCommit: snapshot.source.commit },
    });
  });

  it.each(['response', 'body'])('aborts a stalled map %s and returns the API metadata', async (stage) => {
    const { fetchMetadata, fetchMetadataRaw } = await import('../data/fetchMetadata');
    answerFromDashboardApi(() => jsonAnswer({ status: 'ok', message: null, result: METADATA_RESULT }));
    await fetchMetadataRaw('uk');

    vi.useFakeTimers();
    const pending = new Promise<never>(() => {});
    const response = new Response();
    response.json = vi.fn(() => pending);
    vi.mocked(fetch).mockImplementationOnce(() => stage === 'response' ? pending : Promise.resolve(response));
    const loaded = vi.fn();
    void fetchMetadata('uk').then(loaded);

    await vi.advanceTimersByTimeAsync(5000);
    if (stage === 'body') expect(response.json).toHaveBeenCalledOnce();
    expect(loaded).toHaveBeenCalledWith({
      variables: METADATA_RESULT.variables,
      parameters: METADATA_RESULT.parameters,
    });
    expect(vi.mocked(fetch).mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  });

  it.each([
    ['a map for another version', { ...snapshot, source: { ...snapshot.source, version: '2.41.0' } }],
    ['a map from another repository', { ...snapshot, source: { ...snapshot.source, repo: 'someone/fork' } }],
    ['a map with no provenance', { modules }],
    ['a map with no commit', { ...snapshot, source: { repo: snapshot.source.repo, version: '2.40.0' } }],
    ['an unavailable map', new Error('offline')],
  ])('leaves UK variables unclassified given %s', async (_, served) => {
    const metadata = await loadUk(served);
    for (const v of Object.values(metadata.variables)) expect(v.moduleName).toBe('');
  });
});
