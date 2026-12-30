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

// --- CON-323: PR stacks --------------------------------------------------------

const STACK_CI = { requiredChecks: ['ci-complete', 'ci-full'], hasChecks: true };
const runOf = (id, over) => Object.assign({ id, workflow_id: 1, event: 'pull_request', status: 'completed', conclusion: 'success', head_sha: HEAD, run_attempt: 1 }, over);
const entry = (id, name, conclusion) => ({ __typename: 'CheckRun', workflowName: 'CI', name, status: 'COMPLETED', conclusion, detailsUrl: 'https://github.com/o/r/actions/runs/' + id + '/job/9' });
const stackJudge = (checks, runs, ci) => rollup.judge({ statusCheckRollup: checks, headRefOid: HEAD }, HEAD, ci || STACK_CI,
  { runs: { total_count: runs.length, workflow_runs: runs } });
const full = (id) => [entry(id, 'ci-complete', 'SUCCESS'), entry(id, 'ci-full', 'SUCCESS')];

test('stack: a superseded cancelled run does not count, even with a failed summary check', () => {
  const r = stackJudge([entry(1, 'ci-complete', 'FAILURE'), ...full(2)], [runOf(1, { conclusion: 'cancelled' }), runOf(2)]);
  assert.equal(r.verdict, 'PASS');
});

test('stack: without the rule the same answer fails, as the single-ticket path does', () => {
  const r = rollup.judge({ statusCheckRollup: [entry(1, 'ci-complete', 'FAILURE'), ...full(2)], headRefOid: HEAD }, HEAD, STACK_CI);
  assert.equal(r.verdict, 'FAIL');
});

test('stack: runs of another workflow or event do not supersede each other', () => {
  for (const other of [{ workflow_id: 2 }, { event: 'push' }]) {
    const r = stackJudge([entry(1, 'lint', 'FAILURE'), ...full(2)], [runOf(1, { conclusion: 'failure' }), runOf(2, other)]);
    assert.equal(r.verdict, 'FAIL', JSON.stringify(other));
  }
});

test('stack: an older full success does not cover a newer light run', () => {
  assert.equal(stackJudge([...full(1), entry(2, 'ci-complete', 'SUCCESS')], [runOf(1), runOf(2)]).verdict, 'UNSETTLED');
});

test('stack: an entry of no workflow run counts', () => {
  const r = stackJudge([...full(1), { context: 'external', state: 'FAILURE' }], [runOf(1)]);
  assert.equal(r.verdict, 'FAIL');
});

test('stack: a required check that is only skipped is not reported yet', () => {
  const skipped = [entry(1, 'ci-complete', 'SKIPPED'), entry(1, 'ci-full', 'SKIPPED')];
  assert.equal(stackJudge(skipped, [runOf(1, { conclusion: 'skipped' })]).verdict, 'UNSETTLED');
  assert.equal(rollup.judge({ statusCheckRollup: skipped, headRefOid: HEAD }, HEAD, STACK_CI).verdict, 'FAIL');
});

test('stack: unreadable or incomplete workflow runs refuse', () => {
  const bad = [null, {}, { workflow_runs: [] }, { total_count: 5, workflow_runs: [runOf(1)] },
    { total_count: 1, workflow_runs: [runOf(1, { workflow_id: undefined })] },
    { total_count: 1, workflow_runs: [runOf(1, { head_sha: 'b'.repeat(40) })] }];
  bad.forEach((runs) => {
    const r = rollup.judge({ statusCheckRollup: full(1), headRefOid: HEAD }, HEAD, STACK_CI, { runs });
    assert.equal(r.verdict, 'FAIL', JSON.stringify(runs));
  });
});

test('validateStackLowerChecks: unset is fine; set, one required check must be left out', () => {
  assert.deepEqual(rollup.validateStackLowerChecks(undefined, []), []);
  assert.deepEqual(rollup.validateStackLowerChecks(['ci-complete'], ['ci-complete', 'ci-full']), []);
  for (const [lower, required] of [[['ci-complete'], ['ci-complete']], [['a'], []], ['a', ['b']], [[''], ['b']]]) {
    assert.equal(rollup.validateStackLowerChecks(lower, required).length, 1, JSON.stringify([lower, required]));
  }
});

