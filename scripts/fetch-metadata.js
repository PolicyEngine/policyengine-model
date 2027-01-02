/**
 * Snapshot the default-branch program registries and parameter YAML file trees.
 * Run: node scripts/fetch-metadata.js (also called by `bun run build`).
 * Fetch failures are warnings: the app can fall back to API metadata.
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createPolicyEngineApiClient } from '@policyengine/api-client';
import yaml from 'js-yaml';
import { parse } from 'smol-toml';
import { fetchDatasets, fetchReleasedModel } from './released-files.js';
import { extractVariableModules } from './variable-modules.js';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const REPO_MAP = {
  us: 'policyengine-us',
  uk: 'policyengine-uk',
};
const USER_AGENT = 'policyengine-model-registry-snapshot';
const REQUEST_TIMEOUT_MILLISECONDS = 30_000;

async function request(url, fetchImpl) {
  const headers = { 'User-Agent': USER_AGENT };
  if (url.startsWith('https://api.github.com/')) {
    headers.Accept = 'application/vnd.github+json';
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetchImpl(url, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
  });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response;
}

/**
 * The default branch and its HEAD from the address `git clone` reads. Vercel's
 * builds call GitHub's API without a token and can hit its limit; this
 * address doesn't count against it.
 */
async function resolveFromGitRefs(repo, fetchImpl) {
  const response = await request(
    `https://github.com/${repo}/info/refs?service=git-upload-pack`,
    fetchImpl,
  );
  // Packet lengths count bytes. Latin-1 keeps one character per byte.
  const refs = Buffer.from(await response.arrayBuffer()).toString('latin1');
  // Each packet starts with its own length in four hex digits, and 0000 ends a
  // section. HEAD comes first, then its capabilities in any order.
  const packets = [];
  for (let start = 0; start < refs.length && packets.length < 2;) {
    const length = Number.parseInt(refs.slice(start, start + 4), 16);
    if (Number.isNaN(length)) break;
    if (length > 4) packets.push(refs.slice(start + 4, start + length));
    start += Math.max(length, 4);
  }
  const [, commit, capabilities] = packets[1]?.match(/^([a-f0-9]{40}) HEAD\0([^\n]*)/) ?? [];
  const name = capabilities?.match(/(?:^| )symref=HEAD:refs\/heads\/([^ ]+)/)?.[1];
  if (!commit || !name) throw new Error(`${repo} did not advertise its default branch`);
  const branch = Buffer.from(name, 'latin1').toString('utf8');
  return { repo, branch, commit };
}

/** Resolve a repository's actual default branch, then pin all files to its HEAD. */
export async function resolveRepository(country, fetchImpl = globalThis.fetch) {
  const name = REPO_MAP[country];
  if (!name) throw new Error(`Unsupported country: ${country}`);
  const repo = `PolicyEngine/${name}`;
  try {
    return await resolveFromApi(repo, fetchImpl);
  } catch (error) {
    try {
      return await resolveFromGitRefs(repo, fetchImpl);
    } catch (fallbackError) {
      throw new Error(`${error.message}; ${fallbackError.message}`);
    }
  }
}

async function resolveFromApi(repo, fetchImpl) {
  const apiRoot = `https://api.github.com/repos/${repo}`;
  const info = await (await request(apiRoot, fetchImpl)).json();
  const branch = info.default_branch;
  if (typeof branch !== 'string' || !branch) {
    throw new Error(`${repo} did not return a default branch`);
  }

  const head = await (await request(
    `${apiRoot}/commits/${encodeURIComponent(branch)}`,
    fetchImpl,
  )).json();
  if (typeof head.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(head.sha)) {
    throw new Error(`${repo} did not return a commit SHA`);
  }
  return { repo, branch, commit: head.sha };
}

/* Poetry supplies package metadata only for manifests without a project. */
export function readPackageVersion(pyproject, expectedName) {
  const { project, tool } = parse(pyproject);
  const { name, version } = project ?? tool?.poetry ?? {};
  if (expectedName && name !== expectedName) throw new Error('pyproject.toml package name mismatch');
  if (typeof version !== 'string' || !version) throw new Error('pyproject.toml has no string package version');
  return version;
}

/** Keep the raw registry shape; the browser uses the existing API transform. */
export function parseProgramsYaml(contents) {
  const registry = yaml.load(contents);
  if (!registry || !Array.isArray(registry.programs)) {
    throw new Error('programs.yaml must contain a programs array');
  }
  return registry.programs;
}

