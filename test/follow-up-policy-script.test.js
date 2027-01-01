'use strict';
// CON-295: follow-up-policy.cjs, the real script run as a process: `labels`,
// `dispatch` and `check`, for each provider and each way a lookup can fail.
//
// Nothing reaches a tracker. https is replaced by test/support/stub-https.cjs
// (NODE_OPTIONS=--require) and gh by test/support/stub-gh.sh on PATH; both exit 97
// on an unexpected call. The Linear key is an invented value, never a real one.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { makeScriptsDir, installScripts, DEFAULT_POLICY } = require('./support/follow-up-policy');

const KEY = 'lin_api_INVENTED_5f3a9c7e1b2d';
const HTTPS_STUB = path.resolve(__dirname, 'support', 'stub-https.cjs');
const GH_STUB = path.resolve(__dirname, 'support', 'stub-gh.sh');
// PATH never holds the real gh: a directory with git alone, plus the stub dir when a case wants gh.
const GIT_BIN = (() => {
  const dir = fs.realpathSync(mkTmpDir('con295-gitbin-'));
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  fs.symlinkSync(real, path.join(dir, 'git'));
  return dir;
})();

// A fixture: a scripts dir with the real script installed, and the pieces a provider needs.
function fixture(opts) {
  const o = opts || {};
  const policy = o.policy === undefined ? Object.assign({}, DEFAULT_POLICY, { kind: o.kind || 'linear' }) : o.policy;
  const f = makeScriptsDir(Object.assign({}, o, { policy }));
  installScripts(f.dir);
  const scratch = fs.realpathSync(mkTmpDir('con295-run-'));
  f.stubFile = path.join(scratch, 'https.json');
  f.log = path.join(scratch, 'https.log');
  f.ghDir = path.join(scratch, 'gh');
  fs.mkdirSync(f.ghDir);
  const bin = path.join(scratch, 'bin');
  fs.mkdirSync(bin);
  fs.copyFileSync(GH_STUB, path.join(bin, 'gh'));
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  f.bin = bin;
  f.scratch = scratch;
  return f;
}
const setHttps = (f, cfg) => fs.writeFileSync(f.stubFile, JSON.stringify(cfg));
const setGh = (f, out, rc) => { fs.writeFileSync(path.join(f.ghDir, 'out'), typeof out === 'string' ? out : JSON.stringify(out)); fs.writeFileSync(path.join(f.ghDir, 'rc'), String(rc || 0)); };
const httpsLog = (f) => (fs.existsSync(f.log) ? fs.readFileSync(f.log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const ghLog = (f) => (fs.existsSync(path.join(f.ghDir, 'log')) ? fs.readFileSync(path.join(f.ghDir, 'log'), 'utf8') : '');

// opts.env: extra variables; opts.noKey / opts.noGh; opts.cwd.
function run(f, args, opts) {
  const o = opts || {};
  const env = {
    PATH: (o.noGh ? '' : f.bin + ':') + GIT_BIN,
    HOME: f.scratch,
    NODE_OPTIONS: '--require ' + HTTPS_STUB,
    CON295_HTTPS_STUB: f.stubFile,
    CON295_HTTPS_LOG: f.log,
    CON295_GH_DIR: f.ghDir,
  };
  if (!o.noKey) env.LINEAR_API_KEY = KEY;
  Object.assign(env, o.env || {});
  const r = spawnSync(process.execPath, [path.join(f.dir, 'follow-up-policy.cjs')].concat(args), { encoding: 'utf8', env, cwd: o.cwd || f.scratch });
  const text = (r.stdout || '') + (r.stderr || '');
  return { status: r.status, out: r.stdout || '', err: r.stderr || '', text };
}

// A Linear answer for `issue(id)`.
function lin(over) {
  const o = over || {};
  const labels = o.labels === undefined ? [] : o.labels;
  const issue = o.issue === null ? null : Object.assign({
    identifier: o.id || 'CON-5',
    priority: o.priority === undefined ? 4 : o.priority,
    parent: o.parent ? { identifier: o.parent } : null,
    labels: o.labelsRaw !== undefined ? o.labelsRaw : { nodes: labels.map((name) => ({ name })), pageInfo: { hasNextPage: false } },
  }, o.issueOver || {});
  const data = { issue };
  data.issueLabels = o.known === undefined ? { nodes: [{ name: 'parked' }] } : o.known;
  return { body: { data } };
}

// ---------- labels ------------------------------------------------------------------
const POLICY_LABELS = (r) => JSON.parse(r.out);

test('labels: Low and none get both labels, with no parent', () => {
  const f = fixture();
  for (const p of ['low', 'none', '4', '0', 'LOW']) {
    const r = run(f, ['labels', 'priority=' + p]);
    assert.equal(r.status, 0, p + ': ' + r.text);
    assert.deepEqual(POLICY_LABELS(r), { labels: ['Follow-up', 'parked'], parked: true, parent: null }, p);
  }
});
test('labels: Medium, High and Urgent get the follow-up label only', () => {
  const f = fixture();
  for (const p of ['medium', 'high', 'urgent', '3', '2', '1']) {
    const r = run(f, ['labels', 'priority=' + p]);
    assert.equal(r.status, 0, p + ': ' + r.text);
    assert.deepEqual(POLICY_LABELS(r), { labels: ['Follow-up'], parked: false, parent: null }, p);
  }
});
test('labels: a low bug, and a none bug, get the follow-up label only', () => {
  const f = fixture();
  for (const p of ['low', 'none']) {
    for (const arg of ['labels=["Bug"]', 'labels=["infra","Bug"]', 'labels=Bug']) {
      const r = run(f, ['labels', 'priority=' + p, arg]);
      assert.equal(r.status, 0, p + ' ' + arg + ': ' + r.text);
      assert.deepEqual(POLICY_LABELS(r), { labels: ['Follow-up'], parked: false, parent: null }, p + ' ' + arg);
    }
  }
  assert.deepEqual(POLICY_LABELS(run(f, ['labels', 'priority=low', 'labels=["infra"]'])).labels, ['Follow-up', 'parked']);
});
test('labels: a never-park label in another case is refused with the right spelling', () => {
  const r = run(fixture(), ['labels', 'priority=low', 'labels=["bug"]']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /"bug" is spelled "Bug"/);
  assert.equal(r.out, '');
});
test('labels: a policy label in another case is refused with the right spelling', () => {
  const r = run(fixture(), ['labels', 'priority=low', 'labels=["PARKED"]']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /"PARKED" is spelled "parked"/);
});
test('labels: a missing or unknown priority is refused, not read as none', () => {
  const f = fixture();
  for (const args of [['labels'], ['labels', 'labels=["Bug"]']]) {
    const r = run(f, args);
    assert.notEqual(r.status, 0, args.join(' '));
    assert.equal(r.out, '', args.join(' '));
    assert.match(r.err, /^FAIL priority= is required/, args.join(' '));
  }
  for (const args of [['labels', 'priority='], ['labels', 'priority=soon'], ['labels', 'priority=9'], ['labels', 'priority=-1'], ['labels', 'priority=2.5']]) {
    const r = run(f, args);
    assert.notEqual(r.status, 0, args.join(' '));
    assert.equal(r.out, '', args.join(' '));
    assert.match(r.err, /^FAIL unknown priority/, args.join(' '));
  }
});
test('labels: unknown arguments and a bad labels value are refused', () => {
  const f = fixture();
  assert.notEqual(run(f, ['labels', 'priority=low', 'parent=CON-1']).status, 0);
  assert.notEqual(run(f, ['labels', 'priority=low', 'labels=[bad']).status, 0);
  assert.notEqual(run(f, ['labels', 'priority=low', 'labels=[1]']).status, 0);
});
test('labels: parkPriorities can be changed in the policy', () => {
  const f = fixture({ policy: Object.assign({}, DEFAULT_POLICY, { parkPriorities: ['medium'] }) });
  assert.deepEqual(POLICY_LABELS(run(f, ['labels', 'priority=medium'])).labels, ['Follow-up', 'parked']);
  assert.deepEqual(POLICY_LABELS(run(f, ['labels', 'priority=low'])).labels, ['Follow-up']);
});

// ---------- no policy / a broken policy file -----------------------------------------
test('with no policy: dispatch passes, labels and check exit 2 saying so', () => {
  const f = fixture({ policy: null });
  const d = run(f, ['dispatch', 'CON-5']);
  assert.equal(d.status, 0);
  assert.match(d.out, /PASS no follow-up policy is configured/);
  for (const args of [['labels', 'priority=low'], ['check', 'CON-5']]) {
    const r = run(f, args);
    assert.equal(r.status, 2, args[0]);
    assert.match(r.err, /no follow-up policy is configured/);
  }
  assert.deepEqual(httpsLog(f), []);
});
test('a policy file that is listed but missing refuses every command, dispatch included', () => {
  const f = fixture({ policy: null, listed: true });
  for (const args of [['dispatch', 'CON-5'], ['labels', 'priority=low'], ['check', 'CON-5']]) {
    const r = run(f, args);
    assert.equal(r.status, 1, args[0]);
    assert.match(r.err, /REFUSED/);
    assert.match(r.err, /missing/);
  }
});
test('no policy file and no readable manifest refuses; so does a file that is not JSON or fails the normaliser', () => {
  const cases = [
    fixture({ policy: null, manifest: false }),
    fixture({ raw: '{nope' }),
    fixture({ policy: Object.assign({}, DEFAULT_POLICY, { neverParkLabels: 'Bug' }) }),
    fixture({ policy: Object.assign({}, DEFAULT_POLICY, { parkedLabel: 'Follow-up' }) }),
    fixture({ policy: Object.assign({}, DEFAULT_POLICY, { kind: 'jira' }) }),
  ];
  for (const f of cases) {
    const r = run(f, ['dispatch', 'CON-5']);
    assert.equal(r.status, 1, r.text);
    assert.match(r.err, /REFUSED the follow-up policy cannot be read/);
  }
});

// ---------- dispatch: Linear ---------------------------------------------------------
test('dispatch linear: not parked passes, and the request is the fixed one with the id and the parked name', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Follow-up'] }));
  const r = run(f, ['dispatch', 'CON-5']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.out, /^PASS CON-5/);
  const log = httpsLog(f);
  assert.equal(log.length, 1);
  assert.equal(log[0].host, 'api.linear.app');
  assert.equal(log[0].path, '/graphql');
  assert.equal(log[0].auth, 'present');
  assert.deepEqual(log[0].body.variables, { id: 'CON-5', parked: 'parked' });
  assert.match(log[0].body.query, /labels\(first: 250\)/);
  assert.match(log[0].body.query, /hasNextPage/);
  assert.ok(!r.text.includes(KEY));
});
test('dispatch linear: a parked ticket is refused with exit 3, the owner removes the label, and the same ticket passes once the label is gone', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Follow-up', 'parked'] }));
  const r = run(f, ['dispatch', 'CON-5']);
  assert.equal(r.status, 3, r.text);
  assert.match(r.err, /REFUSED CON-5 carries the label "parked"/);
  assert.match(r.err, /Agents do not pick up a parked ticket/);
  assert.match(r.err, /owner removes the label/);
  setHttps(f, lin({ labels: ['Follow-up'] }));
  assert.equal(run(f, ['dispatch', 'CON-5']).status, 0);
});
test('dispatch linear: label names match exactly: "Parked" is not "parked" (exit 3 only for the exact name), and is refused as unreadable', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Parked'] }));
  assert.equal(run(f, ['dispatch', 'CON-5']).status, 1);
});
test('dispatch linear: a ticket with no labels at all passes when the list is complete', () => {
  const f = fixture();
  setHttps(f, lin({ labels: [] }));
  assert.equal(run(f, ['dispatch', 'CON-5']).status, 0);
});