test('stack: probe PR 12 (two workflows, each cancelled and then succeeded)', () => {
  const run = (id, wf, conclusion) => runOf(id, { workflow_id: wf, conclusion });
  const runs = [run(52171100441, 470771605, 'cancelled'), run(52171100430, 470771604, 'cancelled'),
    run(52171100861, 470771604, 'success'), run(52171100924, 470771605, 'success')];
  const checks = [entry(52171100441, 'probe', 'CANCELLED'), entry(52171100430, 'probe-stacked', 'CANCELLED'),
    entry(52171100924, 'probe', 'SUCCESS'), entry(52171100861, 'probe-stacked', 'SUCCESS')];
  const ci = { requiredChecks: ['probe', 'probe-stacked'], hasChecks: true };
  assert.equal(stackJudge(checks, runs, ci).verdict, 'PASS');
  assert.equal(rollup.judge({ statusCheckRollup: checks, headRefOid: HEAD }, HEAD, ci).verdict, 'FAIL');
});

// One workflow, an older and a newer run, each in one of six states. The
// expected verdicts were written from the rule (CON-323, tightened by CON-358):
// a newer run that ran the same check again replaces the older result; an older
// run still in progress, or ended badly with no check, still counts.
const STATES = {
  success: { run: { conclusion: 'success' }, check: 'SUCCESS' },
  failure: { run: { conclusion: 'failure' }, check: 'FAILURE' },
  cancelled: { run: { conclusion: 'cancelled' }, check: 'CANCELLED' },
  running: { run: { status: 'in_progress', conclusion: null }, check: null, status: 'IN_PROGRESS' },
  skipped: { run: { conclusion: 'skipped' }, check: 'SKIPPED' },
  // ended badly without reporting a check
  none: { run: { conclusion: 'startup_failure' } },
};
const ORDER = ['success', 'failure', 'cancelled', 'running', 'skipped', 'none'];
// rows: the older run; columns: the newer run, in ORDER
//             success  failure  cancelled running    skipped      none
const TABLE = {
  success:   ['PASS', 'FAIL', 'FAIL', 'PENDING', 'PASS',      'FAIL'],
  failure:   ['PASS', 'FAIL', 'FAIL', 'PENDING', 'FAIL',      'FAIL'],
  cancelled: ['PASS', 'FAIL', 'FAIL', 'PENDING', 'FAIL',      'FAIL'],
  running:   ['PENDING', 'FAIL', 'PENDING', 'PENDING', 'PENDING', 'FAIL'],
  skipped:   ['PASS', 'FAIL', 'FAIL', 'PENDING', 'UNSETTLED', 'FAIL'],
  none:      ['FAIL', 'FAIL', 'FAIL', 'FAIL',    'FAIL',      'FAIL'],
};
const checksOf = (id, s) => (s.check === undefined ? []
  : [s.status ? { name: 'job', status: s.status, conclusion: '', detailsUrl: entry(id, 'job', '').detailsUrl } : entry(id, 'job', s.check)]);

test('stack: every pair of an older and a newer run (36 cases)', () => {
  let cases = 0;
  ORDER.forEach((older) => ORDER.forEach((newer, column) => {
    const r = stackJudge([...checksOf(1, STATES[older]), ...checksOf(2, STATES[newer])],
      [runOf(1, STATES[older].run), runOf(2, STATES[newer].run)], { requiredChecks: [], hasChecks: true });
    assert.equal(r.verdict, TABLE[older][column], 'older ' + older + ', newer ' + newer);
    cases += 1;
  }));
  assert.equal(cases, 36);
});

test('stack: a newer run that ended badly with only skipped checks keeps its bad end', () => {
  for (const conclusion of ['failure', 'cancelled']) {
    const r = stackJudge([entry(1, 'job', 'SUCCESS'), entry(2, 'other', 'SKIPPED')],
      [runOf(1), runOf(2, { conclusion })], { requiredChecks: [], hasChecks: true });
    assert.equal(r.verdict, 'FAIL', conclusion);
  }
});

test('stack: a run between a failure and a skipped-only run that ran another check keeps the failure', () => {
  const r = stackJudge([entry(1, 'lint', 'FAILURE'), entry(2, 'ci-complete', 'SUCCESS'), entry(3, 'lint', 'SKIPPED')],
    [runOf(1, { conclusion: 'failure' }), runOf(2), runOf(3, { conclusion: 'skipped' })], { requiredChecks: ['ci-complete'], hasChecks: true });
  assert.equal(r.verdict, 'FAIL');
});

