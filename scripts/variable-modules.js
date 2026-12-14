/** Read variable declarations from a GitHub commit archive without extracting it. */

function readString(buffer, start, length) {
  return buffer.subarray(start, start + length).toString('utf8').split('\0')[0];
}

/** PAX lengths include the prefix and final newline. Values can contain newlines. */
function paxValue(contents, key) {
  let value;
  for (let offset = 0; offset < contents.length;) {
    const space = contents.indexOf(0x20, offset);
    if (space < 0) throw new Error('Missing PAX archive length separator');
    const length = contents.toString('latin1', offset, space);
    if (!/^[0-9]+$/.test(length)) throw new Error('Invalid PAX archive length');
    const end = offset + Number(length);
    if (end <= space + 1 || end > contents.length || contents[end - 1] !== 0x0a) {
      throw new Error('Invalid PAX archive record');
    }
    const record = /^([^=\s\0]+)=(.*)$/s.exec(contents.toString('utf8', space + 1, end - 1));
    if (!record) throw new Error('Invalid PAX archive record');
    const [, name, field] = record;
    if (/^[amc]time$/.test(name) && !/^-?\d+(?:\.\d+)?$/.test(field)) {
      throw new Error('Invalid PAX timestamp');
    }
    if (name === key) {
      if (value !== undefined) throw new Error(`Duplicate PAX ${key}`);
      value = field;
    }
    offset = end;
  }
  return value;
}

function verifyHeaderChecksum(header) {
  // Tar counts all eight bytes of the checksum field as spaces.
  const field = header.toString('latin1', 148, 156);
  const checksum = header.reduce((sum, byte, index) =>
    sum + (index >= 148 && index < 156 ? 0x20 : byte), 0);
  if (!/^ *[0-7]+[\0 ]*$/.test(field) || parseInt(field, 8) !== checksum) {
    throw new Error('Invalid archive header checksum');
  }
}

function* tarFiles(tar, country, commit) {
  const zeroBlock = Buffer.alloc(512);
  const expectedRoot = `policyengine-${country}-${commit}/`;
  let pendingExtension = false;
  let nextPath;
  for (let offset = 0; offset < tar.length;) {
    if (offset + 512 > tar.length) throw new Error('Truncated archive header');
    const header = tar.subarray(offset, offset + 512);
    if (header.equals(zeroBlock)) {
      if (!tar.subarray(offset + 512, offset + 1024).equals(zeroBlock)) {
        throw new Error('Invalid archive terminator');
      }
      if (tar.subarray(offset + 1024).some(byte => byte !== 0)) {
        throw new Error('Nonzero content after archive terminator');
      }
      if (pendingExtension) throw new Error('Dangling archive extension record');
      return;
    }
    verifyHeaderChecksum(header);
    const sizeField = readString(header, 124, 12).trim();
    if (!/^[0-7]+$/.test(sizeField)) throw new Error('Invalid archive file size');
    const size = parseInt(sizeField, 8);
    const start = offset + 512;
    const end = start + size;
    const paddedEnd = start + Math.ceil(size / 512) * 512;
    if (!Number.isSafeInteger(end) || paddedEnd > tar.length) throw new Error('Truncated archive file');
    const contents = tar.subarray(start, end);
    const type = readString(header, 156, 1);
    if (commit && offset === 0 && type !== 'g') {
      throw new Error('Pinned archive missing initial global PAX header');
    }
    const prefix = readString(header, 345, 155);
    const name = readString(header, 0, 100);
    offset = paddedEnd;

    // Even a PAX or GNU extension without a path needs a following member.
    pendingExtension = type === 'x' || type === 'g' || type === 'L' || type === 'K';
    if (pendingExtension) {
      if (type === 'x') nextPath = paxValue(contents, 'path') ?? nextPath;
      // git archive records the full commit in the initial global PAX comment.
      if (type === 'g') {
        const comment = paxValue(contents, 'comment');
        if (commit && comment !== commit) throw new Error('Missing or mismatched PAX commit comment');
      }
      if (type === 'L') nextPath = readString(contents, 0, contents.length).replace(/\n$/, '');
      continue;
    }
    const path = nextPath ?? (prefix ? `${prefix}/${name}` : name);
    nextPath = undefined;
    if (commit && !path.startsWith(expectedRoot)) {
      throw new Error(`Expected repository and commit root ${expectedRoot}, got ${path}`);
    }
    if (type === '0' || type === '') yield { path, contents };
  }
  throw new Error('Truncated archive: missing terminator');
}

/**
 * Exact, case-sensitive class names, including several classes in one file and
 * declarations whose Variable base is split over lines. Ambiguous names are omitted.
 */
export function extractVariableModules(country, tar, commit) {
  const packagePrefix = `policyengine_${country}/variables/`;
  const paths = [];
  const modules = new Map();
  let pyproject;
  for (const file of tarFiles(tar, country, commit)) {
    // GitHub archives place the repository contents under one top-level directory.
    const packagePath = file.path.slice(file.path.indexOf('/') + 1);
    if (packagePath === 'pyproject.toml') {
      if (pyproject !== undefined) throw new Error('Duplicate archive pyproject.toml');
      pyproject = file.contents.toString('utf8');
    }
    if (!packagePath.startsWith(packagePrefix)) continue;
    const path = packagePath.slice(packagePrefix.length);
    if (!path.endsWith('.py') || path.endsWith('__init__.py')) continue;
    paths.push(path);
    const moduleName = path.replace(/\.py$/, '').replace(/\//g, '.');
    for (const match of file.contents.toString('utf8').matchAll(/^class\s+(\w+)\s*\(\s*Variable\s*\)\s*:/gm)) {
      const name = match[1];
      modules.set(name, modules.has(name) && modules.get(name) !== moduleName ? null : moduleName);
    }
  }
  if (!paths.length || !modules.size) throw new Error('Archive contains no variable declarations');
  return {
    pyproject,
    paths: paths.sort(),
    modules: Object.fromEntries([...modules].filter(([, moduleName]) => moduleName !== null).sort(([a], [b]) => a.localeCompare(b))),
  };
}
