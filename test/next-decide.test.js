'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { decide } = require('../lib/next/decide');
const { check } = require('../lib/next/done');
const { gateStatus, badCommit, passSha } = require('../lib/next/facts');
const { reportProblem } = require('../core/scripts/lib/gate-verdicts.cjs');
const { refusedRounds } = require('../lib/next/verdicts');
const { inferOwner } = require('../lib/next/replay');
const { mkTmpDir } = require('./support/tmp');

// CON-331: the rules of `concertino next`, on made-up logs. The eight findings
// that refused the first attempt are the tests named `finding N`.

const dir = fs.realpathSync(mkTmpDir('next-decide-'));
const REPORT = path.join(dir, 'report.md');
const OTHER = path.join(dir, 'other.md');
fs.writeFileSync(REPORT, 'stand-in\n');
fs.writeFileSync(OTHER, 'another stand-in\n');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const HEAD = 'b'.repeat(40);
const OLD = 'a'.repeat(40);

const start = { kind: 'run.start' };
const design = { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: REPORT, clean: true };
const spawn = (agent, extra) => Object.assign({ kind: 'agent.spawn', agent, agent_id: agent + '-1' },
  agent === 'skeptic' ? { gate: 'final' } : {}, extra);
const back = (agent, outcome) => ({ kind: 'agent.return', role: 'orchestrator', agent, agent_id: agent + '-1', outcome: outcome || 'finished' });
const ran = (agent, outcome) => [spawn(agent), back(agent, outcome)];
const evaluator = (verdict, over) => Object.assign({ kind: 'verdict', role: 'evaluator', verdict, head_sha: HEAD, ref: REPORT, clean: true }, over);
const final = (verdict, over) => Object.assign({ kind: 'verdict', role: 'skeptic', gate: 'final', verdict, head_sha: HEAD, ref: REPORT, clean: true }, over);
const raised = (id, options, role) => ({ kind: 'escalation.raised', role: role || 'orchestrator', escalation_id: id, options });
const answered = (id, answer, over) => Object.assign({ kind: 'escalation.answered', escalation_id: id, answer, answer_source: 'human' }, over);
const asked = (id, options, answer) => [raised(id, options), answered(id, answer)];

// The state facts.gather would build: run.start and a confirmed design come
// first; a verdict on HEAD is current, one on OLD is behind it, any other commit
// cannot be read.
function state(events, over) {
  const all = [start, design, ...events].flat(Infinity).map((e, i) => Object.assign({ t: i * 1000000 }, e));
  // An answer with answer_source=human stands for the owner's verified form
  // answer here; next-owner.test.js drives the real verification.
  const owner = inferOwner(all, gateStatus(all, [dir]));
  const built = Object.assign({
    ticket: 'CON-1',
    events: all,
    gates: owner.gates,
    ownerCleared: owner.ownerCleared,
    covered: { evaluator: false, final: false },
    changedSince: (s) => (s === HEAD ? false : (s === OLD ? true : null)),
    isBehind: (s) => HEAD.startsWith(s) || OLD.startsWith(s),
    hasReport: (e) => !reportProblem(e.ref, [dir]),
    tree: { dirty: false, hasCode: true },
    limits: { evaluator: 2, final: 2 },
    secondReview: false,
    head: HEAD,
    worktree: '/w/x',
    branch: 'b',
    models: {},
    problem: badCommit(all) ? 'a verdict names no commit id' : null,
  }, over);
  const cleared = (g) => built.gates[g] === 'ok' || built.gates[g] === 'override';
  const overrides = built.gates.evaluator === 'override' || built.gates.final === 'override';
  if (!(over && over.covered) && (built.gates.evaluator === 'ok' || overrides)) {
    built.covered.evaluator = cleared('evaluator') && passSha(all, 'evaluator') === HEAD;
    if (cleared('final')) built.covered.final = passSha(all, 'skeptic', 'final') === HEAD;
  }
  return built;
}
const next = (events, over) => decide(state(events, over));
const is = (action, expected, why) => {
  const got = [action.action, action.role, action.gate].filter(Boolean).join(' ');
  assert.strictEqual(got, expected, action.why);
  if (why) assert.match(action.why, why);
};

