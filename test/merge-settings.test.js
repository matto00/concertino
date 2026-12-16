'use strict';
// CON-236: the settings the merge path reads (core/scripts/lib/merge-settings.cjs).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const ms = require('../core/scripts/lib/merge-settings.cjs');
const { withDefaults } = require('../lib/config');

const CLI = path.join(__dirname, '..', 'core', 'scripts', 'lib', 'merge-settings.cjs');

// ---- which deny and ask rules cover `gh pr merge` ---------------------------
const COVERS = [
  'Bash', 'Bash(*)', 'Bash()', 'Bash(gh pr merge:*)', 'Bash(gh pr merge 12:*)', 'Bash(gh pr merge --squash:*)',
  'Bash(gh pr merge)', 'Bash(gh pr merge*)', 'Bash(gh:*)', 'Bash(gh *)', 'Bash(gh pr *)', 'Bash(gh pr:*)',
  'Bash(*merge*)', 'Bash(gh pr merge 1 --squash --match-head-commit *)', 'Bash(g*)',
];
const NOT_COVERS = [
  'Bash(git push:*)', 'Bash(gh pr view:*)', 'Bash(gh pr create:*)', 'Bash(gh issue *)', 'Bash(ghx:*)',
  'Bash(npm test:*)', 'Bash(scripts/concertino/merge-pr.sh:*)', 'Read(~/x)', 'Task(concertino-auditor)',
  'WebFetch', 'Edit', 'Bashful', 'mcp__x__merge', 42, null, undefined, {},
];
for (const rule of COVERS) {
  test('ruleCoversMerge: ' + JSON.stringify(rule) + ' covers gh pr merge', () => assert.equal(ms.ruleCoversMerge(rule), true));
}
for (const rule of NOT_COVERS) {
  test('ruleCoversMerge: ' + JSON.stringify(rule) + ' does not', () => assert.equal(ms.ruleCoversMerge(rule), false));
}

// ---- reading files ------------------------------------------------------------
function tmpFile(name, text) {
  const f = path.join(mkTmpDir('concertino-ms-'), name);
  if (text !== undefined) fs.writeFileSync(f, text);
  return f;
}

test('scanFile: a missing file is not a finding', () => assert.deepEqual(ms.scanFile(tmpFile('x.json')), { missing: true }));

test('scanFile: deny and ask rules that cover the merge are found, others are not', () => {
  const f = tmpFile('s.json', JSON.stringify({ permissions: {
    allow: ['Bash(gh pr merge:*)'], deny: ['Bash(gh pr merge:*)', 'Bash(git push:*)'], ask: ['Bash(gh *)', 'Read(x)'],
  } }));
  assert.deepEqual(ms.scanFile(f).findings, [
    { list: 'deny', rule: 'Bash(gh pr merge:*)' },
    { list: 'ask', rule: 'Bash(gh *)' },
  ]);
});

test('scanFile: an allow rule is never a finding', () => {
  const f = tmpFile('s.json', JSON.stringify({ permissions: { allow: ['Bash', 'Bash(gh pr merge:*)'] } }));
  assert.deepEqual(ms.scanFile(f).findings, []);
});

test('scanFile: a file that cannot be parsed is an error, not an empty result', () => {
  const r = ms.scanFile(tmpFile('s.json', '{ nope'));
  assert.ok(r.error && /cannot be parsed/.test(r.error));
  assert.equal(r.findings, undefined);
});

test('scanFile: odd shapes do not throw and are not findings', () => {
  for (const body of ['null', '[]', '"x"', '{"permissions":null}', '{"permissions":{"deny":"Bash"}}', '{"permissions":{"ask":{"a":1}}}']) {
    assert.deepEqual(ms.scanFile(tmpFile('s.json', body)).findings, [], body);
  }
});