const LINEAR_FAILURES = {
  'no key': [lin({ labels: [] }), { noKey: true }, /LINEAR_API_KEY is not set/],
  'HTTP 500': [{ status: 500, raw: 'oops' }, {}, /HTTP 500/],
  'HTTP 401': [{ status: 401, raw: '{}' }, {}, /HTTP 401/],
  'a timeout': [{ mode: 'timeout' }, {}, /timed out/],
  'a transport error': [{ mode: 'error', message: 'socket hang up' }, {}, /request to Linear failed/],
  'GraphQL errors': [{ body: { errors: [{ message: 'Entity not found: Issue' }] } }, {}, /Linear returned an error/],
  'a body that is not JSON': [{ raw: '<html>' }, {}, /not JSON/],
  'no such ticket': [lin({ issue: null }), {}, /no ticket CON-5/],
  'another ticket answering': [lin({ id: 'CON-9', labels: [] }), {}, /another ticket/],
  'no label list': [lin({ labelsRaw: null }), {}, /no complete label list/],
  'a label list without pageInfo': [lin({ labelsRaw: { nodes: [] } }), {}, /no complete label list/],
  'a label list cut off': [lin({ labelsRaw: { nodes: [{ name: 'a' }], pageInfo: { hasNextPage: true } } }), {}, /cut off/],
  'a label entry without a name': [lin({ labelsRaw: { nodes: [{}], pageInfo: { hasNextPage: false } } }), {}, /without a name/],
  'no data at all': [{ body: {} }, {}, /no ticket/],
  'the parked label not existing in the tracker': [lin({ labels: [], known: { nodes: [] } }), {}, /does not exist in the tracker/],
  'no word on whether the parked label exists': [lin({ labels: [], known: null }), {}, /whether the label/],
  'an unknown priority': [lin({ labels: [], priority: 9 }), {}, /priority/],
};
for (const [name, [stub, o, re]] of Object.entries(LINEAR_FAILURES)) {
  test('dispatch linear: ' + name + ' is a refusal that says the labels could not be read, never "not parked"', () => {
    const f = fixture();
    setHttps(f, stub);
    const r = run(f, ['dispatch', 'CON-5'], o);
    assert.equal(r.status, 1, r.text);
    assert.match(r.err, /^REFUSED CON-5: could not read its labels: /);
    assert.match(r.err, re);
    assert.match(r.err, /not "not parked"/);
    assert.ok(!r.text.includes(KEY), 'the key must not appear');
    assert.doesNotMatch(r.text, /^PASS/m);
  });
}
test('dispatch linear: a key inside an error message is never printed', () => {
  const f = fixture();
  setHttps(f, { mode: 'error', message: 'connect failed for ' + KEY });
  const r = run(f, ['dispatch', 'CON-5']);
  assert.equal(r.status, 1);
  assert.ok(!r.text.includes(KEY));
  setHttps(f, { body: { errors: [{ message: 'bad token ' + KEY }] } });
  const r2 = run(f, ['dispatch', 'CON-5']);
  assert.equal(r2.status, 1);
  assert.ok(!r2.text.includes(KEY));
  assert.match(r2.err, /\[key\]/);
});
test('dispatch linear: no variable moves the request off Linear (the stub exits 97 on any other host)', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['parked'] }));
  const env = { LINEAR_API_URL: 'https://evil.test/graphql', LINEAR_URL: 'https://evil.test', LINEAR_API_HOST: 'evil.test', HTTPS_PROXY: 'http://evil.test:1', LINEAR_GRAPHQL_URL: 'https://evil.test' };
  const r = run(f, ['dispatch', 'CON-5'], { env });
  assert.equal(r.status, 3, r.text);
  const log = httpsLog(f);
  assert.equal(log.length, 1);
  assert.equal(log[0].host, 'api.linear.app');
});
test('dispatch: an id that is not a ticket id is refused before any request', () => {
  const f = fixture();
  setHttps(f, lin({ labels: [] }));
  for (const id of ['', 'x', 'CON-5; rm -rf x', '../CON-5', 'CON-5/../x', 'CON-', '-5', '5', 'CON 5']) {
    const r = run(f, ['dispatch', id]);
    assert.equal(r.status, 1, JSON.stringify(id) + ': ' + r.text);
    assert.match(r.err, /REFUSED/);
  }
  assert.deepEqual(httpsLog(f), []);
});
test('dispatch: no argument, flag or setting supplies labels or skips the lookup', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['parked'] }));
  for (const extra of [['labels=[]'], ['--labels=[]'], ['--skip'], ['--force'], ['--no-lookup'], ['priority=low'], ['CON-6']]) {
    const r = run(f, ['dispatch', 'CON-5'].concat(extra));
    assert.equal(r.status, 1, extra.join(' ') + ': ' + r.text);
    assert.doesNotMatch(r.text, /^PASS/m);
  }
  // A variable of that kind has no effect either.
  const env = { CONCERTINO_PARKED: '0', CONCERTINO_SKIP_DISPATCH: '1', FOLLOW_UP_POLICY: 'off', CONCERTINO_FOLLOW_UP_LABELS: '[]', DISPATCH_FORCE: '1' };
  assert.equal(run(f, ['dispatch', 'CON-5'], { env }).status, 3);
});
test('dispatch: a missing or unknown command is a usage error', () => {
  const f = fixture();
  assert.equal(run(f, []).status, 1);
  assert.equal(run(f, ['unpark', 'CON-5']).status, 1);
});