const BUILT = [ran('executor')];
const PASSED = [BUILT, ran('evaluator'), evaluator('PASS')];
// The evaluator passed code that has changed since.
const PASSED_OLD = [BUILT, ran('evaluator'), evaluator('PASS', { head_sha: OLD })];

// ---------- every kind of action ---------------------------------------------

test('actions: a run goes from the first executor to finished', () => {
  is(next([], { tree: { dirty: false, hasCode: false } }), 'spawn executor evaluator');
  is(next([spawn('executor')]), 'wait executor');
  is(next(BUILT), 'spawn evaluator evaluator');
  is(next(PASSED), 'spawn skeptic final');
  is(next([PASSED, ran('skeptic'), final('CONFIRM')]), 'finished');
});

test('actions: no run.start is not covered, and an ended run is finished', () => {
  const bare = Object.assign(state([]), { events: [] });
  assert.strictEqual(decide(bare).covered, false);
  is(next([PASSED, { kind: 'run.end', status: 'failed' }]), 'finished', /status failed/);
});

test('actions: the same record gives the same answer', () => {
  const given = state(PASSED);
  assert.deepStrictEqual(decide(given), decide(given));
});

test('actions: a verdict that neither passes nor refuses raises, and retry-review reviews again', () => {
  const events = [BUILT, ran('evaluator'), evaluator('BLOCKER')];
  is(next(events), 'raise', /ended with BLOCKER/);
  is(next([events, asked('q', 'retry-review,halt', 'retry-review')]), 'resume evaluator evaluator');
  is(next([events, asked('q', 'retry-review,halt', 'halt')]), 'finished');
});

test('actions: a reviewer that returns nothing, or no report, is asked about after three tries', () => {
  is(next([BUILT, ran('evaluator')]), 'resume evaluator evaluator', /without a verdict/);
  is(next([BUILT, ran('evaluator'), ran('evaluator'), ran('evaluator')]), 'raise', /3 times/);
  const silent = [ran('evaluator'), evaluator('PASS', { ref: '' })];
  is(next([BUILT, silent]), 'resume evaluator evaluator', /no report/);
  is(next([BUILT, silent, silent, silent]), 'raise', /no report 3 times/);
});

// ---------- CON-352: a passing verdict from an unclean worktree ---------------

// Not clean, and no record at all.
const UNCLEAN = [{ clean: false, dirty: 'src/a.js' }, { clean: undefined }];

test('worktree: an unclean or unrecorded pass is run again, and is asked about after three tries', () => {
  for (const over of UNCLEAN) {
    const passed = [ran('evaluator'), evaluator('PASS', over)];
    is(next([BUILT, passed]), 'resume evaluator evaluator', /clean worktree/);
    is(next([BUILT, passed, passed, passed]), 'raise', /3 times/);
    is(next([PASSED, ran('skeptic'), final('CONFIRM', over)]), 'spawn skeptic final', /clean worktree/);
  }
});

test('worktree: an unclean refusal stands as it is', () => {
  is(next([BUILT, ran('evaluator'), evaluator('FAIL', UNCLEAN[0])]), 'resume executor evaluator', /refused/);
});

test('worktree: an unclean confirmation is not the second final review', () => {
  const events = [PASSED, ran('skeptic'), final('CONFIRM', UNCLEAN[0]), ran('skeptic'), final('CONFIRM', { ref: OTHER })];
  is(next(events, { secondReview: true }), 'spawn skeptic final', /second/);
});

test('worktree: an unclean pass the owner cleared goes on', () => {
  const events = [BUILT, ran('evaluator'), evaluator('PASS', UNCLEAN[0]),
    asked('q', 'proceed-past-evaluation,halt', 'proceed-past-evaluation')];
  is(next(events), 'spawn skeptic final');
});

