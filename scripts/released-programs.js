/**
 * The program registry inside a released country package on PyPI.
 *
 * The default branch runs ahead of the calculator, so its registry lists
 * programs that nobody can use on policyengine.org yet. PyPI holds the exact
 * package the calculator serves, including releases that have no git tag.
 */
import { gunzipSync } from 'node:zlib';

const BLOCK = 512;

/** The text of the first file in an uncompressed tar whose path matches. */
export function readTarFile(archive, matches) {
  for (let offset = 0; offset + BLOCK <= archive.length;) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every(byte => byte === 0)) return null;
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
    const prefix = field(345, 155);
    const name = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1);
    const start = offset + BLOCK;
    if ((type === '0' || type === '') && matches(name)) {
      return archive.subarray(start, start + size).toString('utf8');
    }
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  return null;
}

export async function fetchReleasedProgramsYaml(country, version, fetchImpl, options = {}) {
  const get = async (url) => {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(120_000), ...options });
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    return response;
  };
  const release = await (await get(`https://pypi.org/pypi/policyengine-${country}/${version}/json`)).json();
  const sdist = release.urls?.find(file => file.packagetype === 'sdist');
  if (!sdist?.url?.startsWith('https://files.pythonhosted.org/')) {
    throw new Error(`policyengine-${country} ${version} has no source package on PyPI`);
  }
  const archive = gunzipSync(Buffer.from(await (await get(sdist.url)).arrayBuffer()));
  const path = `policyengine_${country}/programs.yaml`;
  const text = readTarFile(archive, name => name.split('/').slice(1).join('/') === path);
  if (text === null) throw new Error(`policyengine-${country} ${version} contains no ${path}`);
  return { text, releasedAt: sdist.upload_time_iso_8601 };
}
