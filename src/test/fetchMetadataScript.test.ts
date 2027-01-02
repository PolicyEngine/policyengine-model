import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchMetadataFiles,
  fetchParameterYamlPaths,
  fetchRegistrySnapshot,
  parseProgramsYaml,
  readPackageVersion,
  resolveRepository,
} from '../../scripts/fetch-metadata.js';
import { PAGE_DEFAULTS } from '../../scripts/page-defaults.js';
import { largestValue } from '../../scripts/released-files.js';
import { variableArchive } from './fixtures/variableArchive';

const commit = 'a'.repeat(40);
const source = { repo: 'PolicyEngine/policyengine-us', branch: 'main', commit };
const logger = { ...console, log: vi.fn(), warn: vi.fn() };
const registry = `programs:
  - id: tanf
    name: TANF
    status: in_progress
    state_implementations:
      - state: CA
        status: complete
      - state: NY
`;
const tempDirectories: string[] = [];
const ukRepo = 'PolicyEngine/policyengine-uk';
const releaseCommit = 'b'.repeat(40);
const releaseComment = `52 comment=${releaseCommit}\n`;
const releasePoetry = '[tool.poetry]\nname = "policyengine-uk"\nversion = "2.179.2"';

function releaseArchive({
  repo = 'policyengine-uk', sha = releaseCommit, pax = releaseComment,
  name = 'policyengine-uk', version = '2.179.2', extraFields = '',
  manifest = `[project]\nname = "${name}"\nversion = "${version}"\n${extraFields}`,
}: {
  repo?: string;
  sha?: string;
  pax?: string;
  name?: string;
  version?: string;
  extraFields?: string;
  manifest?: string;
} = {}) {
  const root = `${repo}-${sha}/`;
  const variables = `${root}policyengine_uk/variables/contrib/ubi_center/`;
  return variableArchive([
    { path: 'pax_global_header', type: 'g', contents: pax },
    { path: `${root}pyproject.toml`, contents: manifest },
    { path: `${variables}basic_income/basic_income.py`, contents: 'class basic_income(Variable):\n    pass\n' },
    { path: `${root}README.md`, contents: 'UK model' },
    { path: `${variables}wealth_tax.py`, contents: 'class wealth_tax(Variable):\n    pass\n' },
  ]);
}

const ukArchive = releaseArchive();
// Zero both blocks of the README member, between two variable declarations.
const prematureEnd = Buffer.from(ukArchive).fill(0, 3 * 1024, 4 * 1024);

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn<typeof fetch>(async input => {
    const url = String(input);
    if (!(url in routes)) throw new Error(`Unexpected request: ${url}`);
    const value = routes[url];
    if (value instanceof Error) throw value;
    if (value instanceof Response) return value;
    return new Response(typeof value === 'string' ? value : JSON.stringify(value));
  });
}

/** www.policyengine.org's dashboard API, which forwards metadata reads to the Public API. */
function dashboardMetadataUrl(country: string) {
  return `https://www.policyengine.org/api/metadata/${country}`;
}

/** The dashboard API's answer envelope around the Public API's metadata result. */
function dashboardAnswer(result: unknown) {
  return { status: 'ok', message: null, result };
}

function tarEntry(name: string, text: string, type: string) {
  const header = Buffer.alloc(512);
  header.write(name.slice(0, 100), 0);
  header.write(Buffer.byteLength(text).toString(8).padStart(11, '0'), 124);
  header.write(type, 156);
  const body = Buffer.alloc(Math.ceil(Buffer.byteLength(text) / 512) * 512);
  body.write(text);
  return Buffer.concat([header, body]);
}

/** A source release: long paths sit in a PAX record before their file. */
function sourcePackage(files: Record<string, string>) {
  const entries = Object.entries(files).flatMap(([name, text]) => {
    if (name.length <= 100) return [tarEntry(name, text, '0')];
    const rest = ` path=${name}\n`;
    const length = rest.length + String(rest.length + 3).length;
    return [tarEntry('PaxHeader', `${length}${rest}`, 'x'), tarEntry(name, text, '0')];
  });
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
}

/** The defaults the Assumptions page describes, as the release's parameter files, each set to 1. */
function defaultFiles(country: 'us' | 'uk', root: string) {
  return Object.fromEntries(Object.values(PAGE_DEFAULTS[country]).map(path => [
    `${root}/policyengine_${country}/parameters/${path}.yaml`, `values:\n  2020-01-01: 1\n`,
  ]));
}