test('worktree: a pass that reuses the report of an unclean one is run again', () => {
  const unclean = [ran('evaluator'), evaluator('PASS', UNCLEAN[0])];
  is(next([BUILT, unclean, ran('evaluator'), evaluator('PASS')]), 'resume evaluator evaluator', /report already used/);
  is(next([BUILT, unclean, ran('evaluator'), evaluator('PASS', { ref: OTHER })]), 'spawn skeptic final');
  const action = next([BUILT, unclean]);
  assert.deepStrictEqual(check(state([BUILT, unclean, ran('evaluator'), evaluator('PASS')]), action.id).missing,
    ['a new report: that one was used by a review of an unclean worktree']);
});

// An emit again within the repeat window is left out of the steps, but what it
// says about its report still stands.
test('worktree: a report used by an unclean repeat stays used', () => {
  const at = (t, over) => evaluator('PASS', Object.assign({ t }, over));
  const events = [BUILT, ran('evaluator'), at(10000000), at(10001000, UNCLEAN[0]), at(20000000)];
  is(next(events), 'resume evaluator evaluator', /report already used/);
});

test('worktree: done does not accept a pass that will not count', () => {
  const action = next(BUILT);
  for (const over of UNCLEAN) {
    assert.deepStrictEqual(check(state([BUILT, ran('evaluator'), evaluator('PASS', over)]), action.id).missing,
      ['a verdict from a clean worktree']);
  }
});

// ---------- order, budgets, grants -------------------------------------------

test('order: after any code change the evaluator comes before the skeptic', () => {
  is(next([BUILT, ran('evaluator'), evaluator('PASS', { head_sha: OLD })]), 'resume evaluator evaluator');
  is(next([BUILT, ran('skeptic'), final('CONFIRM')]), 'spawn evaluator evaluator');
  is(next([PASSED_OLD, ran('skeptic'), final('REFUTE', { head_sha: OLD }), ran('executor')]), 'resume evaluator evaluator');
});

const FAILED = [BUILT, ran('evaluator'), evaluator('FAIL')];

test('budget: a refusal under the budget sends the executor with the report', () => {
  const action = next(FAILED);
  is(action, 'resume executor evaluator', /refused \(1 of 2 rounds\)/);
  assert.strictEqual(action.inputs.report, REPORT);
});

test('budget: used up, it raises; an extension records a grant, then goes on', () => {
  const spent = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER })];
  const action = next(spent);
  is(action, 'raise evaluator', /refused 2 of 2/);
  assert.deepStrictEqual(action.inputs.options, ['proceed-past-evaluation', 'extend-evaluator-gate', 'halt']);
  const extended = [spent, asked('CON-1-1-ab', 'extend-evaluator-gate,halt', 'extend-evaluator-gate')];
  const grant = next(extended);
  is(grant, 'run evaluator');
  assert.strictEqual(grant.inputs.argv[1], 'budget.grant');
  is(next([extended, { kind: 'budget.grant', gate: 'evaluator', rounds: 1 }]), 'resume executor evaluator', /2 of 3/);
  is(next([spent, asked('CON-1-1-ab', 'extend-evaluator-gate,halt', 'halt')]), 'finished');
});

test('budget: a spent budget holds after an executor that changed nothing, and on a dirty tree', () => {
  const spent = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER })];
  is(next([spent, ran('executor')]), 'raise evaluator');
  is(next(spent, { tree: { dirty: true, hasCode: true } }), 'raise evaluator');
  is(next([spent, ran('executor'), asked('CON-1-1-ab', 'extend-evaluator-gate,halt', 'extend-evaluator-gate')]), 'run evaluator');
});

test('budget: two final refusals of one commit are one round, and a delivery starts a new count', () => {
  const twice = [PASSED, ran('skeptic'), final('REFUTE'), ran('skeptic'), final('REFUTE', { ref: OTHER })];
  is(next(twice), 'resume executor final', /1 of 2/);
  is(next([FAILED, { kind: 'run.end', status: 'delivered' }, start, design, FAILED]), 'resume executor evaluator', /1 of 2/);
});