test('the command line: scan prints one line per finding and exits 1; clean exits 0', () => {
  const bad = tmpFile('a.json', JSON.stringify({ permissions: { deny: ['Bash(gh pr merge:*)'] } }));
  const good = tmpFile('b.json', JSON.stringify({ permissions: { deny: ['Bash(git push:*)'] } }));
  const broken = tmpFile('c.json', '{');
  const missing = tmpFile('d.json');
  let r = spawnSync(process.execPath, [CLI, 'scan', bad, good, missing], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, bad + '\tDENY\tBash(gh pr merge:*)\n');
  r = spawnSync(process.execPath, [CLI, 'scan', broken], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\tERROR\tcannot be parsed/);
  r = spawnSync(process.execPath, [CLI, 'scan', good, missing], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

// ---- the planning-artifact root ---------------------------------------------------
test('deriveChangeRoot: the root of the per-change directory, with the defaults per provider kind', () => {
  assert.equal(ms.deriveChangeRoot({ kind: 'openspec' }), 'openspec');
  assert.equal(ms.deriveChangeRoot({ kind: 'none' }), 'spec');
  assert.equal(ms.deriveChangeRoot(undefined), 'spec');
  assert.equal(ms.deriveChangeRoot({ kind: 'openspec', changeDir: 'docs/plans/changes/<CHANGE_NAME>' }), 'docs/plans');
  assert.equal(ms.deriveChangeRoot({ kind: 'openspec', changeDir: 'plans/<CHANGE_NAME>' }), 'plans');
});

test('deriveChangeRoot: an explicit changeRoot wins', () => {
  assert.equal(ms.deriveChangeRoot({ kind: 'openspec', changeRoot: 'custom/root' }), 'custom/root');
});

test('lib/config.js withDefaults agrees with the module for every shape above', () => {
  for (const sp of [{ kind: 'openspec' }, { kind: 'none' }, { kind: 'openspec', changeDir: 'plans/<CHANGE_NAME>' }, { kind: 'openspec', changeRoot: 'x/y' }, { kind: 'openspec', changeDir: 'a/b/changes/<CHANGE_NAME>' }]) {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'examples', 'generic.json'), 'utf8'));
    raw.specProvider = Object.assign({}, sp);
    assert.equal(withDefaults(raw).specProvider.changeRoot, ms.deriveChangeRoot(sp), JSON.stringify(sp));
  }
});

test('the command line: archive-prefix reads the raw config; an unreadable config is refused', () => {
  const ok = tmpFile('c.json', JSON.stringify({ specProvider: { kind: 'openspec' } }));
  let r = spawnSync(process.execPath, [CLI, 'archive-prefix', ok], { encoding: 'utf8' });
  assert.equal(r.stdout, 'openspec\n');
  r = spawnSync(process.execPath, [CLI, 'archive-prefix', tmpFile('nope.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  r = spawnSync(process.execPath, [CLI, 'archive-prefix', tmpFile('bad.json', '[')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  r = spawnSync(process.execPath, [CLI, 'archive-prefix', tmpFile('arr.json', '[]')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
});

// ---- the merge method ---------------------------------------------------------------
test('mergeMethod: squash by default; squash, merge and rebase accepted; anything else refused', () => {
  assert.deepEqual(ms.mergeMethod({}), { method: 'squash' });
  assert.deepEqual(ms.mergeMethod({ agentMerge: {} }), { method: 'squash' });
  for (const m of ['squash', 'merge', 'rebase']) assert.deepEqual(ms.mergeMethod({ agentMerge: { mergeMethod: m } }), { method: m });
  for (const bad of ['Squash', 'fast-forward', '', null, 3, '--auto']) {
    assert.ok(ms.mergeMethod({ agentMerge: { mergeMethod: bad } }).error, JSON.stringify(bad));
  }
});

test('the command line: method and enabled', () => {
  const f = tmpFile('c.json', JSON.stringify({ agentMerge: { enabled: true, mergeMethod: 'rebase' } }));
  assert.equal(spawnSync(process.execPath, [CLI, 'method', f], { encoding: 'utf8' }).stdout, 'rebase\n');
  assert.equal(spawnSync(process.execPath, [CLI, 'enabled', f], { encoding: 'utf8' }).stdout, 'true\n');
  const off = tmpFile('o.json', JSON.stringify({ agentMerge: { enabled: 'yes' } }));
  assert.equal(spawnSync(process.execPath, [CLI, 'enabled', off], { encoding: 'utf8' }).stdout, 'false\n');
  const bad = tmpFile('m.json', JSON.stringify({ agentMerge: { mergeMethod: 'nope' } }));
  assert.equal(spawnSync(process.execPath, [CLI, 'method', bad], { encoding: 'utf8' }).status, 1);
});