/** The released package on PyPI that the calculator runs. */
function pypiRoutes(country: 'us' | 'uk', version: string, text = registry) {
  const url = `https://files.pythonhosted.org/policyengine_${country}-${version}.tar.gz`;
  return {
    [`https://pypi.org/pypi/policyengine-${country}/${version}/json`]: {
      urls: [
        { packagetype: 'bdist_wheel', url: 'https://files.pythonhosted.org/other.whl' },
        { packagetype: 'sdist', url, upload_time_iso_8601: '2026-09-01T10:00:00Z' },
      ],
    },
    [url]: new Response(sourcePackage({
      [`policyengine_${country}-${version}/policyengine_${country}/programs.yaml`]: text,
      ...defaultFiles(country, `policyengine_${country}-${version}`),
    })),
  };
}

function metadataRoutes(country: 'us' | 'uk') {
  const repo = `PolicyEngine/policyengine-${country}`;
  const rawRoot = `https://raw.githubusercontent.com/${repo}/${commit}`;
  const treeRoot = `https://api.github.com/repos/${repo}/git/trees`;
  return {
    [`https://api.github.com/repos/${repo}`]: { default_branch: 'main' },
    [`https://api.github.com/repos/${repo}/commits/main`]: { sha: commit },
    [`${treeRoot}/${commit}`]: { tree: [{ path: `policyengine_${country}`, sha: 'package-tree' }] },
    [`${treeRoot}/package-tree`]: { tree: [{ path: 'parameters', sha: 'parameter-tree' }] },
    [`${treeRoot}/parameter-tree?recursive=1`]: { tree: [{ type: 'blob', path: 'gov/rate.yaml' }] },
    [`${rawRoot}/policyengine_${country}/programs.yaml`]: registry,
    [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
    [dashboardMetadataUrl(country)]: dashboardAnswer({ version: country === 'uk' ? '2.179.2' : '1.764.6' }),
  };
}

function ukReleaseRoutes(archive = ukArchive, packageVersion = '2.179.2') {
  return {
    ...metadataRoutes('uk'),
    [`https://api.github.com/repos/${ukRepo}/git/ref/tags/2.179.2`]: { object: { type: 'commit', sha: releaseCommit } },
    [`https://raw.githubusercontent.com/${ukRepo}/${releaseCommit}/pyproject.toml`]: `[project]\nname = "policyengine-uk"\nversion = "${packageVersion}"`,
    [`https://codeload.github.com/${ukRepo}/tar.gz/${releaseCommit}`]: new Response(gzipSync(archive)),
  };
}

function requestedUrls(fetchImpl: ReturnType<typeof mockFetch>) {
  return fetchImpl.mock.calls.map(([input]) => String(input));
}

function outputDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'policyengine-registry-test-'));
  tempDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) rmSync(directory, { recursive: true });
  vi.clearAllMocks();
});

describe('released parameter values', () => {
  const read = (node: unknown) => largestValue('x', node, new Date('2026-12-31'));

  it('reads both parameter file shapes and skips values no longer in force', () => {
    expect(read({ values: { '2020-01-01': 5, '2026-01-01': 0.4 } })).toBe(0.4);
    expect(read({ '2020-01-01': { value: 2 }, metadata: { unit: 9 }, description: 'x' })).toBe(2);
  });

  it('notices a later change and a value set on one branch', () => {
    expect(read({ values: { '2020-01-01': 0, '2027-01-01': -1 } })).toBe(-1);
    expect(read({ all: { values: { '2020-01-01': 0 } }, age_threshold: { values: { '2020-01-01': 65 } }, by_decile: { 1: { values: { '2020-01-01': 0.3 } } } })).toBe(0.3);
    expect(() => read({ metadata: {} })).toThrow('no readable value');
  });
});