test('budget: at the final budget, proceed-to-delivery still needs the evaluator on code it has not passed', () => {
  const refused = [PASSED, ran('skeptic'), final('REFUTE', { head_sha: OLD, ref: OTHER }), ran('executor'), final('REFUTE')];
  const events = [refused, evaluator('PASS', { head_sha: OLD }), final('REFUTE'),
    asked('q', 'proceed-to-delivery,extend-final-gate,halt', 'proceed-to-delivery')];
  is(next(events), 'resume evaluator evaluator', /owner let delivery proceed/);
  is(next([PASSED, ran('skeptic'), final('REFUTE'), asked('q', 'proceed-to-delivery,halt', 'proceed-to-delivery')]), 'finished');
});

// CON-328: the emitter states a round that starts again at every run.start.
test('budget: a restarted run states round 1 again and still spends a second round', () => {
  const before = [PASSED, ran('skeptic'), final('REFUTE', { head_sha: OLD, ref: OTHER, round: 1 }), ran('executor')];
  is(next([before, start, design, PASSED, ran('skeptic'), final('REFUTE', { round: 1 })]), 'raise final');
  const bare = (round) => final('REFUTE', { head_sha: undefined, round });
  const count = (...events) => refusedRounds(events, 'final', () => true);
  assert.deepStrictEqual([count(bare(1), bare(1)), count(bare(1), start, bare(1)), count(bare(1), bare(2))], [1, 2, 2]);
  // The commit is read before the stated round: one commit across a restart is one round.
  assert.strictEqual(count(final('REFUTE', { round: 1 }), start, final('REFUTE', { round: 1 })), 1);
});

test('budget: a plan confirmed again buys no round', () => {
  const spent = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER })];
  is(next([spent, design]), 'raise evaluator');
  is(next([FAILED, design]), 'resume executor evaluator', /plan was reviewed again/);
});

// ---------- reports handed on -------------------------------------------------

test('report: a path outside the run\'s record is never handed on', () => {
  const outside = { ref: __filename };
  for (const events of [
    [BUILT, ran('evaluator'), evaluator('PASS', Object.assign({ head_sha: OLD }, outside)), ran('executor')],
    [BUILT, ran('evaluator'), evaluator('FAIL', outside), ran('executor')],
  ]) {
    const action = next(events);
    is(action, 'resume evaluator evaluator');
    assert.ok(!action.inputs.report, String(action.inputs.report));
  }
});

test('report: a refusal with no report asks for no change from the executor', () => {
  const action = next([BUILT, ran('evaluator'), evaluator('FAIL', { ref: '' }), ran('executor')]);
  is(action, 'resume evaluator evaluator', /executor returned/);
  assert.ok(!action.inputs.report);
});

// ---------- the eight findings -----------------------------------------------

// The first attempt looped for ever between a refusal and its fix.
test('finding 1: a fix after an evaluator FAIL or a final REFUTE reaches the evaluator again', () => {
  const fail = [BUILT, ran('evaluator'), evaluator('FAIL', { head_sha: OLD }), ran('executor')];
  is(next(fail), 'resume evaluator evaluator');
  const refute = [PASSED_OLD, ran('skeptic'), final('REFUTE', { head_sha: OLD }), ran('executor')];
  is(next(refute), 'resume evaluator evaluator');
});

// The retry of a first executor went on as if code existed.
test('finding 2: retry on a stuck or empty first executor runs the executor, not the evaluator', () => {
  const empty = { tree: { dirty: false, hasCode: false } };
  const stuck = [ran('executor', 'empty'), ran('executor', 'error'), ran('executor')];
  is(next(stuck, empty), 'raise', /committed no code after 3 runs/);
  is(next([stuck, asked('q', 'retry-executor,halt', 'retry-executor')], empty), 'resume executor evaluator');
});

