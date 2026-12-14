import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { extractVariableModules } from '../../scripts/variable-modules.js';
import { fetchVariableModuleSnapshot } from '../../scripts/fetch-metadata.js';
import { variableArchive } from './fixtures/variableArchive';

const tagCommit = 'b'.repeat(40);
const root = `policyengine-uk-${tagCommit}/`;
const archivePrefix = `${root}policyengine_uk/variables/`;
const files = [
  { path: `${archivePrefix}gov/hmrc/income_tax/charges/child_benefit_hitc.py`, contents: 'class CB_HITC(Variable):\n    pass\n' },
  { path: `${archivePrefix}gov/hmrc/student_loans/student_loan_repayment.py`, contents: 'class student_loan_repayment(Variable):\n    pass\n\nclass has_student_loan(Variable):\n    pass\n\nclass student_loan_interest_rate(Variable):\n    pass\n' },
  { path: `${archivePrefix}gov/dwp/afip.py`, contents: 'class armed_forces_independence_payment(Variable):\n    pass\n' },
  { path: `${archivePrefix}gov/dwp/jsa.py`, contents: 'class jsa(Variable):\n    pass\n' },
  { path: `${archivePrefix}gov/dwp/multiline.py`, contents: 'class multiline_class(\n    Variable\n):\n    pass\n' },
  { path: `${archivePrefix}gov/dwp/__init__.py`, contents: '' },
  { path: `${root}tests/example.py`, contents: 'class not_a_model_variable(Variable):\n    pass\n' },
];

function paxRecord(key: string, value: string) {
  const body = ` ${key}=${value}\n`;
  const bytes = Buffer.byteLength(body);
  let length = bytes + 1;
  while (length !== bytes + String(length).length) {
    length = bytes + String(length).length;
  }
  return `${length}${body}`;
}