test('stack: a run between a failure and a skipped-only run that ran the check again replaces the failure', () => {
  const r = stackJudge([entry(1, 'lint', 'FAILURE'), entry(2, 'lint', 'SUCCESS'), entry(2, 'ci-complete', 'SUCCESS'), entry(3, 'lint', 'SKIPPED')],
    [runOf(1, { conclusion: 'failure' }), runOf(2), runOf(3, { conclusion: 'skipped' })], { requiredChecks: ['ci-complete'], hasChecks: true });
  assert.equal(r.verdict, 'PASS');
});

test('stack: the Helio bottom PR (a wait run that skipped everything, then the light run)', () => {
  const wait = [entry(1, 'frontend', 'SKIPPED'), entry(1, 'ci-full', 'SKIPPED'), entry(1, 'ci-complete', 'SKIPPED')];
  const light = [entry(2, 'frontend', 'SKIPPED'), entry(2, 'ci-full', 'SKIPPED'), entry(2, 'ci-complete', 'SUCCESS')];
  const r = stackJudge([...wait, ...light], [runOf(1, { conclusion: 'skipped' }), runOf(2)], { requiredChecks: ['ci-complete'], hasChecks: true });
  assert.equal(r.verdict, 'PASS');
});

test('stack: the new keys do not disturb how the ci block is read (older lanes refuse unknown ci keys only)', () => {
  const root = tmpRoot(JSON.stringify({ agentMerge: { stacks: true, stackLowerChecks: ['ci-complete'] }, ci: { requiredChecks: ['ci-complete', 'ci-full'] } }));
  assert.equal(rollup.loadCiConfig(root).error, undefined);
  assert.ok(rollup.validateCiConfig({ stackLowerChecks: ['ci-complete'] }).errors.length > 0, 'the key must not sit in ci');
});

// --- CON-358: an older result is hidden only by the same check running again ---

const ANY = { requiredChecks: [], hasChecks: true };
const BAD = { conclusion: 'failure' };
const CUT = { conclusion: 'cancelled' };
// older run 1, newer run 2; no required checks unless given
const pair = (older, newer, olderRun, newerRun, ci) => stackJudge([...older, ...newer],
  [runOf(1, olderRun), runOf(2, newerRun)], ci || ANY);
const job = (id, conclusion) => entry(id, 'job', conclusion);
const other = (id) => entry(id, 'other', 'SUCCESS');
const inProgress = (id, name) => Object.assign(entry(id, name, ''), { status: 'IN_PROGRESS' });

test('stack: a failed check that the newer run skipped fails, whichever checks are required', () => {
  const older = [entry(1, 'A', 'FAILURE'), entry(1, 'B', 'SUCCESS')];
  const newer = [entry(2, 'A', 'SKIPPED'), entry(2, 'B', 'SUCCESS')];
  for (const requiredChecks of [[], ['B'], ['A', 'B']]) {
    const r = pair(older, newer, BAD, {}, { requiredChecks, hasChecks: true });
    assert.equal(r.verdict, 'FAIL', JSON.stringify(requiredChecks));
    assert.match(r.message, /^CI failed: A \(FAILURE\)/);
    const single = rollup.judge({ statusCheckRollup: [...older, ...newer], headRefOid: HEAD }, HEAD, { requiredChecks, hasChecks: true });
    assert.equal(single.verdict, 'FAIL', 'single-PR path ' + JSON.stringify(requiredChecks));
  }
});

test('stack: a failed check that passed in the newer run is green', () => {
  assert.equal(pair([job(1, 'FAILURE')], [job(2, 'SUCCESS')], BAD).verdict, 'PASS');
});

test('stack: a failed check that the newer run left out, or skipped as neutral, still counts', () => {
  assert.equal(pair([job(1, 'FAILURE')], [other(2)], BAD).verdict, 'FAIL');
  assert.equal(pair([job(1, 'FAILURE')], [job(2, 'NEUTRAL'), other(2)], BAD).verdict, 'FAIL');
});