// A return was only believed with a new commit behind it.
test('finding 3: an executor back with uncommitted files, or nothing to commit, is seen as returned', () => {
  is(next(BUILT, { tree: { dirty: true, hasCode: true } }), 'resume executor evaluator', /uncommitted/);
  is(next(BUILT, { tree: { dirty: false, hasCode: false } }), 'resume executor evaluator', /no code/);
});

// One unanswered raise stopped every later step for good.
test('finding 4: an unanswered escalation does not block later steps or a new run', () => {
  const left = [raised('q', 'a,b')];
  is(next([BUILT, left]), 'wait');
  is(next([BUILT, left, ran('evaluator'), evaluator('PASS')]), 'spawn skeptic final');
  is(next([BUILT, left, start, design]), 'spawn evaluator evaluator');
});

// Such an answer event has no `answer` field.
test('finding 5: a multi-question answer is read from sub_answers', () => {
  const events = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER }),
    { kind: 'escalation.raised', role: 'orchestrator', escalation_id: 'CON-1-1-ab',
      sub_questions: JSON.stringify([{ options: 'x,y' }, { options: 'extend-evaluator-gate,halt' }]) },
    { kind: 'escalation.answered', escalation_id: 'CON-1-1-ab', answer_source: 'human',
      sub_answers: JSON.stringify(['x', 'extend-evaluator-gate']) }];
  is(next(events), 'run evaluator');
});

// Spawn events did not say which gate a skeptic was for.
test('finding 6: a skeptic spawn with no gate takes it from its verdict, or from where the run is', () => {
  const bare = { kind: 'agent.spawn', agent: 'skeptic', agent_id: 'skeptic-1' };
  is(next([PASSED, bare]), 'wait skeptic final');
  is(next([PASSED, bare, back('skeptic')]), 'spawn skeptic final', /without a verdict/);
  is(next([BUILT, bare, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: REPORT, clean: true }]), 'resume executor evaluator');
});

// The mergeable check is delivery, which `next` does not cover: it says so
// rather than raising about a check list.
test('finding 7: after a pull request the answer is that delivery is not covered', () => {
  const action = next([PASSED, ran('skeptic'), final('CONFIRM'), { kind: 'pr' }]);
  assert.strictEqual(action.covered, false);
  assert.strictEqual(action.part, 'delivery');
});

// Nothing tied an answer to its raise, and several rules shared `retry`.
test('finding 8: an answer chooses only among its own question\'s options', () => {
  const spent = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER })];
  // The token typed to another question, and one the sub-agent asked.
  is(next([spent, asked('q', 'a,b', 'extend-evaluator-gate')]), 'raise evaluator');
  is(next([spent, raised('q', 'extend-evaluator-gate', 'executor'), answered('q', 'extend-evaluator-gate')]), 'raise evaluator');
  // An answer with another raise's id answers that one, not the latest.
  is(next([spent, raised('one', 'a,b'), raised('two', 'extend-evaluator-gate,halt'), answered('one', 'extend-evaluator-gate')]), 'wait');
  // The orchestrator's own answer decides nothing.
  is(next([spent, raised('q', 'halt'), answered('q', 'halt', { answer_source: 'orchestrator' })]), 'raise evaluator');
});

// ---------- design round 1 ---------------------------------------------------

const SLOW = { secondReview: true };
const SPLIT = [PASSED, ran('skeptic'), final('REFUTE', { ref: OTHER }), ran('skeptic'), final('CONFIRM')];
const SPLIT_ASKED = 'proceed-to-delivery,rework-after-split,halt';

test('split reviews: each option leads to a next step, and the refuting report is passed', () => {
  is(next(SPLIT, SLOW), 'raise final', /disagree/);
  is(next([SPLIT, asked('q', SPLIT_ASKED, 'proceed-to-delivery')], SLOW), 'finished');
  const rework = next([SPLIT, asked('q', SPLIT_ASKED, 'rework-after-split')], SLOW);
  is(rework, 'resume executor final', /rework/);
  assert.deepStrictEqual(rework.inputs.report, [OTHER]);
  is(next([SPLIT, asked('q', SPLIT_ASKED, 'halt')], SLOW), 'finished');
});

