/**
 * Facts read from inside released packages on PyPI.
 *
 * The default branch runs ahead of the calculator, so its registry lists
 * programs that nobody can use on policyengine.org yet. PyPI holds the exact
 * package the calculator serves, including releases that have no git tag.
 */
import { gunzipSync } from 'node:zlib';
import yaml from 'js-yaml';
import { PAGE_CLAIMS } from './page-claims.js';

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

/** The program registry and the assumption defaults inside one country release. */
export async function fetchReleasedModel(country, version, fetchImpl) {
  const registry = `policyengine_${country}/programs.yaml`;
  const claims = Object.keys(PAGE_CLAIMS[country]);
  const file = path => `policyengine_${country}/parameters/${path}.yaml`;
  const { files, releasedAt } = await fetchReleasedFiles(
    `policyengine-${country}`, version, [registry, ...claims.map(file)], fetchImpl,
  );
  const assumptions = Object.fromEntries(claims.map(path => [path, latestValue(yaml.load(files.get(file(path))))]));
  return { text: files.get(registry), assumptions, releasedAt };
}

/** The value in force today in a parameter file, with or without a `values` key. */
export function latestValue(parameter, today = new Date()) {
  const values = Object.entries(parameter.values ?? parameter)
    .map(([date, value]) => [new Date(date), typeof value === 'object' && value !== null ? value.value : value])
    .filter(([date, value]) => !Number.isNaN(date.getTime()) && date <= today && value !== undefined)
    .sort(([a], [b]) => a - b);
  if (!values.length) throw new Error('parameter has no value in force');
  return values.at(-1)[1];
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