export async function fetchRegistrySnapshot(country, source, {
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
} = {}) {
  const rawRoot = `https://raw.githubusercontent.com/${source.repo}/${source.commit}`;
  const [registry, pyproject] = await Promise.all([
    request(`${rawRoot}/policyengine_${country}/programs.yaml`, fetchImpl)
      .then(response => response.text()),
    request(`${rawRoot}/pyproject.toml`, fetchImpl)
      .then(response => response.text()),
  ]);

  const snapshot = {
    source: { ...source, fetchedAt: now().toISOString() },
    version: readPackageVersion(pyproject),
    programs: parseProgramsYaml(registry),
  };

  // The production API's version, read through www.policyengine.org's
  // dashboard API, which forwards it to the Public API with PolicyEngine's
  // credential. A failed read must not prevent a fresh registry snapshot.
  try {
    const metadata = await dashboardApiClient(fetchImpl).getMetadata(country, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
    });
    const apiVersion = metadata?.version;
    if (typeof apiVersion === 'string' && apiVersion) snapshot.apiVersion = apiVersion;
    else logger.warn(`  ${country}: production API did not return a version`);
  } catch (error) {
    logger.warn(`  ${country}: could not read production API version — ${error.message}`);
  }

  // The registry of the release the calculator runs. The coverage page lists
  // this one and marks what the default branch has added since.
  if (snapshot.apiVersion) {
    try {
      const { text, assumptions, releasedAt } = await fetchReleasedModel(country, snapshot.apiVersion, fetchImpl);
      snapshot.live = { version: snapshot.apiVersion, releasedAt, assumptions, programs: parseProgramsYaml(text) };
    } catch (error) {
      logger.warn(`  ${country}: could not read the released registry — ${error.message}`);
    }
  }
  return snapshot;
}

/** The dashboard API client, sending this script's User-Agent on each request. */
function dashboardApiClient(fetchImpl) {
  return createPolicyEngineApiClient({
    fetch: (input, init = {}) => {
      const headers = new Headers(init.headers);
      headers.set('User-Agent', USER_AGENT);
      return fetchImpl(input, { ...init, headers });
    },
  });
}

/** Fetch only the parameter subtree, using the same resolved commit as coverage. */
export async function fetchParameterYamlPaths(country, source, fetchImpl = globalThis.fetch) {
  const treeRoot = `https://api.github.com/repos/${source.repo}/git/trees`;
  const root = await (await request(`${treeRoot}/${source.commit}`, fetchImpl)).json();
  const packageTree = root.tree?.find(entry => entry.path === `policyengine_${country}`);
  if (!packageTree?.sha) throw new Error('Package directory missing from repository tree');

  const packageFiles = await (await request(`${treeRoot}/${packageTree.sha}`, fetchImpl)).json();
  const parameters = packageFiles.tree?.find(entry => entry.path === 'parameters');
  if (!parameters?.sha) throw new Error('Parameter directory missing from repository tree');

  const files = await (await request(`${treeRoot}/${parameters.sha}?recursive=1`, fetchImpl)).json();
  if (files.truncated) throw new Error('GitHub returned a truncated parameter tree');
  if (!Array.isArray(files.tree)) throw new Error('GitHub did not return a parameter tree');
  return files.tree
    .filter(entry => entry.type === 'blob'
      && entry.path.endsWith('.yaml')
      && !entry.path.startsWith('calibration/'))
    .map(entry => entry.path);
}

/** The policyengine release the production API runs, and the newest one on PyPI. */
export async function fetchDatasetSnapshot(fetchImpl = globalThis.fetch, now = () => new Date()) {
  const metadata = await dashboardApiClient(fetchImpl).getMetadata('us', {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
  });
  const live = metadata?.policyengine_version;
  if (typeof live !== 'string') throw new Error('production API returned no policyengine version');
  const latest = (await (await request('https://pypi.org/pypi/policyengine/json', fetchImpl)).json()).info.version;
  return {
    fetchedAt: now().toISOString(),
    live: await fetchDatasets(live, fetchImpl),
    latest: await fetchDatasets(latest, fetchImpl),
  };
}

/** The country package version the production API serves, read through the dashboard API. */
export async function fetchApiModelVersion(country, fetchImpl = globalThis.fetch) {
  const metadata = await dashboardApiClient(fetchImpl).getMetadata(country, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
  });
  const version = metadata?.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('production API returned no package version');
  }
  return version;
}

/** The commit a release tag names, following an annotated tag to its commit. */
export async function resolveTagCommit(repo, tag, fetchImpl = globalThis.fetch) {
  const ref = await (await request(`https://api.github.com/repos/${repo}/git/ref/tags/${tag}`, fetchImpl)).json();
  let target = ref.object;
  if (target?.type === 'tag') {
    target = (await (await request(`https://api.github.com/repos/${repo}/git/tags/${target.sha}`, fetchImpl)).json()).object;
  }
  if (target?.type !== 'commit' || !/^[0-9a-f]{40}$/.test(target.sha ?? '')) {
    throw new Error(`tag ${tag} does not resolve to a commit`);
  }
  return target.sha;
}