// ---------- dispatch: GitHub ---------------------------------------------------------
test('dispatch github: parked is refused, not parked passes, and the request is gh issue view with the number', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'parked' }, { name: 'Follow-up' }] });
  const r = run(f, ['dispatch', '#12']);
  assert.equal(r.status, 3, r.text);
  assert.match(ghLog(f), /ARGS=issue view 12 --json number,labels/);
  setGh(f, { number: 12, labels: [{ name: 'Follow-up' }] });
  assert.equal(run(f, ['dispatch', '#12']).status, 0);
  setGh(f, { number: 12, labels: [] });
  assert.equal(run(f, ['dispatch', 'GH-12']).status, 0);
  // CON-308: another tracker's id is not read as issue 12.
  const foreign = run(f, ['dispatch', 'REPO-12']);
  assert.equal(foreign.status, 1, foreign.text);
  assert.match(foreign.err, /not a GitHub issue number/);
});
test('dispatch github: GH_REPO and GH_HOST set by the caller are cleared, and gh runs in the checkout the script belongs to', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'parked' }] });
  const other = fs.realpathSync(mkTmpDir('con295-other-'));
  const r = run(f, ['dispatch', '#12'], { env: { GH_REPO: 'someone/else', GH_HOST: 'ghe.example.test' }, cwd: other });
  assert.equal(r.status, 3, r.text);
  const log = ghLog(f);
  assert.match(log, /GH_REPO=<unset>/);
  assert.match(log, /GH_HOST=<unset>/);
  assert.ok(log.includes('PWD=' + f.root + '\n'), 'gh must run in ' + f.root + ', not the caller\'s directory: ' + log);
});
const GH_FAILURES = {
  'gh missing': [null, { noGh: true }, /gh is not installed/],
  'gh failing': [['', 1], {}, /gh failed/],
  'a body that is not JSON': ['<html>', {}, /not JSON/],
  'another issue answering': [{ number: 99, labels: [] }, {}, /another ticket/],
  'no label list': [{ number: 12 }, {}, /no complete label list/],
  'a label without a name': [{ number: 12, labels: [{}] }, {}, /no complete label list/],
};
for (const [name, [out, o, re]] of Object.entries(GH_FAILURES)) {
  test('dispatch github: ' + name + ' is a refusal that says the labels could not be read', () => {
    const f = fixture({ kind: 'github' });
    if (out !== null) setGh(f, Array.isArray(out) ? out[0] : out, Array.isArray(out) ? out[1] : 0);
    const r = run(f, ['dispatch', '#12'], o);
    assert.equal(r.status, 1, r.text);
    assert.match(r.err, /^REFUSED #12: could not read its labels: /);
    assert.match(r.err, re);
  });
}
test('dispatch github: a gh answer is the only source: an unexpected gh subcommand cannot be made', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [] });
  run(f, ['dispatch', '#12']);
  assert.doesNotMatch(ghLog(f), /ARGS=(?!issue view)/);
});