test('stack: two jobs of one name need two newer jobs of that name, none skipped', () => {
  const two = [job(1, 'FAILURE'), job(1, 'SUCCESS')];
  assert.equal(pair(two, [job(2, 'SUCCESS')], BAD).verdict, 'FAIL');
  assert.equal(pair(two, [job(2, 'SUCCESS'), job(2, 'SKIPPED')], BAD).verdict, 'FAIL');
  assert.equal(pair(two, [job(2, 'SUCCESS'), job(2, 'SUCCESS')], BAD).verdict, 'PASS');
});

test('stack: two newer runs with one job of a name each do not add up to two', () => {
  const r = stackJudge([job(1, 'FAILURE'), job(1, 'SUCCESS'), job(2, 'SUCCESS'), job(3, 'SUCCESS')],
    [runOf(1, BAD), runOf(2), runOf(3)], ANY);
  assert.equal(r.verdict, 'FAIL');
});

test('stack: only a newer run hides a failure, never an older success of that name', () => {
  const r = stackJudge([entry(1, 'A', 'SUCCESS'), entry(2, 'A', 'FAILURE'), entry(3, 'A', 'SKIPPED'), entry(3, 'B', 'SUCCESS')],
    [runOf(1), runOf(2, BAD), runOf(3)], ANY);
  assert.equal(r.verdict, 'FAIL');
  assert.match(r.message, /^CI failed: A \(FAILURE\)/);
});

test('stack: a skipped entry of a superseded run is left out, even after a re-run', () => {
  const r = pair([job(1, 'SKIPPED')], [job(2, 'SUCCESS')], { run_attempt: 2 }, {},
    { requiredChecks: ['job'], hasChecks: true });
  assert.equal(r.verdict, 'PASS');
});

test('stack: an entry without a name is never hidden and never hides', () => {
  const unnamed = (id, conclusion) => entry(id, '', conclusion);
  assert.equal(pair([unnamed(1, 'FAILURE')], [unnamed(2, 'SUCCESS'), other(2)], BAD).verdict, 'FAIL');
  assert.equal(pair([entry(1, 'unnamed check', 'FAILURE')], [unnamed(2, 'SUCCESS')], BAD).verdict, 'FAIL');
});

test('stack: a check name that is also an object property is matched like any other', () => {
  for (const name of ['__proto__', 'constructor']) {
    assert.equal(pair([entry(1, name, 'FAILURE')], [entry(2, name, 'SUCCESS')], BAD).verdict, 'PASS', name);
    assert.equal(pair([entry(1, name, 'FAILURE')], [other(2)], BAD).verdict, 'FAIL', name);
  }
});

test('stack: the same name in another workflow or event does not hide', () => {
  for (const elsewhere of [{ workflow_id: 2 }, { event: 'push' }]) {
    // run 3 supersedes run 1 without running `job`
    const r = stackJudge([job(1, 'FAILURE'), job(2, 'SUCCESS'), other(3)],
      [runOf(1, BAD), runOf(2, elsewhere), runOf(3)], ANY);
    assert.equal(r.verdict, 'FAIL', JSON.stringify(elsewhere));
  }
});

test('stack: a run with more than one attempt keeps its failed, cancelled and running checks', () => {
  const again = { run_attempt: 2, conclusion: 'failure' };
  assert.equal(pair([job(1, 'FAILURE')], [job(2, 'SUCCESS')], again).verdict, 'FAIL');
  assert.equal(pair([job(1, 'CANCELLED')], [job(2, 'SUCCESS')], again).verdict, 'FAIL');
  assert.equal(pair([inProgress(1, 'job')], [job(2, 'SUCCESS')], again).verdict, 'PENDING');
  // its success is still left out, so it never stands in for a newer light run
  assert.equal(pair([job(1, 'SUCCESS')], [job(2, 'SKIPPED'), other(2)], { run_attempt: 2 }, {},
    { requiredChecks: ['job'], hasChecks: true }).verdict, 'UNSETTLED');
});

test('stack: a run without a numeric run_attempt is an unreadable answer', () => {
  for (const run_attempt of [undefined, null, '1']) {
    const r = stackJudge(full(1), [runOf(1, { run_attempt })]);
    assert.equal(r.verdict, 'FAIL', String(run_attempt));
    assert.match(r.message, /run_attempt/);
  }
});

