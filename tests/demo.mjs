// A one-command Scope Check demonstration. Only synthetic files are created.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('../skills/scope-check/scripts/snapshot-check.mjs', import.meta.url));
const cliArgs = process.argv.slice(2);
if (cliArgs.length > 1 || (cliArgs.length === 1 && cliArgs[0] !== '--diagnostics'))
  throw new Error('Usage: node tests/demo.mjs [--diagnostics]');
const diagnostics = cliArgs.length === 1;

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function invoke(...args) {
  const child = spawnSync(process.execPath, [checker, ...args], {
    encoding: 'utf8', timeout: 20000, maxBuffer: 1024 * 1024,
  });
  if (child.error || child.signal || child.status === null)
    throw new Error('Checker could not complete: ' + (child.error?.message || child.signal));
  let body;
  try { body = JSON.parse(child.stdout); }
  catch { throw new Error('Checker did not return its expected JSON report'); }
  assert.equal(child.stderr, '', 'Unexpected checker stderr');
  return { code: child.status, body, raw: child.stdout };
}

const root = mkdtempSync(join(realpathSync(tmpdir()), 'scope-check-demo-'));
const target = 'settings-demo.json';
const extra = 'unapproved-demo.txt';
const allowText = '/theme\n';
const expectText = '{"/theme":"dark"}';
const beforeText = '{"theme":"light","locale":"en"}';
const approvedText = '{"theme":"dark","locale":"en"}';
let passed = 0;

try {
  const before = join(root, 'before');
  const after = join(root, 'after');
  const allow = join(root, 'allow.txt');
  const expect = join(root, 'expected.json');
  mkdirSync(before);
  mkdirSync(after);
  writeFileSync(join(before, target), beforeText);
  writeFileSync(allow, allowText);
  writeFileSync(expect, expectText);

  // Fingerprint the baseline and pin the approval files before any candidate edit.
  const first = invoke('fingerprint', '--dir', before);
  assert.equal(first.code, 0);
  assert.equal(first.body.status, 'PASS');
  assert.match(first.body.sha256, /^[a-f0-9]{64}$/);
  const verification = [
    'verify', '--before-dir', before, '--after-dir', after, '--target', target,
    '--allow', allow, '--expect-file', expect,
    '--before-sha256', first.body.sha256,
    '--allow-sha256', digest(allowText), '--expect-sha256', digest(expectText),
  ];
  console.log('Scope Check demo: approve only /theme = "dark".');
  console.log('All files and approval records below are fictional and temporary.\n');

  const cases = [
    { label: 'Approved edit', text: approvedText, code: 0, status: 'PASS', outside: 0, fields: 0, expected: 0 },
    { label: 'Extra file added', text: approvedText, addFile: true, code: 1, status: 'VIOLATION', outside: 1, fields: 0, expected: 0 },
    { label: 'Unapproved field edited', text: '{"theme":"dark","locale":"fr"}', code: 1, status: 'VIOLATION', outside: 0, fields: 1, expected: 0 },
    { label: 'Wrong approved value', text: '{"theme":"blue","locale":"en"}', code: 1, status: 'VIOLATION', outside: 0, fields: 0, expected: 1 },
  ];
  for (const item of cases) {
    writeFileSync(join(after, target), item.text);
    if (item.addFile) writeFileSync(join(after, extra), 'fictional surprise');
    const result = invoke(...verification);
    assert.equal(result.code, item.code, item.label + ' exit');
    assert.equal(result.body.status, item.status, item.label + ' status');
    assert.equal(result.body.outside_entries, item.outside, item.label + ' extra entries');
    assert.equal(result.body.field_outside, item.fields, item.label + ' fields');
    assert.equal(result.body.expectation_failed, item.expected, item.label + ' expected values');
    // Default reports must not reveal relative filenames or field pointer values.
    assert.ok(!Object.hasOwn(result.body, 'outside_diagnostics'), 'Default report unexpectedly included diagnostics');
    for (const privateText of [target, extra, '/theme', '/locale'])
      assert.ok(!result.raw.includes(privateText), 'Default report disclosed a path or pointer');
    console.log(`${item.label}: ${result.body.status} (exit ${result.code}; extra entries ${item.outside}, fields outside approval ${item.fields}, wrong expected values ${item.expected})`);
    if (item.addFile) rmSync(join(after, extra));
    passed++;
  }
  assert.equal(readFileSync(join(before, target), 'utf8'), beforeText);
  assert.equal(readFileSync(allow, 'utf8'), allowText);
  assert.equal(readFileSync(expect, 'utf8'), expectText);
  console.log(`\n${passed}/${cases.length} checks passed. Default result reports no relative filenames or field pointers.`);

  if (diagnostics) {
    // This optional opt-in is for the generated fictional example only.
    writeFileSync(join(after, target), approvedText);
    writeFileSync(join(after, extra), 'fictional surprise');
    const result = invoke(...verification, '--diagnostics');
    assert.equal(result.code, 1, 'Diagnostic case exit');
    assert.equal(result.body.status, 'VIOLATION');
    assert.deepEqual(result.body.outside_diagnostics, [{ path: extra, change: 'added' }]);
    console.log('\nOpt-in diagnostics (FICTIONAL relative path only; may expose real filenames on real data):');
    console.log(JSON.stringify(result.body.outside_diagnostics, null, 2));
  }
} finally {
  // Remove only the exact temporary directory this process created.
  rmSync(root, { recursive: true, force: true });
}