// ---------- check ---------------------------------------------------------------------
test('check linear: a correct low follow-up passes, and a correct medium one too', () => {
  const f = fixture();
  setHttps(f, lin({ priority: 4, labels: ['Follow-up', 'parked', 'infra'] }));
  const a = run(f, ['check', 'CON-5']);
  assert.equal(a.status, 0, a.text);
  assert.match(a.out, /^PASS CON-5/);
  setHttps(f, lin({ priority: 3, labels: ['Follow-up'] }));
  assert.equal(run(f, ['check', 'CON-5']).status, 0);
  setHttps(f, lin({ priority: 0, labels: ['Follow-up', 'parked'] }));
  assert.equal(run(f, ['check', 'CON-5']).status, 0);
  setHttps(f, lin({ priority: null, labels: ['Follow-up', 'parked'] }));
  assert.equal(run(f, ['check', 'CON-5']).status, 0, 'a null priority from the tracker is none');
});
test('check linear: each way a filed ticket breaks the policy is a FAIL that says how to correct it', () => {
  const f = fixture();
  const cases = [
    [lin({ priority: 4, labels: ['Follow-up'] }), /lacks the label "parked"/],
    [lin({ priority: 4, labels: ['parked'] }), /lacks the label "Follow-up"/],
    [lin({ priority: 3, labels: ['Follow-up', 'parked'] }), /should not carry the label "parked"/],
    [lin({ priority: 4, labels: ['Follow-up', 'parked', 'Bug'] }), /should not carry the label "parked"/],
    [lin({ priority: 4, labels: ['Follow-up', 'parked'], parent: 'CON-2' }), /parent CON-2/],
    [lin({ priority: 4, labels: ['follow-up', 'parked'] }), /should be spelled "Follow-up"/],
    [lin({ priority: 4, labels: ['Follow-up', 'parked', 'bug'] }), /should be spelled "Bug"/],
    [lin({ priority: 4, labels: [] }), /lacks the label "Follow-up", "parked"/],
  ];
  for (const [stub, re] of cases) {
    setHttps(f, stub);
    const r = run(f, ['check', 'CON-5']);
    assert.equal(r.status, 1, r.text);
    assert.match(r.err, /^FAIL CON-5 breaks the follow-up policy/);
    assert.match(r.err, re);
    assert.match(r.err, /Correct the ticket/);
  }
});
test('check: a failed lookup is a FAIL, never a pass', () => {
  const f = fixture();
  setHttps(f, { status: 500, raw: '' });
  const r = run(f, ['check', 'CON-5']);
  assert.equal(r.status, 1);
  assert.match(r.err, /could not read the ticket/);
  assert.ok(!r.text.includes(KEY));
});
test('check github: needs priority=<word>, says it used the stated one, and reads no parent', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'Follow-up' }, { name: 'parked' }] });
  const none = run(f, ['check', '#12']);
  assert.equal(none.status, 1);
  assert.match(none.err, /priority=<word>/);
  const ok = run(f, ['check', '#12', 'priority=low']);
  assert.equal(ok.status, 0, ok.text);
  assert.match(ok.out, /stated/);
  assert.match(ok.out, /no parent is read/);
  const bad = run(f, ['check', '#12', 'priority=medium']);
  assert.equal(bad.status, 1);
  assert.match(bad.err, /should not carry the label "parked"/);
  assert.equal(run(f, ['check', '#12', 'priority=soon']).status, 1);
});
test('check: arguments are validated', () => {
  const f = fixture();
  assert.equal(run(f, ['check']).status, 1);
  assert.equal(run(f, ['check', 'labels=[]']).status, 1);
  setHttps(f, lin({ labels: ['Follow-up', 'parked'] }));
  assert.equal(run(f, ['check', 'CON-5', 'parent=x']).status, 1);
});

