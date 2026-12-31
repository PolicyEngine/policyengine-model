import { beforeEach, describe, expect, it, vi } from 'vitest';

import { catalogVariable, ROUTES, serveCatalog, type StoredCatalog } from './catalogAnswers';

/** Read a country's variables as a newly loaded page, which has read nothing yet. */
async function readVariables(country: string, stored: StoredCatalog) {
  const catalog = serveCatalog(stored);
  const { fetchVariables } = await import('../data/fetchMetadata');
  return { catalog, fetchVariables, read: () => fetchVariables(country) };
}

// The module caches variables per country, so each test loads a fresh copy.
beforeEach(() => { vi.resetModules(); });

describe('variableFromCatalog', () => {
  it("renames the catalog's fields to the page's own", async () => {
    const { variableFromCatalog } = await import('../data/fetchMetadata');
    expect(variableFromCatalog(catalogVariable({
      name: 'snap', label: 'SNAP allotment', description: 'Final benefit amount', entity: 'spm_unit',
      unit: 'currency-USD', definition_period: 'month', module_name: 'gov.usda.snap.snap',
      adds: ['snap_normal_allotment'], subtracts: ['snap_offset'], default_value: 0,
    }))).toEqual({
      name: 'snap', label: 'SNAP allotment', documentation: 'Final benefit amount', entity: 'spm_unit',
      valueType: 'float', definitionPeriod: 'month', unit: 'currency-USD', moduleName: 'gov.usda.snap.snap',
      isInputVariable: false, hidden_input: false, defaultValue: 0,
      adds: ['snap_normal_allotment'], subtracts: ['snap_offset'], possibleValues: undefined,
    });
  });

  it('gives a variable with listed values the type Enum, and one without a label its name', async () => {
    const { variableFromCatalog } = await import('../data/fetchMetadata');
    const variable = variableFromCatalog(catalogVariable({
      name: 'filing_status', data_type: 'str', default_value: 'SINGLE',
      enum_values: [{ value: 'SINGLE', label: 'Single' }, { value: 'JOINT', label: null }],
    }));
    expect(variable).toMatchObject({
      label: 'filing_status', valueType: 'Enum', defaultValue: 'SINGLE',
      possibleValues: [{ value: 'SINGLE', label: 'Single' }, { value: 'JOINT', label: 'JOINT' }],
    });
  });

  it('lists the variables that a parameter names, not the parameter', async () => {
    const { variableFromCatalog } = await import('../data/fetchMetadata');
    const variable = variableFromCatalog(catalogVariable({
      name: 'gross_income', adds: ['wages', 'interest'], adds_parameter_path: 'gov.irs.gross_income.sources',
    }));
    expect(variable.adds).toEqual(['wages', 'interest']);
  });

  it.each([['str', 'text'], ['date', '1970-01-01']])('shows no default for a %s variable', async (dataType, defaultValue) => {
    const { variableFromCatalog } = await import('../data/fetchMetadata');
    const variable = variableFromCatalog(catalogVariable({ name: 'label', data_type: dataType, default_value: defaultValue }));
    expect(variable.defaultValue).toBeNull();
  });
});