test('stack: a cancelled older run gets no exception', () => {
  const r = pair([job(1, 'CANCELLED'), other(1)], [job(2, 'SKIPPED'), other(2)], CUT);
  assert.equal(r.verdict, 'FAIL');
  assert.match(r.message, /cancelled before a result: job/);
  assert.equal(pair([job(1, 'FAILURE')], [job(2, 'SKIPPED'), other(2)], CUT).verdict, 'FAIL');
  assert.equal(pair([job(1, 'CANCELLED')], [job(2, 'SUCCESS')], CUT).verdict, 'PASS');
});

test('stack: an older run still in progress counts, superseded or not', () => {
  const run = { status: 'in_progress', conclusion: null };
  assert.equal(pair([inProgress(1, 'job')], [job(2, 'SUCCESS')], run).verdict, 'PENDING');
  assert.equal(pair([job(1, 'SUCCESS')], [job(2, 'SUCCESS')], run).verdict, 'PENDING');
  assert.equal(pair([], [job(2, 'SUCCESS')], run).verdict, 'PENDING');
});

// --- CON-366: a run's own end, which its visible checks may not show ----------

const green = (id) => [job(id, 'SUCCESS'), other(id)];
const BAD_ENDS = ['failure', 'timed_out', 'cancelled', 'startup_failure', 'action_required', 'stale', '', null,
  'something_new', 'pending', 'queued', 5];
const CLEARABLE = ['failure', 'timed_out', 'cancelled'];

test('stack: a run that ended badly with only green checks fails and names the workflow', () => {
  for (const conclusion of BAD_ENDS) {
    const r = stackJudge(green(1), [runOf(1, { conclusion, name: 'Nightly' })], ANY);
    assert.equal(r.verdict, 'FAIL', String(conclusion));
    assert.match(r.message, /workflow Nightly/, String(conclusion));
  }
  for (const conclusion of ['success', 'SUCCESS', 'skipped', 'neutral', 'Neutral']) {
    assert.equal(stackJudge(green(1), [runOf(1, { conclusion })], ANY).verdict, 'PASS', conclusion);
  }
});

test('stack: a newer run that ran every check again clears only an end that can be cleared', () => {
  for (const conclusion of BAD_ENDS) {
    const r = pair(green(1), green(2), { conclusion }, {});
    assert.equal(r.verdict, CLEARABLE.indexOf(conclusion) !== -1 ? 'PASS' : 'FAIL', String(conclusion));
  }
});

test('stack: a newer run that did only part of the work does not clear the end', () => {
  const two = [job(1, 'SUCCESS'), job(1, 'SUCCESS')];
  const cases = {
    'left out': [green(1), [other(2)]],
    skipped: [green(1), [job(2, 'SKIPPED'), other(2)]],
    'ran less often': [two, [job(2, 'SUCCESS'), other(2)]],
    'no successful check': [[job(1, 'SKIPPED')], [job(2, 'SKIPPED')]],
    'ran nothing': [[], []],
  };
  for (const [label, [older, newer]] of Object.entries(cases)) {
    for (const conclusion of CLEARABLE) {
      const r = pair(older, newer, { conclusion }, {});
      assert.notEqual(r.verdict, 'PASS', label + ' ' + conclusion);
    }
  }
  for (const conclusion of ['failure', 'cancelled']) {
    assert.equal(pair(green(1), green(2), { conclusion }, { conclusion }).verdict, 'FAIL', 'newer ' + conclusion);
  }
  // light newer run: it replaces nothing it did not run
  assert.equal(pair(green(1), [other(2)], BAD).message, 'CI failed: workflow 1 (FAILURE)');
});

test('stack: a newer run that did not complete as success clears nothing, even with green checks', () => {
  for (const conclusion of ['failure', 'skipped', 'neutral', '', null]) {
    const r = pair(green(1), green(2), BAD, { conclusion });
    assert.equal(r.verdict, 'FAIL', String(conclusion));
    assert.match(r.message, /workflow 1 \(FAILURE\)/, String(conclusion));
  }
});

test('stack: a check without a name that ran keeps its run from being cleared', () => {
  const unnamed = (id) => entry(id, '', 'SUCCESS');
  assert.equal(pair([unnamed(1), other(1)], [unnamed(2), other(2)], BAD).verdict, 'FAIL');
});

