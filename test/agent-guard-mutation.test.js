'use strict';
// CON-261: mutation tests for the agent guard. Each rule's deciding line
// carries a "guard-mutation:<id>" comment. For every id this test rewrites that
// one line in a temp copy of the guard so the rule never fires (or, for the
// example exemption, never exempts), then asserts that a case the rule decides
// goes the other way. A rule whose test cannot fail would be a guard in name only.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { mkTmpDir } = require('./support/tmp');
const { makeScriptsDir } = require('./support/follow-up-policy');

const SRC = path.resolve(__dirname, '..', 'core', 'scripts');
const FILES = ['agent-guard.cjs'].concat(fs.readdirSync(path.join(SRC, 'lib')).filter((f) => f.endsWith('.cjs')).map((f) => 'lib/' + f));

const P = fs.realpathSync(mkTmpDir('con261-mut-'));
function put(rel, body) {
  const abs = path.join(P, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
put('backend/.env', 'DATABASE_URL=invented-value\n');
put('backend/.env.example', 'DATABASE_URL=\n');
put('clean/readme.txt', 'x\n');
fs.symlinkSync(path.join(P, 'backend', '.env'), path.join(P, 'clean', 'innocent.txt'));

const bash = (command, extra) => Object.assign({ tool_name: 'Bash', tool_input: { command }, cwd: P }, extra || {});
const OPTS = { refuseInPlaceEdits: true };

// CON-295: the filing rules read the policy file beside the guard, or the one named by scriptDir.
const FU = makeScriptsDir();
const FU_OFF = makeScriptsDir({ policy: null });
const FU_OPTS = { refuseInPlaceEdits: true, scriptDir: FU.dir };
const save = (input) => ({ tool_name: 'mcp__linear__save_issue', tool_input: Object.assign({ title: 't' }, input), cwd: P });

// id: [payload the rule decides, whether the intact guard allows it, options (default OPTS)]. The mutant decides the other way.
const CASES = {
  'env-file-read': [bash('cat backend/.env'), false],
  'env-file-read-tool': [{ tool_name: 'Read', tool_input: { file_path: path.join(P, 'missing', '.env') }, cwd: P }, false],
  'symlink-target': [{ tool_name: 'Read', tool_input: { file_path: path.join(P, 'clean', 'innocent.txt') }, cwd: P }, false],
  'recursive-search': [bash('grep -rn DATABASE_URL backend'), false],
  'find-walk': [bash('find . -type f -exec cat {} \\;'), false],
  'find-exec': [bash('find clean -maxdepth 0 -exec env \\;'), false],
  'proc-environ': [bash('cat /proc/1/environ'), false],
  'env-dump': [bash('printenv'), false],
  'in-place-edit': [bash('sed -i s/a/b/ f', { agent_type: 'concertino-executor' }), false],
  'example-exemption': [bash('cat backend/.env.example'), true],
  'failure-path': [{}, false],
  'park-priority': [save({ priority: 4, labels: ['Follow-up', 'parked'] }), true, FU_OPTS],
  'never-park': [save({ priority: 4, labels: ['Follow-up', 'Bug'] }), true, FU_OPTS],
  'parked-removal': [save({ id: 'CON-9', removeLabels: ['parked'] }), false, FU_OPTS],
  'follow-up-detect': [save({ priority: 4, labels: ['infra'] }), true, FU_OPTS],
  'follow-up-case': [save({ priority: 4, labels: ['Follow-up', 'parked', 'bug'] }), false, FU_OPTS],
  'follow-up-parent': [save({ priority: 4, labels: ['Follow-up', 'parked'], parentId: 'CON-9' }), false, FU_OPTS],
  'follow-up-labels': [save({ priority: 4, labels: ['Follow-up'] }), false, FU_OPTS],
  'policy-state': [save({ priority: 4, labels: ['Follow-up'] }), true, { refuseInPlaceEdits: true, scriptDir: FU_OFF.dir }],
};

function lineOf(text, id) {
  const lines = text.split('\n');
  const idx = [];
  lines.forEach((l, i) => { if (new RegExp('guard-mutation:' + id + '(?![a-z-])').test(l)) idx.push(i); });
  return { lines, idx };
}

// if (COND) ...  ->  if (false && (COND)) ...  Strings are skipped when matching the closing paren.
function neverFires(line) {
  const at = line.indexOf('if (') + 4;
  let depth = 1; let k = at;
  for (; k < line.length && depth > 0; k++) {
    const ch = line[k];
    if (ch === "'" || ch === '"' || ch === '`') { k++; while (k < line.length && line[k] !== ch) { if (line[k] === '\\') k++; k++; } continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
  }
  assert.equal(depth, 0, 'unbalanced condition: ' + line.trim());
  const close = k - 1;
  return line.slice(0, at - 4) + 'if (false && (' + line.slice(at, close) + '))' + line.slice(close + 1);
}

function mutatedCopy(id) {
  const dir = mkTmpDir('con261-mutant-');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  let hits = 0;
  for (const f of FILES) {
    let text = fs.readFileSync(path.join(SRC, f), 'utf8');
    const { lines, idx } = lineOf(text, id);
    hits += idx.length;
    if (idx.length === 1) {
      const line = lines[idx[0]];
      assert.equal(line.split('if (').length - 1, 1, 'the marked line must hold exactly one "if (": ' + line.trim());
      lines[idx[0]] = neverFires(line);
      assert.notEqual(lines[idx[0]], line, 'the replacement must change the line');
      text = lines.join('\n');
    }
    fs.writeFileSync(path.join(dir, f), text);
  }
  assert.equal(hits, 1, 'anchor guard-mutation:' + id + ' must appear exactly once, found ' + hits);
  return require(path.join(dir, 'agent-guard.cjs'));
}

const intact = require(path.join(SRC, 'agent-guard.cjs'));

for (const [id, [payload, allowedWhenIntact, opts]] of Object.entries(CASES)) {
  test('mutation ' + id + ': the intact guard decides the case, the mutant decides it the other way', () => {
    assert.equal(intact.evaluate(payload, opts || OPTS).allow, allowedWhenIntact, 'intact guard');
    const mutant = mutatedCopy(id);
    assert.equal(mutant.evaluate(payload, opts || OPTS).allow, !allowedWhenIntact, 'mutant guard');
  });
}

test('every guard-mutation anchor in the source has a case here', () => {
  const found = new Set();
  for (const f of FILES) {
    for (const m of fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/guard-mutation:([a-z-]+)/g)) found.add(m[1]);
  }
  assert.deepEqual([...found].sort(), Object.keys(CASES).sort());
});

test('the sanctioned allow cases cannot be turned into refusals by the example mutation alone', () => {
  // A mutation that removes the .example exemption must refuse the example file
  // and nothing else: ordinary files stay allowed.
  const mutant = mutatedCopy('example-exemption');
  assert.equal(mutant.evaluate(bash('cat clean/readme.txt'), OPTS).allow, true);
  assert.equal(mutant.evaluate(bash('cat backend/.env.example'), OPTS).allow, false);
});
