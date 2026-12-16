'use strict';
// CON-207: the module that decides whether a PR's checks are green.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const rollup = require('../core/scripts/lib/ci-rollup.cjs');

const HEAD = 'a'.repeat(40);
const DEFAULT = rollup.defaultCi();

function judge(checks, over) {
  const resp = Object.assign({ statusCheckRollup: checks, headRefOid: HEAD }, over && over.resp);
  return rollup.judge(resp, over && over.head !== undefined ? over.head : HEAD, (over && over.ci) || DEFAULT);
}
const ok = (name) => ({ name, conclusion: 'SUCCESS' });
const concl = (name, conclusion) => ({ name, conclusion });
const running = (name, status) => ({ name, status, conclusion: '' });

// --- validateCiConfig ---------------------------------------------------------

test('validateCiConfig: absent block is the default', () => {
  const r = rollup.validateCiConfig(undefined);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.value, { requiredChecks: [], hasChecks: true });
});

test('validateCiConfig: accepts a valid block', () => {
  const r = rollup.validateCiConfig({ requiredChecks: ['test (16)', 'test (22)'], hasChecks: true });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.value.requiredChecks, ['test (16)', 'test (22)']);
});

test('validateCiConfig: rejects every malformed shape', () => {
  const bad = [
    null, 'x', [], 5,
    { extra: 1 },
    { requiredChecks: 'test' },
    { requiredChecks: [''] },
    { requiredChecks: [3] },
    { requiredChecks: [' lead'] },
    { requiredChecks: ['trail '] },
    { hasChecks: 'no' },
    { hasChecks: false, requiredChecks: ['test (16)'] },
  ];
  bad.forEach((b) => {
    assert.ok(rollup.validateCiConfig(b).errors.length > 0, 'should reject ' + JSON.stringify(b));
  });
});

test('validateCiConfig: hasChecks false with an empty list is valid', () => {
  assert.deepEqual(rollup.validateCiConfig({ hasChecks: false }).errors, []);
});

// --- loadCiConfig -------------------------------------------------------------

function tmpRoot(content) {
  const d = mkTmpDir('ci-rollup-');
  if (content !== undefined) fs.writeFileSync(path.join(d, 'concertino.config.json'), content);
  return d;
}

test('loadCiConfig: missing file and missing block are the default', () => {
  const a = tmpRoot();
  const b = tmpRoot('{"project":{}}');
  assert.deepEqual(rollup.loadCiConfig(a).ci, DEFAULT);
  assert.deepEqual(rollup.loadCiConfig(b).ci, DEFAULT);
});

test('loadCiConfig: unresolvable root, malformed JSON, non-object and invalid block are errors', () => {
  assert.match(rollup.loadCiConfig('').error, /main checkout/);
  const cases = ['{ nope', '[]', '{"ci":{"hasChecks":"no"}}', '{"ci":{"hasChecks":false,"requiredChecks":["a"]}}'];
  cases.forEach((c) => {
    const d = tmpRoot(c);
    const r = rollup.loadCiConfig(d);
    assert.ok(r.error, 'should error for ' + c);
    assert.match(r.error, /concertino\.config\.json/);
  });
});

test('loadCiConfig: an unreadable path (a directory) is an error, not the default', () => {
  const d = tmpRoot();
  fs.mkdirSync(path.join(d, 'concertino.config.json'));
  assert.ok(rollup.loadCiConfig(d).error);
});

// --- judge: structure -----------------------------------------------------------

test('judge: a response that is not an object or has no list is a gh-query FAIL', () => {
  [null, 'x', [], {}, { statusCheckRollup: 'x' }, { statusCheckRollup: {} }].forEach((r) => {
    const v = rollup.judge(r, HEAD, DEFAULT);
    assert.equal(v.verdict, 'FAIL');
    assert.match(v.message, /^could not query PR status via gh/);
  });
});

test('judge: an empty or null list is UNSETTLED with the no-checks message', () => {
  [[], null].forEach((list) => {
    const v = rollup.judge({ statusCheckRollup: list, headRefOid: HEAD }, HEAD, DEFAULT);
    assert.equal(v.verdict, 'UNSETTLED');
    const m = v.failMessage(180);
    assert.match(m, /no CI checks are registered/);
    assert.match(m, /not a check failure/);
    assert.match(m, /after 180s/);
    assert.match(m, /"hasChecks": false/);
  });
});