/**
 * The class-to-module map for the package release the production API serves.
 * The UK API serves no module names, so the variables explorer files UK
 * variables by this map. It comes from the release with the API's version,
 * not the default branch, and the browser applies it only while the versions
 * still match.
 */
export async function fetchVariableModuleSnapshot(country, repo, fetchImpl = globalThis.fetch) {
  const version = await fetchApiModelVersion(country, fetchImpl);
  const commit = await resolveTagCommit(repo, version, fetchImpl);
  const pyproject = await request(`https://raw.githubusercontent.com/${repo}/${commit}/pyproject.toml`, fetchImpl);
  const packageVersion = readPackageVersion(await pyproject.text(), REPO_MAP[country]);
  if (packageVersion !== version) {
    throw new Error(`tag ${version} resolves to ${commit} with package version ${packageVersion}`);
  }
  const response = await request(`https://codeload.github.com/${repo}/tar.gz/${commit}`, fetchImpl);
  const archive = gunzipSync(Buffer.from(await response.arrayBuffer()));
  const { modules, pyproject: manifest } = extractVariableModules(country, archive, commit);
  if (!manifest) throw new Error('Archive missing pyproject.toml');
  if (readPackageVersion(manifest, REPO_MAP[country]) !== version) {
    throw new Error('Archive package version mismatch');
  }
  return { source: { repo, version, commit }, modules };
}

export async function fetchMetadataFiles({
  countries = ['us', 'uk'],
  outputDir = PUBLIC_DIR,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
} = {}) {
  try {
    mkdirSync(outputDir, { recursive: true });
  } catch (error) {
    logger.warn(`Could not create metadata output directory — ${error.message}`);
    return;
  }

  for (const country of countries) {
    const snapshotPath = join(outputDir, `programs-${country}.json`);
    const treePath = join(outputDir, `param-tree-${country}.json`);
    const modulesPath = join(outputDir, `variable-modules-${country}.json`);
    let source;
    try {
      // A failed refresh must not leave a snapshot or parameter tree from an
      // earlier build behind, so whatever is written comes from one commit.
      rmSync(snapshotPath, { force: true });
      rmSync(treePath, { force: true });
      rmSync(modulesPath, { force: true });
      source = await resolveRepository(country, fetchImpl);
    } catch (error) {
      logger.warn(`  ${country}: could not resolve registry source — ${error.message}`);
      continue;
    }

    await Promise.all([
      (async () => {
        try {
          const snapshot = await fetchRegistrySnapshot(country, source, { fetchImpl, now, logger });
          writeFileSync(snapshotPath, JSON.stringify(snapshot));
          logger.log(`  ${country}: wrote ${snapshotPath} (${snapshot.programs.length} programs)`);
        } catch (error) {
          logger.warn(`  ${country}: registry snapshot skipped — ${error.message}`);
        }
      })(),
      (async () => {
        try {
          const paths = await fetchParameterYamlPaths(country, source, fetchImpl);
          writeFileSync(treePath, JSON.stringify(paths));
          logger.log(`  ${country}: wrote ${treePath} (${paths.length} files)`);
        } catch (error) {
          logger.warn(`  ${country}: parameter tree skipped — ${error.message}`);
        }
      })(),
      (async () => {
        // The UK API serves no module names; the US API does.
        if (country !== 'uk') return;
        try {
          const snapshot = await fetchVariableModuleSnapshot(country, source.repo, fetchImpl);
          writeFileSync(modulesPath, JSON.stringify(snapshot));
          logger.log(`  ${country}: wrote ${modulesPath} (${Object.keys(snapshot.modules).length} classes, ${snapshot.source.version})`);
        } catch (error) {
          logger.warn(`  ${country}: variable module map skipped — ${error.message}`);
        }
      })(),
    ]);
  }
  logger.log('Done.');
}

/** Save which household files the calculator and the newest package use. */
export async function fetchDatasetFile({ outputDir = PUBLIC_DIR, fetchImpl = globalThis.fetch, logger = console } = {}) {
  const path = join(outputDir, 'datasets.json');
  rmSync(path, { force: true });
  try {
    writeFileSync(path, JSON.stringify(await fetchDatasetSnapshot(fetchImpl)));
    logger.log(`  wrote ${path}`);
  } catch (error) {
    logger.warn(`  datasets skipped — ${error.message}`);
  }
}

// Importing helpers in offline tests must never start network requests.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fetchMetadataFiles().then(() => fetchDatasetFile()).catch(error => console.warn(`Metadata refresh skipped — ${error.message}`));
}
