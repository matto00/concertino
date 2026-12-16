'use strict';
// CON-295: `ticketProvider.followUpPolicy` in `concertino validate` and `sync`.
// Real subprocesses, like test/validate.test.js. Errors stop sync too, because
// sync runs validate first.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');
const GOOD = { parkedLabel: 'parked', neverParkLabels: ['Bug'] };

function config(tp) {
  return {
    harnesses: ['claude-code'],
    project: { name: 'fixture-project', baseBranch: 'main' },
    ticketProvider: Object.assign({ kind: 'linear', idExample: 'ABC-123', followUpLabel: 'Follow-up' }, tp),
    specProvider: { kind: 'none' },
    worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
    gates: [{ name: 'test', when: 'always', command: 'true' }],
  };
}

function run(cmd, cfg) {
  const dir = mkTmpDir('con295-cfg-');
  const cfgPath = path.join(dir, 'concertino.config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));
  const r = spawnSync('node', [BIN, cmd, '--config=' + cfgPath, '--out=' + dir], { encoding: 'utf8', env: Object.assign({}, process.env, { NO_COLOR: '1' }) });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), dir };
}
const validate = (cfg) => run('validate', cfg);

test('a good policy is accepted and reported', () => {
  const r = validate(config({ followUpPolicy: GOOD }));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /followUpPolicy/);
});

test('no policy: validate says nothing about it and passes', () => {
  const r = validate(config({}));
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /followUpPolicy/);
});

const BROKEN = {
  'a policy that is not an object': ['followUpPolicy', 'parked'],
  'a policy that is null': ['followUpPolicy', null],
  'a policy that is an array': ['followUpPolicy', []],
  'no parkedLabel': ['followUpPolicy.parkedLabel', { neverParkLabels: ['Bug'] }],
  'an empty parkedLabel': ['followUpPolicy.parkedLabel', { parkedLabel: '  ', neverParkLabels: [] }],
  'a parkedLabel that is not a string': ['followUpPolicy.parkedLabel', { parkedLabel: 3, neverParkLabels: [] }],
  'no neverParkLabels': ['followUpPolicy.neverParkLabels', { parkedLabel: 'parked' }],
  'neverParkLabels that is not an array': ['followUpPolicy.neverParkLabels', { parkedLabel: 'parked', neverParkLabels: 'Bug' }],
  'a neverParkLabels entry that is not a string': ['followUpPolicy.neverParkLabels', { parkedLabel: 'parked', neverParkLabels: [1] }],
  'an empty parkPriorities': ['followUpPolicy.parkPriorities', Object.assign({}, GOOD, { parkPriorities: [] })],
  'an unknown priority word': ['followUpPolicy.parkPriorities', Object.assign({}, GOOD, { parkPriorities: ['none', 'minor'] })],
  'a priority given as a number': ['followUpPolicy.parkPriorities', Object.assign({}, GOOD, { parkPriorities: [4] })],
  'an unknown key': ['followUpPolicy.parkLabel', Object.assign({}, GOOD, { parkLabel: 'x' })],
  'the parked label equal to the follow-up label': ['followUpPolicy.parkedLabel', { parkedLabel: ' Follow-up ', neverParkLabels: [] }],
  'the parked label in neverParkLabels': ['followUpPolicy.neverParkLabels', { parkedLabel: 'parked', neverParkLabels: ['parked'] }],
  'the follow-up label in neverParkLabels': ['followUpPolicy.neverParkLabels', { parkedLabel: 'parked', neverParkLabels: ['Follow-up'] }],
};
for (const [name, [key, policy]] of Object.entries(BROKEN)) {
  test('validate and sync refuse ' + name + ' and name ' + key, () => {
    const r = validate(config({ followUpPolicy: policy }));
    assert.notEqual(r.status, 0, 'validate must fail: ' + r.out);
    assert.ok(r.out.includes(key), 'names ' + key + ': ' + r.out);
    const s = run('sync', config({ followUpPolicy: policy }));
    assert.notEqual(s.status, 0, 'sync must fail: ' + s.out);
    assert.equal(fs.existsSync(path.join(s.dir, 'scripts', 'concertino', 'follow-up-policy.json')), false);
  });
}

test('a policy without followUpLabel is refused', () => {
  const cfg = config({ followUpPolicy: GOOD });
  delete cfg.ticketProvider.followUpLabel;
  const r = validate(cfg);
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /followUpLabel/);
});

test('label names are compared exactly: Parked is not parked', () => {
  const r = validate(config({ followUpPolicy: { parkedLabel: 'follow-up', neverParkLabels: ['bug'] } }));
  assert.equal(r.status, 0, r.out);
});

test('parkPriorities can name any of the five words', () => {
  const r = validate(config({ followUpPolicy: Object.assign({}, GOOD, { parkPriorities: ['none', 'low', 'medium', 'high', 'urgent'] }) }));
  assert.equal(r.status, 0, r.out);
});

// ---------- the local provider: not supported yet ------------------------------------
const NOT_YET = 'ticketProvider.followUpPolicy is not supported yet with ticketProvider.kind "local" (tickets in local files). Remove followUpPolicy, or use linear or github.';
for (const kind of ['local', 'manual']) {
  test('validate and sync refuse a policy with the ' + kind + ' provider, say why and what to do, and write nothing', () => {
    for (const cmd of ['validate', 'sync']) {
      const r = run(cmd, config({ kind, followUpPolicy: GOOD }));
      assert.notEqual(r.status, 0, cmd + ': ' + r.out);
      assert.ok(r.out.includes(NOT_YET), cmd + ' gives the reason: ' + r.out);
      assert.equal(fs.existsSync(path.join(r.dir, 'scripts')), false, cmd + ' wrote nothing');
      assert.equal(fs.existsSync(path.join(r.dir, '.claude')), false, cmd + ' wrote no harness file');
    }
  });
  test('the ' + kind + ' provider without a policy is as before: validate and sync pass', () => {
    for (const cmd of ['validate', 'sync']) {
      const r = run(cmd, config({ kind, followUpPolicy: undefined }));
      assert.equal(r.status, 0, cmd + ': ' + r.out);
      assert.doesNotMatch(r.out, /followUpPolicy/);
    }
  });
}
test('an unknown provider kind with a policy keeps its own error and gets no second one', () => {
  const r = validate(config({ kind: 'jira', followUpPolicy: GOOD }));
  assert.notEqual(r.status, 0);
  assert.match(r.out, /ticketProvider\.kind must be/);
  assert.doesNotMatch(r.out, /not supported yet/);
});