test('judge: a missing, empty or different head is UNSETTLED, and two empty values never match', () => {
  assert.equal(judge([ok('a')], { head: 'b'.repeat(40) }).verdict, 'UNSETTLED');
  assert.equal(judge([ok('a')], { head: '' }).verdict, 'UNSETTLED');
  assert.equal(rollup.judge({ statusCheckRollup: [ok('a')] }, HEAD, DEFAULT).verdict, 'UNSETTLED');
  assert.equal(rollup.judge({ statusCheckRollup: [ok('a')], headRefOid: '' }, '', DEFAULT).verdict, 'UNSETTLED');
  const v = judge([ok('a')], { head: 'b'.repeat(40) });
  assert.match(v.failMessage(1), /does not match the pull request's head/);
});

test('judge: another commit is not judged even when its list is red', () => {
  assert.equal(judge([concl('a', 'FAILURE')], { head: 'b'.repeat(40) }).verdict, 'UNSETTLED');
});

// --- judge: states ----------------------------------------------------------------

test('judge: all successful passes with the reported-checks note', () => {
  const v = judge([ok('test (16)'), ok('test (22)')]);
  assert.equal(v.verdict, 'PASS');
  assert.match(v.notes.join('\n'), /only the checks reported/);
});

test('judge: SKIPPED and NEUTRAL beside a SUCCESS pass', () => {
  assert.equal(judge([ok('a'), concl('b', 'SKIPPED'), concl('c', 'NEUTRAL')]).verdict, 'PASS');
});

test('judge: only SKIPPED/NEUTRAL is UNSETTLED and names them', () => {
  const v = judge([concl('b', 'SKIPPED'), concl('c', 'NEUTRAL')]);
  assert.equal(v.verdict, 'UNSETTLED');
  assert.match(v.failMessage(5), /b \(SKIPPED\), c \(NEUTRAL\)/);
});

test('judge: a failed check names its conclusion; unknown conclusions fail closed', () => {
  const v = judge([ok('a'), concl('b', 'FAILURE'), concl('c', 'STARTUP_FAILURE'), concl('d', 'TIMED_OUT')]);
  assert.equal(v.verdict, 'FAIL');
  assert.equal(v.message, 'CI failed: b (FAILURE), c (STARTUP_FAILURE), d (TIMED_OUT)');
});

test('judge: failed plus cancelled lists them separately', () => {
  const v = judge([concl('t16', 'FAILURE'), concl('t22', 'CANCELLED')]);
  assert.equal(v.verdict, 'FAIL');
  assert.equal(v.message, 'CI failed: t16 (FAILURE); cancelled, no result: t22');
});

test('judge: cancelled alone is incomplete, not a test failure', () => {
  const v = judge([ok('a'), concl('t22', 'CANCELLED')]);
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.message, /cancelled before a result: t22/);
  assert.match(v.message, /not a test failure/);
  assert.doesNotMatch(v.message, /CI failed/);
});

test('judge: a running check is PENDING with its state; a failure beats it', () => {
  const v = judge([ok('a'), running('t16', 'IN_PROGRESS'), { context: 'ci/x', state: 'PENDING' }, { name: 'q' }]);
  assert.equal(v.verdict, 'PENDING');
  assert.equal(v.message, 't16 (IN_PROGRESS), ci/x (PENDING), q (no state reported)');
  assert.equal(judge([running('t16', 'QUEUED'), concl('b', 'FAILURE')]).verdict, 'FAIL');
});

test('judge: running beats cancelled-only', () => {
  assert.equal(judge([running('t16', 'IN_PROGRESS'), concl('t22', 'CANCELLED')]).verdict, 'PENDING');
});

test('judge: a commit status is judged by its state', () => {
  assert.equal(judge([{ context: 'ci/x', state: 'SUCCESS' }]).verdict, 'PASS');
  assert.equal(judge([{ context: 'ci/x', state: 'FAILURE' }]).verdict, 'FAIL');
  assert.equal(judge([{ context: 'ci/x', state: 'ERROR' }]).verdict, 'FAIL');
});

test('judge: a check run whose status is not COMPLETED is running, whatever its conclusion says', () => {
  const v = judge([{ name: 't16', status: 'IN_PROGRESS', conclusion: 'SUCCESS' }]);
  assert.equal(v.verdict, 'PENDING');
  assert.equal(v.message, 't16 (IN_PROGRESS)');
  assert.equal(judge([{ name: 't16', status: 'QUEUED', conclusion: 'FAILURE' }]).verdict, 'PENDING');
  assert.equal(judge([{ name: 't16', status: 'queued', conclusion: 'SUCCESS' }]).verdict, 'PENDING');
});

test('judge: a COMPLETED check run is judged by its conclusion', () => {
  assert.equal(judge([{ name: 't16', status: 'COMPLETED', conclusion: 'SUCCESS' }]).verdict, 'PASS');
  assert.equal(judge([{ name: 't16', status: 'COMPLETED', conclusion: 'FAILURE' }]).verdict, 'FAIL');
  assert.equal(judge([{ name: 't16', status: 'COMPLETED', conclusion: 'CANCELLED' }]).verdict, 'FAIL');
  assert.equal(judge([{ name: 't16', status: 'COMPLETED', conclusion: '' }]).verdict, 'PENDING');
});