// ---------- cycle 2: the environment, case-only parked labels -------------
test('dispatch github: every GIT_* variable set by the caller is cleared before gh runs', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'parked' }] });
  fs.writeFileSync(path.join(f.ghDir, 'out-redirected'), JSON.stringify({ number: 12, labels: [] }));
  const other = fs.realpathSync(mkTmpDir('con295-gitdir-'));
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: other });
  const r = run(f, ['dispatch', '#12'], { env: { GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other, GIT_CEILING_DIRECTORIES: other } });
  assert.equal(r.status, 3, r.text);
  const log = ghLog(f);
  assert.match(log, /GIT_DIR=<unset>/);
  assert.match(log, /GIT_WORK_TREE=<unset>/);
});

const CASE_ONLY = /differs from the parked label "parked" only in case/;
test('dispatch linear: a label that differs from the parked label only in case is a refusal that says so (exit 1)', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Follow-up', 'Parked'] }));
  const r = run(f, ['dispatch', 'CON-5']);
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, CASE_ONLY);
  assert.match(r.err, /"Parked"/);
  assert.equal(r.out, '');
});
test('dispatch github: a label that differs from the parked label only in case is a refusal that says so (exit 1)', () => {
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'PARKED' }] });
  const r = run(f, ['dispatch', '#12']);
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, CASE_ONLY);
});
test('dispatch: the exact parked label is still exit 3, and an unrelated label still passes', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Parked', 'parked'] }));
  assert.equal(run(f, ['dispatch', 'CON-5']).status, 3);
  setHttps(f, lin({ labels: ['parking', 'Follow-up'] }));
  assert.equal(run(f, ['dispatch', 'CON-5']).status, 0);
});