describe('registry snapshot fetch script', () => {
  it('resolves each repository default branch and pins its commit', async () => {
    const fetchImpl = mockFetch({
      'https://api.github.com/repos/PolicyEngine/policyengine-us': { default_branch: 'main' },
      'https://api.github.com/repos/PolicyEngine/policyengine-us/commits/main': { sha: commit },
      'https://api.github.com/repos/PolicyEngine/policyengine-uk': { default_branch: 'release/current' },
      'https://api.github.com/repos/PolicyEngine/policyengine-uk/commits/release%2Fcurrent': { sha: commit },
    });

    await expect(resolveRepository('us', fetchImpl)).resolves.toEqual(source);
    await expect(resolveRepository('uk', fetchImpl)).resolves.toEqual({
      repo: 'PolicyEngine/policyengine-uk', branch: 'release/current', commit,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('reads the default branch from git when the GitHub API refuses', async () => {
    const packet = (body: string) => (Buffer.byteLength(body) + 4).toString(16).padStart(4, '0') + body;
    const advertise = (head: string, service = '# service=git-upload-pack\n') => `${packet(service)}0000${packet(head)}`;
    const head = `${commit} HEAD\0multi_ack symref=HEAD:refs/heads/main filter\n`;
    const respond = (body: string) => vi.fn<typeof fetch>(async input => (
      String(input).startsWith('https://api.github.com/') ? new Response('', { status: 403 }) : new Response(body)
    ));
    for (const valid of [
      advertise(head),
      advertise(head.replace('multi_ack symref=HEAD:refs/heads/main', 'symref=HEAD:refs/heads/main multi_ack')),
      advertise(head, '# service=git-upload-pack'),
    ]) {
      await expect(resolveRepository('us', respond(valid))).resolves.toEqual(source);
    }
    await expect(resolveRepository('us', respond(advertise(head.slice(1))))).rejects.toThrow('default branch');
    const accented = `${commit} HEAD\0symref=HEAD:refs/heads/données`;
    await expect(resolveRepository('us', respond(advertise(accented) + packet(`${commit} refs/heads/other\n`))))
      .resolves.toEqual({ ...source, branch: 'données' });
    await expect(resolveRepository('us', respond('no refs'))).rejects.toThrow(/HTTP 403; .*default branch/);
  });

  it('preserves raw program fields and reads only the package version', () => {
    expect(parseProgramsYaml(registry)).toEqual([{
      id: 'tanf', name: 'TANF', status: 'in_progress',
      state_implementations: [{ state: 'CA', status: 'complete' }, { state: 'NY' }],
    }]);
    expect(readPackageVersion('[project]\nversion = "1.823.4" # model\n[tool.other]\nversion = "9"'))
      .toBe('1.823.4');
    expect(readPackageVersion("[tool.poetry]\nversion = '2.88.52'\n"))
      .toBe('2.88.52');
    expect(() => readPackageVersion('[tool.other]\nversion = "9"')).toThrow('package version');
    expect(() => parseProgramsYaml('programs: invalid')).toThrow('programs array');
  });

  it('ignores nested fields and apparent assignments inside multiline strings', () => {
    const manifest = `[project]
version = "2.179.2"
notes = """
version = "1"
"""
releases = [ # ]
  { notes = "}]#",
    version = "1"
  }
]
details = {
  version = "2"
}
[tool.poetry]
version = "3"`;
    expect(readPackageVersion(manifest)).toBe('2.179.2');
  });

  it.each([
    'project.name = "policyengine-uk"\nproject.version = "2.130.1"',
    'project = { name = "policyengine-uk", version = "2.130.1" }',
  ])('prefers %s over Poetry', project => {
    expect(readPackageVersion(`${project}\n${releasePoetry}`)).toBe('2.130.1');
  });

  it.each([
    ['project', 'version = "1"'],
    ['project', 'name = "policyengine-uk"'],
    ['tool.poetry', 'version = "2.179.2"'],
  ])('rejects a duplicate key in [%s] with %s', (section, extra) => {
    const manifest = `[${section}]\nname = "policyengine-uk"\nversion = "2.179.2"\n${extra}`;
    expect(() => readPackageVersion(manifest)).toThrow(/redefine|duplicate/i);
  });

  it.each(['authors = [', 'details = {]', '[[tool.releases]'])(
    'rejects malformed TOML with %s',
    extra => expect(() => readPackageVersion(`[project]\nversion = "2.179.2"\n${extra}`)).toThrow(),
  );

  it('writes commit-pinned registry provenance and the API version read through the dashboard API', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: dashboardAnswer({ version: '1.764.6' }),
      ...pypiRoutes('us', '1.764.6', 'programs:\n  - id: snap\n    name: SNAP\n    status: complete\n'),
    });

    await expect(fetchRegistrySnapshot('us', source, {
      fetchImpl, now: () => new Date('2026-09-08T12:00:00Z'), logger,
    })).resolves.toEqual({
      source: { ...source, fetchedAt: '2026-09-08T12:00:00.000Z' },
      version: '1.823.4', apiVersion: '1.764.6', programs: parseProgramsYaml(registry),
      live: {
        version: '1.764.6',
        releasedAt: '2026-09-01T10:00:00Z',
        assumptions: { incomeElasticity: 1, substitutionElasticity: 1, gainsElasticity: 1 },
        programs: [{ id: 'snap', name: 'SNAP', status: 'complete' }],
      },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('names itself in the User-Agent of its dashboard API read and keeps the client\'s Accept header', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: dashboardAnswer({ version: '1.764.6' }),
    });
    await fetchRegistrySnapshot('us', source, { fetchImpl, logger });

    const dashboardRead = fetchImpl.mock.calls.find(
      ([input]) => String(input) === dashboardMetadataUrl('us'),
    );
    expect(dashboardRead).toBeDefined();
    const sentHeaders = new Headers(dashboardRead?.[1]?.headers);
    expect(sentHeaders.get('user-agent')).toBe('policyengine-model-registry-snapshot');
    expect(sentHeaders.get('accept')).toBe('application/json');
  });

  it('keeps a registry snapshot when the dashboard API cannot be reached', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: new Error('Dashboard API offline'),
    });
    const snapshot = await fetchRegistrySnapshot('us', source, { fetchImpl, logger });
    expect(snapshot.version).toBe('1.823.4');
    expect(snapshot).not.toHaveProperty('apiVersion');
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Dashboard API offline'));
  });

  it('keeps a registry snapshot when the dashboard API refuses the read', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: new Response(
        JSON.stringify({ status: 'error', message: 'Too many requests from this address.', result: null }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ),
    });
    const snapshot = await fetchRegistrySnapshot('us', source, { fetchImpl, logger });
    expect(snapshot.version).toBe('1.823.4');
    expect(snapshot).not.toHaveProperty('apiVersion');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Too many requests from this address.'),
    );
  });

  it('keeps a registry snapshot when the firewall refuses the read with plain text', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      // Vercel's firewall answers its rate limit with plain text, not the dashboard API's JSON.
      [dashboardMetadataUrl('us')]: new Response('Too Many Requests', {
        status: 429, headers: { 'Content-Type': 'text/plain' },
      }),
    });
    const snapshot = await fetchRegistrySnapshot('us', source, { fetchImpl, logger });
    expect(snapshot.version).toBe('1.823.4');
    expect(snapshot).not.toHaveProperty('apiVersion');
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('HTTP 429'));
  });

  it('warns and leaves out the API version when the metadata has none', async () => {
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: dashboardAnswer({ variables: {} }),
    });
    const snapshot = await fetchRegistrySnapshot('us', source, { fetchImpl, logger });
    expect(snapshot).not.toHaveProperty('apiVersion');
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('did not return a version'));
  });

  it('writes only the UK module map without contacting the Public API', async () => {
    const outputDir = outputDirectory();
    const fetchImpl = mockFetch({
      ...metadataRoutes('us'), ...ukReleaseRoutes(),
      ...pypiRoutes('us', '1.764.6'), ...pypiRoutes('uk', '2.179.2'),
    });
    await fetchMetadataFiles({ outputDir, fetchImpl, logger });

    const urls = requestedUrls(fetchImpl);
    expect(urls.filter(url => url.startsWith('https://api.policyengine.org'))).toEqual([]);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(urls.filter(url => url === dashboardMetadataUrl('us'))).toHaveLength(1);
    expect(urls).not.toContainEqual(expect.stringContaining('policyengine-us/git/ref/tags/'));
    expect(urls).not.toContainEqual(expect.stringContaining('policyengine-us/tar.gz/'));
    expect(existsSync(join(outputDir, 'variable-modules-us.json'))).toBe(false);
    expect(JSON.parse(readFileSync(join(outputDir, 'variable-modules-uk.json'), 'utf8'))).toEqual({
      source: { repo: ukRepo, version: '2.179.2', commit: releaseCommit },
      modules: {
        basic_income: 'contrib.ubi_center.basic_income.basic_income',
        wealth_tax: 'contrib.ubi_center.wealth_tax',
      },
    });
    for (const country of ['us', 'uk']) {
      expect(JSON.parse(readFileSync(join(outputDir, `programs-${country}.json`), 'utf8')))
        .toMatchObject({ apiVersion: country === 'uk' ? '2.179.2' : '1.764.6' });
    }
  });

  it.each([
    ['truncated archive', ukArchive.subarray(0, -1024), '2.179.2', /missing terminator/],
    ['mismatched package version', ukArchive, '2.179.1', /package version 2\.179\.1/],
    ['2.130.1 archive served for 2.179.2', releaseArchive({ sha: commit, pax: `52 comment=${commit}\n`, version: '2.130.1' }), '2.179.2', /commit/],
    ['wrong repository root', releaseArchive({ repo: 'policyengine-us' }), '2.179.2', /root/],
    ['wrong commit in the archive root', releaseArchive({ sha: commit }), '2.179.2', /root/],
    ['wrong commit in the Git archive comment', releaseArchive({ pax: `52 comment=${commit}\n` }), '2.179.2', /commit/],
    ['removed global PAX header', ukArchive.subarray(1024), '2.179.2', /PAX/],
    ['missing PAX comment', releaseArchive({ pax: '11 mtime=0\n' }), '2.179.2', /comment/],
    ['replaced PAX terminator', releaseArchive({ pax: `52 comment=${releaseCommit}X` }), '2.179.2', /PAX/],
    ['wrong PAX length', releaseArchive({ pax: `51 comment=${releaseCommit}\n` }), '2.179.2', /PAX/],
    ['PAX mtime containing a newline', releaseArchive({ pax: releaseComment + '22 mtime=0\n11 atime=0\n' }), '2.179.2', /PAX timestamp/],
    ['malformed record after the comment', releaseArchive({ pax: releaseComment + '11 mtime=0X' }), '2.179.2', /PAX/],
    ['wrong embedded package name', releaseArchive({ name: 'policyengine-us' }), '2.179.2', /package name/],
    ['wrong embedded version', releaseArchive({ version: '2.130.1' }), '2.179.2', /package version/],
    ['dotted project name masked by Poetry', releaseArchive({
      manifest: `project.name = "policyengine-us"\nproject.version = "2.179.2"\n${releasePoetry}`,
    }), '2.179.2', /package name/],
    ['inline project version masked by Poetry', releaseArchive({
      manifest: `project = { name = "policyengine-uk", version = "2.130.1" }\n${releasePoetry}`,
    }), '2.179.2', /package version/],
    ['missing project name', releaseArchive({ manifest: `project.version = "2.179.2"\n${releasePoetry}` }), '2.179.2', /package name/],
    ['missing project version', releaseArchive({ manifest: `project.name = "policyengine-uk"\n${releasePoetry}` }), '2.179.2', /package version/],
    ['non-string project name', releaseArchive({ manifest: `project = { name = 42, version = "2.179.2" }\n${releasePoetry}` }), '2.179.2', /package name/],
    ['non-string project version', releaseArchive({ manifest: `project = { name = "policyengine-uk", version = 42 }\n${releasePoetry}` }), '2.179.2', /package version/],
    ['malformed pyproject.toml', releaseArchive({ extraFields: 'foo = invalid' }), '2.179.2', /TOML/i],
    ['release table masking the wrong version', releaseArchive({
      version: '2.130.1', extraFields: '[[tool.releases]]\nversion = "2.179.2"',
    }), '2.179.2', /package version/],
    ['project author masking the wrong name', releaseArchive({
      name: 'policyengine-us', extraFields: '[[project.authors]]\nname = "policyengine-uk"',
    }), '2.179.2', /package name/],
    ['missing pyproject.toml', Buffer.concat([ukArchive.subarray(0, 1024), ukArchive.subarray(2 * 1024)]), '2.179.2', /pyproject\.toml/],
    ['premature archive terminator', prematureEnd, '2.179.2', /after.*terminator/],
  ] as const)('writes no UK module map for a %s', async (_, archive, version, warning) => {
    const outputDir = outputDirectory();
    const fetchImpl = mockFetch(ukReleaseRoutes(archive, version));
    await fetchMetadataFiles({ countries: ['uk'], outputDir, fetchImpl, logger });
    expect(existsSync(join(outputDir, 'variable-modules-uk.json'))).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(warning));
    expect(existsSync(join(outputDir, 'programs-uk.json'))).toBe(true);
  });

  it('reads the parameter tree from the resolved commit and filters calibration files', async () => {
    const treeRoot = `https://api.github.com/repos/${source.repo}/git/trees`;
    const fetchImpl = mockFetch({
      [`${treeRoot}/${commit}`]: { tree: [{ path: 'policyengine_us', sha: 'package-tree' }] },
      [`${treeRoot}/package-tree`]: { tree: [{ path: 'parameters', sha: 'parameter-tree' }] },
      [`${treeRoot}/parameter-tree?recursive=1`]: { tree: [
        { type: 'blob', path: 'gov/hhs/tanf.yaml' },
        { type: 'blob', path: 'calibration/target.yaml' },
        { type: 'blob', path: 'README.md' },
        { type: 'tree', path: 'gov' },
      ] },
    });
    await expect(fetchParameterYamlPaths('us', source, fetchImpl))
      .resolves.toEqual(['gov/hhs/tanf.yaml']);
  });

  it('writes the snapshot even when fetching the independent parameter tree fails', async () => {
    const outputDir = outputDirectory();
    // A tree from an earlier build must not stand in for the new snapshot's commit.
    const treePath = join(outputDir, 'param-tree-us.json');
    writeFileSync(treePath, '["stale.yaml"]');
    const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${commit}`;
    const fetchImpl = mockFetch({
      'https://api.github.com/repos/PolicyEngine/policyengine-us': { default_branch: 'main' },
      'https://api.github.com/repos/PolicyEngine/policyengine-us/commits/main': { sha: commit },
      [`https://api.github.com/repos/${source.repo}/git/trees/${commit}`]: new Error('Tree unavailable'),
      [`${rawRoot}/policyengine_us/programs.yaml`]: registry,
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "1.823.4"',
      [dashboardMetadataUrl('us')]: dashboardAnswer({ version: '1.764.6' }),
    });
    await fetchMetadataFiles({ countries: ['us'], outputDir, fetchImpl, logger });
    expect(JSON.parse(readFileSync(join(outputDir, 'programs-us.json'), 'utf8'))).toMatchObject({
      source, version: '1.823.4', apiVersion: '1.764.6',
    });
    expect(existsSync(treePath)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Tree unavailable'));
  });

  it('removes an old snapshot and tree and skips a country when its default branch cannot be fetched', async () => {
    const outputDir = outputDirectory();
    const snapshotPath = join(outputDir, 'programs-us.json');
    const treePath = join(outputDir, 'param-tree-us.json');
    writeFileSync(snapshotPath, '{"stale":true}');
    writeFileSync(treePath, '["stale.yaml"]');
    const fetchImpl = mockFetch({
      'https://api.github.com/repos/PolicyEngine/policyengine-us': new Error('Network unavailable'),
    });
    await expect(fetchMetadataFiles({ countries: ['us'], outputDir, fetchImpl, logger }))
      .resolves.toBeUndefined();
    expect(existsSync(snapshotPath)).toBe(false);
    expect(existsSync(treePath)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Network unavailable'));
  });

  it('removes stale UK registry and module snapshots when refresh fails', async () => {
    const outputDir = outputDirectory();
    const snapshotPath = join(outputDir, 'programs-uk.json');
    const modulesPath = join(outputDir, 'variable-modules-uk.json');
    writeFileSync(snapshotPath, '{"stale":true}');
    writeFileSync(modulesPath, '{"stale":true}');
    expect(existsSync(modulesPath)).toBe(true);
    const rawRoot = `https://raw.githubusercontent.com/PolicyEngine/policyengine-uk/${commit}`;
    const fetchImpl = mockFetch({
      'https://api.github.com/repos/PolicyEngine/policyengine-uk': { default_branch: 'master' },
      'https://api.github.com/repos/PolicyEngine/policyengine-uk/commits/master': { sha: commit },
      [`https://api.github.com/repos/PolicyEngine/policyengine-uk/git/trees/${commit}`]: new Error('Tree unavailable'),
      [`${rawRoot}/policyengine_uk/programs.yaml`]: new Response('Not found', { status: 404 }),
      [`${rawRoot}/pyproject.toml`]: '[project]\nversion = "2.88.52"',
    });
    await expect(fetchMetadataFiles({ countries: ['uk'], outputDir, fetchImpl, logger }))
      .resolves.toBeUndefined();
    expect(existsSync(snapshotPath)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('registry snapshot skipped'));
    // The UK module map reads the API version on its own; with no version it
    // is skipped, and no earlier map survives.
    expect(existsSync(modulesPath)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('variable module map skipped'));
    expect(requestedUrls(fetchImpl)).not.toContain('https://api.policyengine.org/uk/metadata');
  });
});