describe('UK class-to-module snapshot', () => {
  it('maps exact class names, multiple classes per file, and multiline declarations', () => {
    const tree = extractVariableModules('uk', variableArchive(files));
    expect(tree.modules).toEqual({
      CB_HITC: 'gov.hmrc.income_tax.charges.child_benefit_hitc',
      student_loan_repayment: 'gov.hmrc.student_loans.student_loan_repayment',
      has_student_loan: 'gov.hmrc.student_loans.student_loan_repayment',
      student_loan_interest_rate: 'gov.hmrc.student_loans.student_loan_repayment',
      armed_forces_independence_payment: 'gov.dwp.afip',
      jsa: 'gov.dwp.jsa',
      multiline_class: 'gov.dwp.multiline',
    });
    expect(tree.paths).toHaveLength(5);
    expect(tree.modules).not.toHaveProperty('JSA');
    expect(tree.modules).not.toHaveProperty('afip');
    expect(tree.modules).not.toHaveProperty('not_a_model_variable');
    for (const moduleName of Object.values(tree.modules) as string[]) {
      expect(tree.paths).toContain(`${moduleName.replace(/\./g, '/')}.py`);
    }
  });

  it('supports USTAR prefixes and PAX and GNU long file names', () => {
    const longPath = `${archivePrefix}gov/dwp/${'long_directory_'.repeat(6)}/example.py`;
    const tree = extractVariableModules('uk', variableArchive([
      { path: 'example.py', prefix: `${archivePrefix}gov/hmrc`, contents: 'class prefix_variable(Variable):\n    pass\n' },
      { path: 'pax-header', type: 'x', contents: paxRecord('path', longPath) },
      { path: 'placeholder.py', contents: 'class pax_variable(Variable):\n    pass\n' },
      { path: '././@LongLink', type: 'L', contents: longPath.replace('example.py', 'gnu.py') + '\0' },
      { path: 'placeholder.py', contents: 'class gnu_variable(Variable):\n    pass\n' },
    ]));
    expect(tree.paths).toContain('gov/hmrc/example.py');
    expect(tree.paths).toContain(longPath.slice(archivePrefix.length));
    expect(tree.paths).toContain(longPath.slice(archivePrefix.length).replace('example.py', 'gnu.py'));
    expect(tree.modules).toHaveProperty('prefix_variable', 'gov.hmrc.example');
    expect(tree.modules).toHaveProperty('pax_variable');
    expect(tree.modules).toHaveProperty('gnu_variable');
  });

  it('reads a multiline PAX path through the declared byte boundary', () => {
    const path = 'gov/dwp/café\nexample.py';
    const archive = variableArchive([
      { path: 'pax_global_header', type: 'g', contents: paxRecord('comment', tagCommit) },
      { path: 'pax-header', type: 'x', contents: paxRecord('path', archivePrefix + path) + paxRecord('mtime', '-0.25') },
      { path: 'placeholder.py', contents: 'class example(Variable):\n    pass\n' },
    ]);
    expect(extractVariableModules('uk', archive, tagCommit).paths).toEqual([path]);
  });

  it.each(['mtime', 'atime', 'ctime'])('rejects malformed %s in a correctly framed PAX record', key => {
    const archive = variableArchive([
      { path: 'pax-header', type: 'x', contents: paxRecord(key, '1.2.3') },
      ...files,
    ]);
    expect(() => extractVariableModules('uk', archive)).toThrow(/PAX timestamp/);
  });

  it('counts PAX bytes, including multibyte text before the comment', () => {
    const withNote = (length: number) => variableArchive([
      { path: 'pax_global_header', type: 'g', contents: `${length} note=é\n52 comment=${tagCommit}\n` },
      ...files,
    ]);
    expect(extractVariableModules('uk', withNote(11), tagCommit).modules.jsa).toBe('gov.dwp.jsa');
    expect(() => extractVariableModules('uk', withNote(10), tagCommit)).toThrow(/PAX/);
  });

  it.each([
    ['conflicting', 'a'.repeat(40)],
    ['identical', tagCommit],
  ])('rejects %s comments in a single global PAX header', (_, first) => {
    const archive = variableArchive([
      { path: 'pax_global_header', type: 'g', contents: `52 comment=${first}\n52 comment=${tagCommit}\n` },
      ...files,
    ]);
    expect(() => extractVariableModules('uk', archive, tagCommit)).toThrow(/comment/i);
  });

  it('omits ambiguous names and rejects incomplete or unrelated archives', () => {
    const tree = extractVariableModules('uk', variableArchive([
      { path: `${archivePrefix}gov/a.py`, contents: 'class duplicate(Variable):\n    pass\n' },
      { path: `${archivePrefix}gov/b.py`, contents: 'class duplicate(Variable):\n    pass\n' },
    ]));
    expect(tree.modules).toEqual({});
    expect(() => extractVariableModules('uk', Buffer.alloc(100))).toThrow('Truncated');
    expect(() => extractVariableModules('uk', variableArchive(files).subarray(0, 520))).toThrow('Truncated');
    expect(() => extractVariableModules('us', variableArchive(files))).toThrow('no variable declarations');
  });

  it('rejects an archive truncated at a member boundary', () => {
    // The first variable occupies one header block and one data block.
    const truncated = variableArchive(files).subarray(0, 1024);
    expect(() => extractVariableModules('uk', truncated)).toThrow('Truncated');
  });

  it('requires two consecutive zero blocks in the archive terminator', () => {
    const archive = variableArchive(files);
    expect(() => extractVariableModules('uk', archive.subarray(0, -512))).toThrow('terminator');
    archive[archive.length - 1] = 1;
    expect(() => extractVariableModules('uk', archive)).toThrow('terminator');
  });

  it('allows zero padding after the terminator but rejects later nonzero bytes', () => {
    const padded = Buffer.concat([variableArchive(files), Buffer.alloc(1024)]);
    expect(extractVariableModules('uk', padded).modules.jsa).toBe('gov.dwp.jsa');
    padded[padded.length - 1] = 1;
    expect(() => extractVariableModules('uk', padded)).toThrow(/after.*terminator/);
  });

  it('checks the header checksum of every member', () => {
    const archive = variableArchive(files);
    archive[1024] ^= 1; // Change the second member's name without updating its checksum.
    expect(() => extractVariableModules('uk', archive)).toThrow('checksum');
  });

  it.each([
    { type: 'x', contents: '11 mtime=0\n' }, // A PAX extension without a path.
    { type: 'g', contents: '11 mtime=0\n' },
    { type: 'L', contents: 'next.py\0' },
    { type: 'K', contents: 'link-target\0' },
  ])('rejects a dangling $type extension record', ({ type, contents }) => {
    const archive = variableArchive([files[0], { path: 'extension', type, contents }]);
    expect(() => extractVariableModules('uk', archive)).toThrow('Dangling');
  });

  const repo = 'PolicyEngine/policyengine-uk';
  const metadataUrl = 'https://www.policyengine.org/api/metadata/uk';
  const routes = (overrides: Record<string, unknown> = {}) => {
    const all: Record<string, unknown> = {
      // The dashboard API's envelope around the Public API's metadata result.
      [metadataUrl]: { status: 'ok', message: null, result: { version: '2.130.1' } },
      [`https://api.github.com/repos/${repo}/git/ref/tags/2.130.1`]: { object: { type: 'tag', sha: 'tagobject' } },
      [`https://api.github.com/repos/${repo}/git/tags/tagobject`]: { object: { type: 'commit', sha: tagCommit } },
      [`https://raw.githubusercontent.com/${repo}/${tagCommit}/pyproject.toml`]: new Response('[project]\nname = "policyengine-uk"\nversion = "2.130.1"'),
      [`https://codeload.github.com/${repo}/tar.gz/${tagCommit}`]: new Response(gzipSync(variableArchive([
        { path: 'pax_global_header', type: 'g', contents: `52 comment=${tagCommit}\n` },
        ...files,
        { path: `${root}pyproject.toml`, contents: '[project]\nname = "policyengine-uk"\nversion = "2.130.1"' },
      ]))),
      ...overrides,
    };
    return vi.fn<typeof fetch>(async input => {
      const value = all[String(input)];
      if (value === undefined) throw new Error(`Unexpected request: ${input}`);
      if (value instanceof Response) return value;
      return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
    });
  };

  it('maps classes from the release the API serves, and records its repository, version and commit', async () => {
    const fetchImpl = routes();
    const snapshot = await fetchVariableModuleSnapshot('uk', repo, fetchImpl);
    expect(snapshot.source).toEqual({ repo, version: '2.130.1', commit: tagCommit });
    expect(snapshot.modules).toMatchObject({
      CB_HITC: 'gov.hmrc.income_tax.charges.child_benefit_hitc',
      armed_forces_independence_payment: 'gov.dwp.afip',
    });
    expect(fetchImpl.mock.calls.map(([input]) => String(input))).not.toContain('https://api.policyengine.org/uk/metadata');
  });

  it.each(['', 'name = 123', 'name = "policyengine-us"'])('refuses a tagged package with an invalid name (%s)', async name => {
    await expect(fetchVariableModuleSnapshot('uk', repo, routes({
      [`https://raw.githubusercontent.com/${repo}/${tagCommit}/pyproject.toml`]: new Response(`[project]\n${name}\nversion = "2.130.1"`),
    }))).rejects.toThrow(/package name/);
  });

  it('refuses a map when the API reports no version or the tag names no commit', async () => {
    await expect(fetchVariableModuleSnapshot('uk', repo, routes({
      [metadataUrl]: { status: 'ok', message: null, result: {} },
    }))).rejects.toThrow('no package version');
    await expect(fetchVariableModuleSnapshot('uk', repo, routes({
      [`https://api.github.com/repos/${repo}/git/ref/tags/2.130.1`]: { object: { type: 'tree', sha: 'x' } },
    }))).rejects.toThrow('does not resolve to a commit');
  });
});