describe('fetchVariables', () => {
  it('reads the US variables with one request, and once', async () => {
    const { catalog, read } = await readVariables('us', { variables: [{ name: 'snap' }, { name: 'income_tax' }] });

    const { variables, folderLabels } = await read();
    await read();

    expect(Object.keys(variables)).toEqual(['snap', 'income_tax']);
    expect(folderLabels).toEqual({});
    expect(fetch).toHaveBeenCalledOnce();
    expect(catalog.count(ROUTES.variables)).toBe(1);
  });

  it("gives the UK's stored folder labels, from its search file", async () => {
    const { read } = await readVariables('uk', {
      variables: [{ name: 'income_tax' }], folders: { 'gov.hmrc': { label: 'HMRC' }, 'gov.dwp': {} },
    });
    expect((await read()).folderLabels).toEqual({ 'gov.hmrc': 'HMRC' });
  });

  it('refuses a country that the dashboard API does not serve, without a request', async () => {
    const { read } = await readVariables('ca', {});
    await expect(read()).rejects.toThrow('No metadata for country "ca"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([ROUTES.variables, ROUTES.version, ROUTES.searchFile])('fails with the message of %s, and reads again later', async (route) => {
    const { catalog, read } = await readVariables('uk', { variables: [{ name: 'income_tax' }], refused: [route] });
    await expect(read()).rejects.toThrow('The API did not answer in time.');

    catalog.answerAgain(route);
    expect(Object.keys((await read()).variables)).toEqual(['income_tax']);
  });
});

describe('UK variable modules from the build-time map', () => {
  const modules = {
    CB_HITC: 'gov.hmrc.income_tax.charges.child_benefit_hitc',
    armed_forces_independence_payment: 'gov.dwp.afip',
  };
  const snapshot = { source: { repo: 'PolicyEngine/policyengine-uk', version: '2.40.0', commit: 'a'.repeat(40) }, modules };
  const unclassified = Object.keys(modules).map((name) => ({ name, module_name: '' }));

  async function loadUk(moduleMap: unknown, variables: StoredCatalog['variables'] = unclassified) {
    const { read } = await readVariables('uk', { variables, moduleMap, countryPackageVersion: '2.40.0' });
    return (await read()).variables;
  }

  it('files UK variables by the map when it comes from the release the API serves', async () => {
    const variables = await loadUk(snapshot);
    for (const [name, moduleName] of Object.entries(modules)) expect(variables[name].moduleName).toBe(moduleName);
  });

  it('fills only missing UK modules from a partial map when most are supplied', async () => {
    const variables = await loadUk(snapshot, [
      { name: 'CB_HITC', module_name: '' },
      { name: 'armed_forces_independence_payment', module_name: 'gov.dwp.from_api' },
      { name: 'income_tax', module_name: 'gov.hmrc.income_tax' },
      { name: 'unknown', module_name: null },
    ]);
    expect(Object.values(variables).map(({ name, moduleName, sourceCommit }) => [name, moduleName, sourceCommit])).toEqual([
      ['CB_HITC', modules.CB_HITC, snapshot.source.commit],
      ['armed_forces_independence_payment', 'gov.dwp.from_api', undefined],
      ['income_tax', 'gov.hmrc.income_tax', undefined],
      ['unknown', null, undefined],
    ]);
  });

  it.each(['response', 'body'])('aborts a stalled map %s and returns the API variables', async (stage) => {
    const { read } = await readVariables('uk', { variables: unclassified, countryPackageVersion: '2.40.0' });
    const answerCatalog = vi.mocked(fetch).getMockImplementation()!;
    const pending = new Promise<never>(() => {});
    const response = new Response();
    response.json = vi.fn(() => pending);
    let mapRequest: RequestInit | undefined;
    vi.mocked(fetch).mockImplementation((input, init) => {
      if (String(input) !== ROUTES.moduleMap) return answerCatalog(input, init);
      mapRequest = init;
      return stage === 'response' ? pending : Promise.resolve(response);
    });

    vi.useFakeTimers();
    try {
      const loaded = vi.fn();
      void read().then(({ variables }) => loaded(Object.keys(variables)));
      await vi.advanceTimersByTimeAsync(5000);
      if (stage === 'body') expect(response.json).toHaveBeenCalledOnce();
      expect(loaded).toHaveBeenCalledWith(Object.keys(modules));
      expect(mapRequest?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['a map for another version', { ...snapshot, source: { ...snapshot.source, version: '2.41.0' } }],
    ['a map from another repository', { ...snapshot, source: { ...snapshot.source, repo: 'someone/fork' } }],
    ['a map with no provenance', { modules }],
    ['a map with no commit', { ...snapshot, source: { repo: snapshot.source.repo, version: '2.40.0' } }],
    ['an unavailable map', null],
  ])('leaves UK variables unclassified given %s', async (_, moduleMap) => {
    for (const variable of Object.values(await loadUk(moduleMap))) expect(variable.moduleName).toBe('');
  });
});
