/**
 * Facts read from inside released packages on PyPI.
 *
 * The default branch runs ahead of the calculator, so its registry lists
 * programs that nobody can use on policyengine.org yet. PyPI holds the exact
 * package the calculator serves, including releases that have no git tag.
 */
import { gunzipSync } from 'node:zlib';
import yaml from 'js-yaml';
import { PAGE_DEFAULTS } from './page-defaults.js';

const BLOCK = 512;

/** The text of each wanted file (path without the top folder) in an uncompressed tar. */
export function readTarFiles(archive, paths) {
  const wanted = new Set(paths);
  const found = new Map();
  // A path over 100 characters sits in a PAX record before its file.
  let longName = null;
  for (let offset = 0; offset + BLOCK <= archive.length;) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every(byte => byte === 0)) break;
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
    const prefix = field(345, 155);
    const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1);
    const start = offset + BLOCK;
    if (type === 'x') {
      longName = /^\d+ path=(.*)$/m.exec(archive.subarray(start, start + size).toString('utf8'))?.[1] ?? null;
      offset = start + Math.ceil(size / BLOCK) * BLOCK;
      continue;
    }
    longName = null;
    const path = name.split('/').slice(1).join('/');
    if ((type === '0' || type === '') && wanted.has(path)) {
      found.set(path, archive.subarray(start, start + size).toString('utf8'));
    }
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  return found;
}

/** The wanted files inside a package's source release on PyPI, and when it was released. */
export async function fetchReleasedFiles(name, version, paths, fetchImpl) {
  const get = async (url) => {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    return response;
  };
  const release = await (await get(`https://pypi.org/pypi/${name}/${version}/json`)).json();
  const sdist = release.urls?.find(file => file.packagetype === 'sdist');
  if (!sdist?.url?.startsWith('https://files.pythonhosted.org/')) {
    throw new Error(`${name} ${version} has no source package on PyPI`);
  }
  const files = readTarFiles(gunzipSync(Buffer.from(await (await get(sdist.url)).arrayBuffer())), paths);
  const missing = paths.filter(path => !files.has(path));
  if (missing.length) throw new Error(`${name} ${version} contains no ${missing.join(', ')}`);
  return { files, releasedAt: sdist.upload_time_iso_8601 };
}

/** The program registry and the page's defaults inside one country release. */
export async function fetchReleasedModel(country, version, fetchImpl) {
  const registry = `policyengine_${country}/programs.yaml`;
  const defaults = Object.entries(PAGE_DEFAULTS[country]);
  const file = path => `policyengine_${country}/parameters/${path}.yaml`;
  const { files, releasedAt } = await fetchReleasedFiles(
    `policyengine-${country}`, version, [registry, ...defaults.map(([, path]) => file(path))], fetchImpl,
  );
  const assumptions = Object.fromEntries(defaults.map(([name, path]) => [name, largestValue(name, yaml.load(files.get(file(path))))]));
  return { text: files.get(registry), assumptions, releasedAt };
}

/**
 * The value furthest from zero that a parameter takes from this year on, over
 * every branch of its file except the age rules, which only scale the others.
 */
export function largestValue(name, node, today = new Date()) {
  const found = [];
  const visit = (branch, key = '') => {
    if (!branch || typeof branch !== 'object' || key === 'metadata' || key.startsWith('age_')) return;
    const dated = Object.entries(branch.values ?? branch)
      .filter(([date]) => !Number.isNaN(Date.parse(date)) && /\d{4}-|GMT|T\d/.test(date))
      .map(([date, value]) => [new Date(date), Number(typeof value === 'object' && value ? value.value : value)])
      .sort(([a], [b]) => a - b);
    if (dated.length) {
      const start = dated.findLastIndex(([date]) => date <= today);
      found.push(...dated.slice(Math.max(start, 0)).map(([, value]) => value));
      return;
    }
    for (const [child, value] of Object.entries(branch)) visit(value, child);
  };
  visit(node);
  if (!found.length || found.some(Number.isNaN)) throw new Error(`${name} has no readable value`);
  return found.reduce((most, value) => (Math.abs(value) > Math.abs(most) ? value : most));
}

const DATA = 'src/policyengine/data';
const LOCAL_REGION = { us: 'state', uk: 'constituency' };

/** Which household files one policyengine release uses, with their record counts. */
export async function fetchDatasets(version, fetchImpl) {
  const paths = [`${DATA}/bundle/manifest.json`, `${DATA}/compatibility/us.json`, `${DATA}/compatibility/uk.json`];
  const { files, releasedAt } = await fetchReleasedFiles('policyengine', version, paths, fetchImpl);
  const { data_releases: releases } = JSON.parse(files.get(paths[0]));
  const describe = (country, region) => {
    const release = releases[country];
    const path = release.region_datasets[region].path_template;
    const [name] = Object.entries(release.datasets).find(([, file]) => file.path === path) ?? [];
    const { records } = JSON.parse(files.get(`${DATA}/compatibility/${country}.json`));
    const artifact = records.flatMap(record => Object.values(record.artifacts)).find(item => item.path === path);
    if (!name || !artifact?.households) throw new Error(`policyengine ${version} doesn't describe its ${country} ${region} data`);
    return { name, households: artifact.households, year: artifact.year, repo: release.data_package.repo_id };
  };
  return {
    version,
    releasedAt,
    us: { national: describe('us', 'national'), local: describe('us', LOCAL_REGION.us) },
    uk: { national: describe('uk', 'national'), local: describe('uk', LOCAL_REGION.uk) },
  };
}