test('split reviews: rework that changes nothing is caught', () => {
  const events = [SPLIT, asked('q', SPLIT_ASKED, 'rework-after-split'), ran('executor')];
  is(next(events, SLOW), 'resume executor final', /no code changed/);
});

test('split reviews: a lone refusal goes to the executor, two go together', () => {
  is(next([PASSED, ran('skeptic'), final('REFUTE')], SLOW), 'resume executor final');
  const both = next([PASSED, ran('skeptic'), final('REFUTE'), ran('skeptic'), final('REFUTE', { ref: OTHER })], SLOW);
  assert.deepStrictEqual(both.inputs.report, [REPORT, OTHER]);
});

test('split reviews: a BLOCKER is not one of the two', () => {
  const events = [PASSED, ran('skeptic'), final('BLOCKER'), asked('q', 'retry-review,halt', 'retry-review'), ran('skeptic'), final('CONFIRM')];
  const action = next(events, SLOW);
  is(action, 'spawn skeptic final', /second/);
  assert.strictEqual(action.inputs.second, true);
});

test('problem: it waits while unanswered, halt ends it, and it is raised again while it lasts', () => {
  const over = { problem: 'the run\'s worktree is missing' };
  is(next(BUILT, over), 'raise', /missing/);
  is(next([BUILT, raised('q', 'retry-problem,halt')], over), 'wait');
  is(next([BUILT, asked('q', 'retry-problem,halt', 'halt')], over), 'finished');
  is(next([BUILT, asked('q', 'retry-problem,halt', 'retry-problem')], over), 'raise');
});

test('unreadable: a verdict whose commit cannot be read raises, passing or refusing, and does not loop', () => {
  for (const verdict of ['PASS', 'FAIL']) {
    for (const head_sha of ['c'.repeat(40), '']) {
      const events = [BUILT, ran('evaluator'), evaluator(verdict, { head_sha })];
      is(next(events), 'raise', /cannot be read/);
      is(next([events, asked('q', 'retry-problem,halt', 'retry-problem')]), 'resume evaluator evaluator');
    }
  }
});

test('stale: a passing verdict stale on HEAD raises, and three stale passes raise', () => {
  const stale = { covered: { evaluator: false, final: false } };
  is(next(PASSED, stale), 'raise', /HEAD is reported stale/);
  // Each reads an older commit than the last one the replay of code allows.
  const other = { covered: { evaluator: false, final: false }, changedSince: () => true };
  const pass = [ran('evaluator'), evaluator('PASS', { head_sha: OLD })];
  is(next([BUILT, pass, pass], other), 'resume evaluator evaluator');
  is(next([BUILT, pass, pass, pass], other), 'raise', /3 times and is still stale/);
});

test('tokens: one counts only from an orchestrator question that offered it', () => {
  const blocker = [BUILT, ran('evaluator'), evaluator('BLOCKER')];
  is(next([blocker, asked('q', 'a,b', 'retry-review')]), 'raise');
  is(next([blocker, raised('q', 'retry-review', 'skeptic'), answered('q', 'retry-review')]), 'raise');
});

test('not covered comes first: an outstanding agent or open question under planning or delivery', () => {
  const planning = { gates: { design: 'fail', evaluator: 'missing', final: 'missing' } };
  for (const events of [[spawn('executor')], [raised('q', 'a,b')]]) {
    assert.strictEqual(next(events, planning).part, 'planning');
    assert.strictEqual(next([PASSED, ran('skeptic'), final('CONFIRM'), { kind: 'pr' }, events]).part, 'delivery');
  }
});

test('child: with no recorded return, wait names the record; after it the run goes on', () => {
  const action = next([spawn('executor')]);
  is(action, 'wait executor');
  assert.match(action.inputs.if_it_returned_unrecorded, /^scripts\/concertino\/emit-event\.sh agent\.return ticket=CON-1 /);
  const argv = action.inputs.if_it_returned_unrecorded_argv;
  const recorded = Object.fromEntries(argv.slice(2).map((a) => a.split('=')));
  is(next([spawn('executor'), Object.assign({ kind: argv[1] }, recorded)]), 'spawn evaluator evaluator');
});