test('stack: while a newer run goes on, only a clearable end is judged later', () => {
  const going = { status: 'in_progress', conclusion: null };
  for (const conclusion of BAD_ENDS) {
    const r = pair(green(1), [], { conclusion }, going);
    assert.equal(r.verdict, CLEARABLE.indexOf(conclusion) !== -1 ? 'PENDING' : 'FAIL', String(conclusion));
  }
  // no check ran: a failure stays, a cancel waits
  assert.equal(pair([], [], BAD, going).verdict, 'FAIL');
  assert.equal(pair([], [], { conclusion: 'timed_out' }, going).verdict, 'FAIL');
  assert.equal(pair([], [], CUT, going).verdict, 'PENDING');
  assert.equal(pair([], [other(2)], BAD, {}).verdict, 'FAIL');
});

test('stack: a cancelled run with no check needs a newer successful run with a successful check', () => {
  assert.equal(pair([], green(2), CUT, {}).verdict, 'PASS');
  assert.notEqual(pair([], [], CUT, {}).verdict, 'PASS');
  assert.equal(pair([], [job(2, 'SKIPPED')], CUT, {}, { requiredChecks: [], hasChecks: false }).verdict, 'FAIL');
});

test('stack: a re-run attempt that ended badly is cleared by no other run, and defers to none', () => {
  for (const conclusion of CLEARABLE) {
    const older = { conclusion, run_attempt: 2 };
    assert.equal(pair(green(1), green(2), older, {}).verdict, 'FAIL', conclusion);
    // not deferred: the end is in the list at once (a running check ranks above a cancelled one)
    const going = pair(green(1), [], older, { status: 'queued', conclusion: null });
    assert.equal(going.verdict, conclusion === 'cancelled' ? 'PENDING' : 'FAIL', conclusion);
  }
});

test('stack: only a newer run of the same workflow and event clears an end', () => {
  for (const elsewhere of [{ workflow_id: 2 }, { event: 'push' }]) {
    assert.equal(pair(green(1), green(2), BAD, elsewhere).verdict, 'FAIL', JSON.stringify(elsewhere));
    // and a bad run of another workflow or event is not passed over
    assert.equal(pair(green(1), green(2), {}, Object.assign({ conclusion: 'failure' }, elsewhere)).verdict,
      'FAIL', 'bad elsewhere ' + JSON.stringify(elsewhere));
  }
  const older = stackJudge([...green(1), ...green(2)], [runOf(2, BAD), runOf(1)], ANY);
  assert.equal(older.verdict, 'FAIL', 'an older success never clears a newer failure');
});

test('stack: a run that is not completed never reads as a result', () => {
  for (const status of ['success', 'skipped', 'neutral', 'failure', 'odd']) {
    const r = stackJudge(green(1), [runOf(1, { status, conclusion: null })], ANY);
    assert.equal(r.verdict, 'PENDING', status);
  }
});

test('stack: a bad run does not change what the single-PR path accepts', () => {
  const r = rollup.judge({ statusCheckRollup: green(1), headRefOid: HEAD }, HEAD, ANY);
  assert.equal(r.verdict, 'PASS');
  assert.equal(stackJudge(green(1), [runOf(1, BAD)], ANY).verdict, 'FAIL');
});

test('stack: a newer run with one skipped and one successful check of a name does not clear a failure', () => {
  for (const order of [['SKIPPED', 'SUCCESS'], ['SUCCESS', 'SKIPPED']]) {
    const r = pair([job(1, 'FAILURE')], order.map((c) => job(2, c)), BAD);
    assert.equal(r.verdict, 'FAIL', order.join());
    assert.match(r.message, /^CI failed: job \(FAILURE\)/, order.join());
  }
});

test('stack: a superseded run that ended badly with no check counts, unless cancelled once', () => {
  for (const conclusion of ['failure', 'startup_failure', 'timed_out', '', null]) {
    assert.equal(pair([], [job(2, 'SUCCESS')], { conclusion }).verdict, 'FAIL', String(conclusion));
    assert.equal(pair([job(1, 'SKIPPED')], [job(2, 'SUCCESS')], { conclusion }).verdict, 'FAIL', 'skipped only ' + conclusion);
  }
  assert.equal(pair([], [job(2, 'SUCCESS')], CUT).verdict, 'PASS');
  assert.equal(pair([job(1, 'SKIPPED')], [job(2, 'SUCCESS')], CUT).verdict, 'PASS');
  assert.equal(pair([], [job(2, 'SUCCESS')], { conclusion: 'cancelled', run_attempt: 2 }).verdict, 'FAIL');
});
