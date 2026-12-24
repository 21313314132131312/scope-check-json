// Reproduce the CLI contract using only Node.js built-ins and fictional inputs.
// Run from the repository root: node --test tests/cli.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
function run(before, after, allow, expected) {
  const dir = mkdtempSync(join(tmpdir(), 'scope-check-test-'));
  try {
    const args = [cli];
    const files = [];
    for (const [flag, name, input] of [
      ['--before', 'before.json', before],
      ['--after', 'after.json', after],
      ['--allow', 'allow.txt', allow],
      ...(expected === undefined ? [] : [['--expect-file', 'expect.json', expected]])
    ]) {
      const path = join(dir, name);
      const bytes = Buffer.from(input);
      writeFileSync(path, bytes);
      args.push(flag, path);
      files.push([path, bytes]);
    }
    const child = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.ifError(child.error);
    assert.equal(child.signal, null);
    assert.equal(child.stderr, '');
    for (const [path, bytes] of files) assert.deepEqual(readFileSync(path), bytes);
    return { code: child.status, report: JSON.parse(child.stdout), raw: child.stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function result(out, code, status) {
  assert.equal(out.code, code);
  assert.equal(out.report.status, status);
  return out.report;
}

test('allowed edit passes and uses stable legacy output', () => {
  const r = result(run('{"theme":"light"}', '{"theme":"dark"}', '/theme'), 0, 'PASS');
  assert.deepEqual(r, { status: 'PASS', total: 1, outside: 0, no_changes: false,
    changes: [{ pointer: '/theme', kind: 'VALUE_CHANGED', allowed: true }] });
});
test('an extra edit is reported separately', () => {
  const r = result(run('{"theme":"light","level":1}', '{"theme":"dark","level":2}', '/theme'), 1, 'OUTSIDE');
  assert.equal(r.outside, 1);
  assert.deepEqual(r.changes.filter(x => !x.allowed).map(x => x.pointer), ['/level']);
});
test('equal objects with different key order and spacing are no-change', () => {
  const r = result(run('{"a":1,"b":2}', '{ "b":2, "a":1 }', ''), 0, 'PASS');
  assert.equal(r.no_changes, true);
  assert.deepEqual(r.changes, []);
});
test('an allowed object path does not allow its child edits', () => {
  const r = result(run('{"a":{"b":1}}', '{"a":{"b":2}}', '/a'), 1, 'OUTSIDE');
  assert.deepEqual(r.changes, [{ pointer: '/a/b', kind: 'VALUE_CHANGED', allowed: false }]);
});
test('whole object addition is atomic', () => {
  const r = result(run('{}', '{"a":{"b":1}}', '/a'), 0, 'PASS');
  assert.deepEqual(r.changes, [{ pointer: '/a', kind: 'ADDED', allowed: true }]);
});
test('whole object replacement with different type is atomic', () => {
  const r = result(run('{"a":{"b":1}}', '{"a":2}', '/a'), 0, 'PASS');
  assert.equal(r.changes[0].kind, 'TYPE_CHANGED');
});
test('escape tilde, slash and empty-string keys exactly', () => {
  const r = result(run('{"a/b~":1,"":1}', '{"a/b~":2,"":2}', '/a~1b~0\n/'), 0, 'PASS');
  assert.deepEqual(r.changes.map(c => c.pointer), ['/', '/a~1b~0']);
});
test('numeric token spelling is exact', () => {
  const r = result(run('{"n":1}', '{"n":1.0}', ''), 1, 'OUTSIDE');
  assert.equal(r.changes[0].pointer, '/n');
});
test('array equality compares entire arrays; no inherited index permission', () => {
  const r = result(run('{"a":[1,2]}', '{"a":[2,1]}', '/a/0'), 1, 'OUTSIDE');
  assert.deepEqual(r.changes, [{ pointer: '/a', kind: 'ARRAY_CHANGED', allowed: false }]);
  result(run('{"a":[1,2]}', '{"a":[2,1]}', '/a'), 0, 'PASS');
});
test('duplicate JSON keys are invalid', () => {
  result(run('{"a":1,"a":2}', '{}', ''), 2, 'ERROR');
});
test('malformed JSON is invalid', () => {
  result(run('{}', '{"a":}', '/a'), 2, 'ERROR');
});
test('non-object root is invalid', () => {
  result(run('{}', '[1,2]', '/a'), 2, 'ERROR');
});
test('malformed JSON Pointer is invalid', () => {
  result(run('{}', '{}', '/bad~2'), 2, 'ERROR');
});
test('expectation meets the allowed intended new value', () => {
  const r = result(run('{"a":1}', '{"a":2}', '/a', '{"/a":2}'), 0, 'PASS');
  assert.deepEqual(r.expectations, [{ pointer: '/a', matched: true }]);
  assert.equal(r.expectation_failed, 0);
});
test('scope-only pass is not sufficient when expected value differs', () => {
  const r = result(run('{"a":1}', '{"a":3}', '/a', '{"/a":2}'), 1, 'EXPECTATION_FAILED');
  assert.deepEqual(r.expectations, [{ pointer: '/a', matched: false }]);
  assert.equal(r.expectation_failed, 1);
});
test('unchanged wrong value is a failed expectation', () => {
  const r = result(run('{"a":1}', '{"a":1}', '/a', '{"/a":2}'), 1, 'EXPECTATION_FAILED');
  assert.equal(r.no_changes, true);
});
test('unchanged already-correct value is a pass but not proof of editing', () => {
  const r = result(run('{"a":2}', '{"a":2}', '/a', '{"/a":2}'), 0, 'PASS');
  assert.equal(r.no_changes, true);
});
test('missing differs from null while present null can match', () => {
  result(run('{}', '{}', '/a', '{"/a":null}'), 1, 'EXPECTATION_FAILED');
  result(run('{"a":null}', '{"a":null}', '/a', '{"/a":null}'), 0, 'PASS');
});
test('expectations cannot extend the allowlist', () => {
  result(run('{}', '{}', '/a', '{"/b":1}'), 2, 'ERROR');
});
test('empty expectation is invalid', () => {
  result(run('{}', '{}', '/a', '{}'), 2, 'ERROR');
});
test('expected arrays compare atomically; traversing array elements is invalid', () => {
  result(run('{"a":[1]}', '{"a":[1]}', '/a', '{"/a":[1]}'), 0, 'PASS');
  result(run('{"a":[1]}', '{"a":[1]}', '/a/0', '{"/a/0":1}'), 2, 'ERROR');
});
test('outside status takes precedence over expectation failure', () => {
  const r = result(run('{"a":1,"b":1}', '{"a":3,"b":2}', '/a', '{"/a":2}'), 1, 'OUTSIDE');
  assert.equal(r.expectation_failed, 1);
  assert.equal(r.outside, 1);
});
test('expectation number tokens differ by spelling', () => {
  result(run('{"a":1}', '{"a":1}', '/a', '{"/a":1.0}'), 1, 'EXPECTATION_FAILED');
});
test('literal field values do not appear in report output', () => {
  const out = run('{"a":"fictional-before-marker"}', '{"a":"fictional-after-marker"}',
    '/a', '{"/a":"fictional-expected-marker"}');
  result(out, 1, 'EXPECTATION_FAILED');
  assert.doesNotMatch(out.raw, /fictional-(before|after|expected)-marker/);
  assert.deepEqual(Object.keys(out.report.expectations[0]).sort(), ['matched', 'pointer']);
});