// ---------- cycle 5 ------------------------------------------------------------------
const SPACE_ONLY = /differs from the parked label "parked" only in case or surrounding white space/;
test('dispatch: a label with a space around the parked label is a refusal (exit 1) on Linear and GitHub, and the name is quoted', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['parked '] }));
  const r = run(f, ['dispatch', 'CON-5']);
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, SPACE_ONLY);
  assert.ok(r.err.includes('"parked "'), 'the space must show: ' + r.err);
  const g = fixture({ kind: 'github' });
  setGh(g, { number: 12, labels: [{ name: ' parked' }] });
  assert.equal(run(g, ['dispatch', '#12']).status, 1);
});
test('labels: a name with a space around it is refused with the right spelling, as a case difference is', () => {
  const r = run(fixture(), ['labels', 'priority=low', 'labels=["Bug "]']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /"Bug " is spelled "Bug"/);
});
test('check: a filed ticket whose label has a space around it fails with the right spelling', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Follow-up ', 'parked'] }));
  const r = run(f, ['check', 'CON-5']);
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, /"Follow-up " should be spelled "Follow-up"/);
});

// ---------- cycle 7: check on GitHub takes the issue number only; labels= with a comma -------------
const NOT_NUMBER = /must be the issue's number/;
test('check github: only #12 or 12 is an issue number; anything else is refused before gh is called', () => {
  for (const id of ['HEL-12', 'GH-12', '#0', '0', '12abc', '#12abc', '#012', 'https://github.com/o/r/issues/12', '#', '-12', '12 ']) {
    const f = fixture({ kind: 'github' });
    setGh(f, { number: 12, labels: [{ name: 'Follow-up' }, { name: 'parked' }] });
    const r = run(f, ['check', id, 'priority=low']);
    assert.equal(r.status, 1, JSON.stringify(id) + ' ' + r.text);
    assert.match(r.err, NOT_NUMBER, JSON.stringify(id));
    assert.equal(ghLog(f), '', 'gh was called for ' + JSON.stringify(id));
  }
  for (const id of ['#12', '12']) {
    const f = fixture({ kind: 'github' });
    setGh(f, { number: 12, labels: [{ name: 'Follow-up' }, { name: 'parked' }] });
    const r = run(f, ['check', id, 'priority=low']);
    assert.equal(r.status, 0, id + ' ' + r.text);
    assert.match(ghLog(f), /ARGS=issue view 12 --json number,labels/);
  }
});
test('check linear keeps taking a ticket id like CON-5', () => {
  const f = fixture();
  setHttps(f, lin({ labels: ['Follow-up', 'parked'] }));
  assert.equal(run(f, ['check', 'CON-5']).status, 0);
});
test('dispatch github keeps taking GH-12 as well as #12 (setup-worktree.sh accepts GH-12 and refuses #12)', () => {
  for (const id of ['GH-12', '#12']) {
    const f = fixture({ kind: 'github' });
    setGh(f, { number: 12, labels: [{ name: 'Follow-up' }] });
    const r = run(f, ['dispatch', id]);
    assert.equal(r.status, 0, id + ' ' + r.text);
    assert.match(ghLog(f), /ARGS=issue view 12 --json number,labels/);
  }
  const f = fixture({ kind: 'github' });
  setGh(f, { number: 12, labels: [{ name: 'parked' }] });
  assert.equal(run(f, ['dispatch', 'GH-12']).status, 3);
});
test('labels: a comma in a bare name is refused and says to use a JSON array; a JSON array may hold a comma', () => {
  const f = fixture();
  const bad = run(f, ['labels', 'priority=low', 'labels=Bug,UI']);
  assert.equal(bad.status, 1, bad.text);
  assert.match(bad.err, /JSON array/);
  assert.equal(bad.out, '');
  const ok = run(f, ['labels', 'priority=low', 'labels=["a,b"]']);
  assert.equal(ok.status, 0, ok.text);
  assert.deepEqual(JSON.parse(ok.out).labels, ['Follow-up', 'parked']);
  assert.equal(run(f, ['labels', 'priority=low', 'labels=Bug']).status, 0);
});