test('judge: an entry that is not an object fails', () => {
  assert.equal(judge([ok('a'), null]).verdict, 'FAIL');
});

// --- judge: required checks ---------------------------------------------------------

const REQ = { requiredChecks: ['test (16)', 'test (22)'], hasChecks: true };

test('judge: all required present and successful passes with no reported-checks note', () => {
  const v = judge([ok('test (16)'), ok('test (22)'), concl('labeler', 'SKIPPED')], { ci: REQ });
  assert.equal(v.verdict, 'PASS');
  assert.deepEqual(v.notes, []);
});

test('judge: an absent required check is UNSETTLED and named', () => {
  const v = judge([ok('test (16)')], { ci: REQ });
  assert.equal(v.verdict, 'UNSETTLED');
  assert.match(v.failMessage(180), /required CI check not reported: test \(22\)/);
  assert.match(v.failMessage(180), /ci\.requiredChecks/);
});

test('judge: a required check that is skipped fails and names its conclusion', () => {
  const v = judge([ok('test (16)'), concl('test (22)', 'SKIPPED')], { ci: REQ });
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.message, /test \(22\) \(SKIPPED\)/);
});

test('judge: a required name reported twice needs every entry successful', () => {
  const v = judge([ok('test (16)'), concl('test (16)', 'NEUTRAL'), ok('test (22)')], { ci: REQ });
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.message, /test \(16\) \(NEUTRAL\)/);
});

test('judge: a skipped required check beats an absent one', () => {
  const v = judge([concl('test (16)', 'SKIPPED')], { ci: REQ });
  assert.equal(v.verdict, 'FAIL');
});

// --- judge: hasChecks false -----------------------------------------------------------

const NOCI = { requiredChecks: [], hasChecks: false };

test('judge: hasChecks false passes an empty list and a skipped-only list with a note', () => {
  [[], [concl('bot', 'SKIPPED')], [concl('bot', 'NEUTRAL')]].forEach((list) => {
    const v = judge(list, { ci: NOCI });
    assert.equal(v.verdict, 'PASS');
    assert.match(v.notes.join('\n'), /no CI was checked/);
  });
});

test('judge: hasChecks false never hides a failed, cancelled or running check', () => {
  assert.equal(judge([concl('a', 'FAILURE')], { ci: NOCI }).verdict, 'FAIL');
  assert.equal(judge([concl('a', 'CANCELLED')], { ci: NOCI }).verdict, 'FAIL');
  assert.equal(judge([running('a', 'IN_PROGRESS')], { ci: NOCI }).verdict, 'PENDING');
});

test('judge: hasChecks false still refuses a list for another commit', () => {
  assert.equal(judge([], { ci: NOCI, head: 'b'.repeat(40) }).verdict, 'UNSETTLED');
});

// --- CLI ---------------------------------------------------------------------------------

function cli(input, args) {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'core', 'scripts', 'lib', 'ci-rollup.cjs'), 'judge'].concat(args), { input, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('cli: not JSON on stdin is a gh-query FAIL', () => {
  const root = tmpRoot();
  const out = cli('garbage', ['--head', HEAD, '--root', root, '--secs', '0']);
  assert.equal(out.verdict, 'FAIL');
  assert.match(out.message, /^could not query PR status via gh/);
});

test('cli: an unresolvable root and a bad config are FAILs', () => {
  const body = JSON.stringify({ statusCheckRollup: [ok('a')], headRefOid: HEAD });
  assert.equal(cli(body, ['--head', HEAD, '--root', '', '--secs', '0']).verdict, 'FAIL');
  const root = tmpRoot('{ nope');
  const out = cli(body, ['--head', HEAD, '--root', root, '--secs', '0']);
  assert.equal(out.verdict, 'FAIL');
  assert.match(out.message, /concertino\.config\.json/);
});

test('cli: UNSETTLED carries the fail message with the elapsed seconds; PASS carries notes', () => {
  const root = tmpRoot();
  const empty = JSON.stringify({ statusCheckRollup: [], headRefOid: HEAD });
  const out = cli(empty, ['--head', HEAD, '--root', root, '--secs', '42']);
  assert.equal(out.verdict, 'UNSETTLED');
  assert.match(out.failMessage, /after 42s/);
  const green = JSON.stringify({ statusCheckRollup: [ok('a')], headRefOid: HEAD });
  const pass = cli(green, ['--head', HEAD, '--root', root, '--secs', '0']);
  assert.equal(pass.verdict, 'PASS');
  assert.ok(pass.notes.length > 0);
});