// ---------- done -------------------------------------------------------------

// `done` for the action `next` named on `before`, once `since` is on record.
const doneAfter = (before, since, over, later) => {
  const action = next(before, over);
  return check(state([before, since], later || over), action.id);
};

test('done: a spawn needs the agent, and a review its verdict and report on that commit', () => {
  assert.strictEqual(doneAfter(BUILT, []).done, false);
  assert.strictEqual(doneAfter(BUILT, ran('evaluator')).done, false);
  assert.strictEqual(doneAfter(BUILT, [ran('evaluator'), evaluator('PASS')]).done, true);
  assert.deepStrictEqual(doneAfter(BUILT, [ran('evaluator'), evaluator('PASS', { ref: '' })]).missing, ['the report that verdict names']);
  assert.strictEqual(doneAfter(BUILT, [ran('evaluator'), evaluator('PASS', { head_sha: OLD })]).done, false);
});

test('done: an executor needs a new commit and a clean tree', () => {
  const before = state(FAILED, { head: OLD });
  const action = decide(Object.assign(before, { changedSince: () => false }));
  is(action, 'resume executor evaluator');
  assert.strictEqual(check(state([FAILED, ran('executor')]), action.id).done, true);
  assert.deepStrictEqual(check(state([FAILED, ran('executor')], { head: OLD }), action.id).missing, ['a new commit']);
  assert.strictEqual(check(state([FAILED, ran('executor')], { tree: { dirty: true, hasCode: true } }), action.id).done, false);
  assert.strictEqual(check(state([FAILED, ran('executor', 'error')]), action.id).done, false);
});

test('done: a retry the owner asked for still owes a commit', () => {
  const stuck = [ran('executor'), ran('executor'), ran('executor'), asked('q', 'retry-executor,halt', 'retry-executor')];
  const empty = { tree: { dirty: false, hasCode: true }, head: OLD };
  const action = next([stuck], Object.assign({ tree: { dirty: false, hasCode: false } }, { head: OLD }));
  is(action, 'resume executor evaluator');
  assert.deepStrictEqual(check(state([stuck, ran('executor')], empty), action.id).missing, ['a new commit']);
});

test('done: a raise needs a raise offering its options, a wait its answer or return, a run its grant', () => {
  const blocker = [BUILT, ran('evaluator'), evaluator('BLOCKER')];
  assert.strictEqual(doneAfter(blocker, [raised('q', 'a,b')]).done, false);
  assert.strictEqual(doneAfter(blocker, [raised('q', 'retry-review,halt')]).done, true);
  assert.strictEqual(doneAfter([raised('q', 'a,b')], []).done, false);
  assert.strictEqual(doneAfter([raised('q', 'a,b')], [answered('q', 'a')]).done, true);
  assert.strictEqual(doneAfter([spawn('executor')], []).done, false);
  assert.strictEqual(doneAfter([spawn('executor')], [back('executor')]).done, true);
  const extended = [FAILED, ran('executor'), ran('evaluator'), evaluator('FAIL', { ref: OTHER }),
    asked('q', 'extend-evaluator-gate,halt', 'extend-evaluator-gate')];
  assert.strictEqual(doneAfter(extended, []).done, false);
  assert.strictEqual(doneAfter(extended, [{ kind: 'budget.grant', gate: 'evaluator', rounds: 1 }]).done, true);
});

test('done: an id that is no id, from another run, or naming a commit not behind HEAD is refused', () => {
  assert.match(check(state(BUILT), 'nonsense').missing[0], /not an action id/);
  assert.match(check(state(BUILT), 'spawn.evaluator.evaluator.0.bbbbbbbbbbbb').missing[0], /not from this run/);
  assert.match(check(state(BUILT), 'spawn.evaluator.evaluator.4.cccccccccccc').missing[0], /not behind HEAD/);
});
