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

test('actions: no run.start is setup, a delivered run is finished, any other end is set up again', () => {
  const bare = Object.assign(state([]), { events: [] });
  assert.deepStrictEqual([decide(bare).action, decide(bare).role, decide(bare).part], ['write', 'premise', 'setup']);
  is(next([PASSED, { kind: 'run.end', status: 'delivered' }]), 'finished', /status delivered/);
  is(next([PASSED, { kind: 'run.end', status: 'failed' }]), 'write premise');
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
    ['a new report: an earlier review already used that one']);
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

// ---------- CON-341, design round 4 (R4.1 to R4.3) ----------------------------

// The planning documents as `facts` compares them: a tree is one state of them,
// and `now` is the state of the worktree.
const planning = (now) => ({ planningChanges: (tree, to) => (tree === (to || now) ? [] : ['design.md']) });
const refute = (tree, over) => final('REFUTE', Object.assign({ tree }, over));
const confirm = (tree, over) => final('CONFIRM', Object.assign({ tree }, over));

test('R4.1: a review after an executor run is a new round, also on one commit', () => {
  const events = [PASSED, ran('skeptic'), refute('t1'), ran('executor'), ran('skeptic'), refute('t2', { ref: OTHER })];
  is(next(events, planning('t2')), 'raise final', /refused 2 of 2/);
  // Two reviewers with no executor between them are still one round.
  is(next([PASSED, ran('skeptic'), refute('t1'), ran('skeptic'), refute('t1', { ref: OTHER })], planning('t1')),
    'resume executor final', /1 of 2/);
  const count = (...events) => refusedRounds(events.flat(), 'final', () => true);
  assert.strictEqual(count(final('REFUTE'), back('executor'), final('REFUTE')), 2);
  assert.strictEqual(count(final('REFUTE'), back('executor', 'error'), final('REFUTE')), 1);
});

test('R4.2: at slow, a refusal given before the fix does not split with the confirmation after it', () => {
  const events = [PASSED, ran('skeptic'), refute('t1'), ran('executor'), ran('skeptic'), confirm('t2', { ref: OTHER })];
  const action = next(events, Object.assign(planning('t2'), SLOW));
  is(action, 'spawn skeptic final', /second/);
});

test('R4.2: at slow, a confirmation given before rework is not the second one', () => {
  const events = [PASSED, ran('skeptic'), confirm('t1'), ran('skeptic'), refute('t1', { ref: OTHER }),
    asked('q', SPLIT_ASKED, 'rework-after-split'), ran('executor'), ran('skeptic'), confirm('t2')];
  is(next(events, Object.assign(planning('t2'), SLOW)), 'spawn skeptic final', /second/);
});

test('R4.2: an executor run that changed nothing voids no verdict', () => {
  const events = [PASSED, ran('skeptic'), confirm('t1'), ran('executor'), ran('skeptic'), confirm('t1', { ref: OTHER })];
  is(next(events, Object.assign(planning('t1'), SLOW)), 'finished');
});

test('R4.3: a question replaces an earlier one only when it says so', () => {
  const again = Object.assign(raised('q2', 'a,b'), { replaces: 'q1' });
  is(next([BUILT, raised('q1', 'a,b'), again, answered('q2', 'a')]), 'resume executor evaluator', /question/);
  // The replaced question's answer chooses nothing, even a halt.
  is(next([BUILT, asked('q1', 'halt,b', 'halt'), Object.assign(raised('q2', 'halt,b'), { replaces: 'q1' }),
    answered('q2', 'b')]), 'resume executor evaluator');
  // Two different questions with the same options both keep their answers.
  const same = 'as-recommended,leave-open';
  const action = next([BUILT, raised('q1', same, 'executor'), answered('q1', 'as-recommended'),
    raised('q2', same), answered('q2', 'leave-open')]);
  assert.deepStrictEqual(action.inputs.answers.map((a) => a.escalation_id), ['q1', 'q2']);
});

// ---------- CON-341: the four gaps and the step's values -----------------------

test('dirty: a reviewer due over uncommitted changes is the executor instead', () => {
  const dirty = { tree: { dirty: true, hasCode: true } };
  for (const [gate, events] of [
    ['evaluator', [BUILT, ran('evaluator')]],
    ['final', [PASSED, ran('skeptic')]],
    ['evaluator', [BUILT, ran('evaluator'), evaluator('BLOCKER'), asked('q', 'retry-review,halt', 'retry-review')]],
    ['evaluator', [BUILT, raised('q', 'a', 'evaluator'), ran('evaluator'), answered('q', 'a')]],
  ]) {
    is(next(events, dirty), 'resume executor ' + gate, /uncommitted/);
  }
});

const RECORD = [{ class: 'record', files: ['openspec/changes/x/design.md'] }];
// R's tree is `r`; `changed` is what the worktree holds differently (null: the
// same). Paths under `code/` may not be named by a record finding.
const paths = (changed) => ({
  planningChanges: (tree, to) => (to || !changed ? [] : changed),
  recordProblem: (file) => (file.startsWith('code/') ? 'no' : ''),
  archivedSince: () => false,
});
const LIST = [PASSED, ran('skeptic'), confirm('r', { findings: RECORD })];

test('list: a confirmation with a record finding resumes the executor once, then it is finished', () => {
  const action = next(LIST, paths(null));
  is(action, 'resume executor final', /Fix before merge/);
  assert.deepStrictEqual(action.inputs.fix_before_merge, [REPORT]);
  is(next([LIST, ran('executor')], paths(['design.md'])), 'finished');
  // A pull request: delivery, but not before the list is applied.
  is(next([LIST, { kind: 'pr' }], paths(null)), 'resume executor final', /Fix before merge/);
  assert.strictEqual(next([LIST, ran('executor'), { kind: 'pr' }], paths(['design.md'])).part, 'delivery');
  // The evaluator's list is one of the sources.
  const both = next([BUILT, ran('evaluator'), evaluator('PASS', { findings: RECORD, ref: OTHER }), ran('skeptic'),
    confirm('r')], paths(null));
  assert.deepStrictEqual(both.inputs.fix_before_merge, [OTHER]);
});

test('list: without one, under an auditor, or after an archive, there is no step and no check', () => {
  is(next([PASSED, ran('skeptic'), confirm('r')], paths(null)), 'finished');
  is(next([PASSED, ran('skeptic'), confirm(undefined)], paths(null)), 'finished');
  // Once an executor has returned, an archive does not drop the check.
  is(next([LIST, ran('executor')], Object.assign(paths(['code/a']), { archivedSince: () => true })), 'resume evaluator evaluator');
  is(next([LIST, ran('executor')], Object.assign(paths(['openspec/specs/c/spec.md']), {
    archivedSince: () => true, recordProblem: () => 'no',
  })), 'finished');
  is(next(LIST, Object.assign(paths(null), { archivedSince: () => true })), 'finished');
  assert.strictEqual(next([LIST, spawn('auditor')], paths(null)).part, 'delivery');
});

test('list: an open question, a halt and an agent that has not returned come first', () => {
  is(next([LIST, raised('q', 'a,b')], paths(null)), 'wait');
  is(next([LIST, asked('q', 'halt,b', 'halt')], paths(null)), 'finished');
  is(next([LIST, spawn('executor')], paths(null)), 'wait executor');
});

test('list: an executor\'s answered question goes back to it before the run is finished', () => {
  const asks = (id) => [ran('executor'), raised(id, 'a,b', 'executor'), answered(id, 'a')];
  const events = [LIST, asks('q1')];
  const action = next(events, paths(null));
  is(action, 'resume executor final', /question/);
  assert.deepStrictEqual([action.inputs.answer, action.inputs.escalation_id], [['a'], 'q1']);
  // It asked instead of making the edits, so it is given the list again.
  assert.deepStrictEqual(action.inputs.fix_before_merge, [REPORT]);
  assert.deepStrictEqual(next([events, asks('q2')], paths(null)).inputs.fix_before_merge, [REPORT]);
  is(next([events, ran('executor')], paths(['design.md'])), 'finished');
  assert.strictEqual(check(state([events, ran('executor')], paths(['design.md'])), action.id).done, true);
  // With a pull request open, and with no list at all, the answer still arrives.
  is(next([LIST, { kind: 'pr' }, asks('q1')], paths(null)), 'resume executor final', /question/);
  const bare = [PASSED, ran('skeptic'), confirm('r'), asks('q1')];
  const after = next(bare, paths(null));
  is(after, 'resume executor final', /question/);
  assert.ok(!after.inputs.fix_before_merge);
  // A run that asked nothing after the list is not given it again.
  const later = next([LIST, ran('executor'), asks('q1')], paths(null));
  is(later, 'resume executor final', /question/);
  assert.ok(!later.inputs.fix_before_merge);
  // Halt and the open question stay first.
  is(next([LIST, ran('executor'), raised('q1', 'a,b', 'executor')], paths(null)), 'wait');
  is(next([events, asked('h', 'halt,b', 'halt')], paths(null)), 'finished');
});

test('list: a run that returns nothing or an error does not take the answer', () => {
  const asks = (id) => [ran('executor'), raised(id, 'a,b', 'executor'), answered(id, 'a')];
  const lost = (outcome) => ran('executor', outcome);
  const bare = [PASSED, ran('skeptic'), confirm('r')];
  for (const [events, list, over] of [
    [[LIST, asks('q1'), lost('error')], true, paths(null)],
    [[LIST, asks('q1'), lost('empty')], true, paths(null)],
    [[bare, asks('q1'), lost('error')], false, paths(null)],
    [[LIST, { kind: 'pr' }, asks('q1'), lost('error')], true, paths(null)],
    [[LIST, asks('q1'), lost('empty'), lost('error')], true, paths(null)],
    // Asked twice in a row, and at slow speed with the other confirmation's list.
    [[LIST, asks('q0'), asks('q1'), lost('error')], true, paths(null)],
    [[LIST, ran('skeptic'), confirm('r', { ref: OTHER }), asks('q1'), lost('error')], true,
      Object.assign(paths(null), SLOW)],
  ]) {
    const action = next(events, over);
    is(action, 'resume executor final', /question/);
    assert.deepStrictEqual([action.inputs.answer, action.inputs.escalation_id], [['a'], 'q1']);
    assert.ok(action.inputs.answers.some((a) => a.escalation_id === 'q1'));
    assert.strictEqual(!!action.inputs.fix_before_merge, list);
    // A run with a result then takes it; an answer alone owes no commit.
    const after = [events, ran('executor')];
    // (A part that is not covered has no inputs.)
    assert.strictEqual((next(after, over).inputs || {}).escalation_id, undefined);
    assert.strictEqual(check(state(after, over), action.id).done, true, check(state(after, over), action.id).missing.join(', '));
  }
  is(next([LIST, asks('q1'), lost('error'), ran('executor')], paths(['design.md'])), 'finished');
  // Two questions answered before the run that failed are both handed on again.
  const two = next([LIST, ran('executor'), raised('q1', 'a,b', 'executor'), raised('q2', 'c,d', 'executor'),
    answered('q1', 'a'), answered('q2', 'c'), lost('error')], paths(null));
  assert.deepStrictEqual(two.inputs.answers.map((a) => a.escalation_id), ['q1', 'q2']);
});

test('list: three runs that do not take the answer raise', () => {
  const asks = [ran('executor'), raised('q1', 'a,b', 'executor'), answered('q1', 'a')];
  const failed = [LIST, asks, ran('executor', 'error'), ran('executor', 'empty'), ran('executor', 'error')];
  const action = next(failed, paths(null));
  is(action, 'raise', /3 times after its question/);
  assert.deepStrictEqual(action.inputs.options, ['retry-executor', 'halt']);
  const retried = [failed, asked('t', 'retry-executor,halt', 'retry-executor')];
  const again = next(retried, paths(null));
  is(again, 'resume executor final', /question/);
  assert.strictEqual(again.inputs.escalation_id, 'q1');
  assert.strictEqual(check(state([retried, ran('executor')], paths(['design.md'])), again.id).done, true);
  is(next([failed, asked('t', 'retry-executor,halt', 'halt')], paths(null)), 'finished');
});

test('list: a failed run that edited more than the list still gets the answer, then the reviews', () => {
  const events = [LIST, ran('executor'), raised('q1', 'a,b', 'executor'), answered('q1', 'a'), ran('executor', 'error')];
  const first = next(events, paths(['code/a']));
  is(first, 'resume executor final', /question/);
  assert.ok(!first.inputs.fix_before_merge);
  is(next([events, ran('executor')], paths(['code/a'])), 'resume evaluator evaluator');
  // Before any code: a question asked by the first executor, then a failed run.
  const early = next([ran('executor'), raised('q2', 'a,b', 'executor'), answered('q2', 'a'), ran('executor', 'empty')],
    { tree: { dirty: false, hasCode: false } });
  is(early, 'resume executor evaluator', /question/);
});

test('list: a review that follows the question leaves it behind, and a reviewer keeps its answer', () => {
  const asks = [ran('executor'), raised('q1', 'a,b', 'executor'), answered('q1', 'a')];
  const reviewed = next([BUILT, asks, ran('evaluator'), evaluator('PASS'), ran('executor', 'error')]);
  assert.strictEqual(reviewed.inputs.answer, undefined);
  // An evaluator that asked, was answered and then failed is told again.
  const events = [BUILT, ran('evaluator'), raised('q2', 'a,b', 'evaluator'), answered('q2', 'a'), ran('evaluator', 'error')];
  const action = next(events);
  is(action, 'resume evaluator evaluator');
  assert.deepStrictEqual(action.inputs.answers.map((a) => a.escalation_id), ['q2']);
});

test('done: a list run that failed does not make the next one owe a commit', () => {
  const events = [LIST, ran('executor', 'error')];
  const action = next(events, paths(null));
  assert.strictEqual(check(state([events, ran('executor')], paths(['design.md'])), action.id).done, true);
});

test('list: an executor that returns nothing leaves it due, bounded by three tries', () => {
  is(next([LIST, ran('executor', 'error')], paths(null)), 'resume executor final', /Fix before merge/);
  is(next([LIST, ran('executor', 'empty'), ran('executor', 'error'), ran('executor', 'empty')], paths(null)),
    'raise', /after 3 runs/);
});

test('list: a changed path a record finding may not name sends it back through both reviews', () => {
  const hit = paths(['code/a', 'design.md']);
  is(next([LIST, ran('executor')], hit), 'resume evaluator evaluator');
  // Once the evaluator has passed after that executor, the final review.
  const passed = [LIST, ran('executor'), ran('evaluator'), evaluator('PASS', { tree: 'now' })];
  is(next(passed, hit), 'spawn skeptic final');
  is(next([LIST, ran('executor'), ran('evaluator')], hit), 'resume evaluator evaluator', /without a verdict/);
  is(next([LIST, ran('executor'), ran('evaluator'), ran('evaluator'), ran('evaluator')], hit), 'raise', /3 times/);
});

test('list: lists that keep leading to another review go to the owner', () => {
  const round = [ran('skeptic'), confirm('r', { findings: RECORD }), ran('executor'), ran('evaluator'), evaluator('PASS')];
  const fourth = [PASSED, round, round, round, ran('skeptic'), confirm('r', { findings: RECORD })];
  const action = next(fourth, paths(null));
  is(action, 'raise', /3 confirmations each led to another review/);
  is(next([fourth, asked('q', 'retry-executor,halt', 'retry-executor')], paths(null)), 'resume executor final');
});

// CON-352: a confirmation that does not count is no confirmation here either.
test('list: at slow, an unclean confirmation is not the other one that makes it due', () => {
  const events = [PASSED, ran('skeptic'), confirm('r', { clean: false, dirty: 'src/a.js' }), ran('skeptic'),
    confirm('r', { findings: RECORD, ref: OTHER })];
  is(next(events, Object.assign(paths(null), SLOW)), 'spawn skeptic final', /second/);
});

test('list: an unclean confirmation\'s list does not count towards the lists that led to another review', () => {
  const round = [ran('skeptic'), confirm('r', { findings: RECORD, clean: false, dirty: 'src/a.js' }), ran('executor'),
    ran('evaluator'), evaluator('PASS')];
  const fourth = [PASSED, round, round, round, ran('skeptic'), confirm('r', { findings: RECORD, ref: OTHER })];
  is(next(fourth, paths(null)), 'resume executor final', /Fix before merge list/);
});

test('list: at slow, on the first confirmation only, a stray edit is a review', () => {
  const two = [PASSED, ran('skeptic'), confirm('r', { findings: RECORD }), ran('skeptic'), confirm('r', { ref: OTHER })];
  const action = next(two, Object.assign(paths(null), SLOW));
  is(action, 'resume executor final', /Fix before merge/);
  assert.deepStrictEqual(action.inputs.fix_before_merge, [REPORT]);
  is(next([two, ran('executor')], Object.assign(paths(['code/a']), SLOW)), 'resume evaluator evaluator');
  is(next([two, ran('executor')], Object.assign(paths(['design.md']), SLOW)), 'finished');
  // A split the owner let pass applies no list.
  const split = [PASSED, ran('skeptic'), confirm('r', { findings: RECORD }), ran('skeptic'), refute('r', { ref: OTHER }),
    asked('q', SPLIT_ASKED, 'proceed-to-delivery')];
  is(next(split, Object.assign(paths(null), SLOW)), 'finished');
});

test('list: what cannot be told is reviewed once, then raised', () => {
  const lost = Object.assign(paths(null), { planningChanges: () => null });
  is(next([LIST, ran('executor')], lost), 'resume evaluator evaluator');
  const again = [LIST, ran('executor'), ran('evaluator'), evaluator('PASS'), ran('skeptic'),
    confirm('r2', { findings: RECORD, ref: OTHER }), ran('executor')];
  const action = next(again, lost);
  is(action, 'raise', /cannot be told/);
  assert.deepStrictEqual(action.inputs.options, ['retry-problem', 'halt']);
  is(next([again, asked('q', 'retry-problem,halt', 'retry-problem')], lost), 'resume evaluator evaluator');
  is(next([again, asked('q', 'retry-problem,halt', 'retry-problem'), ran('evaluator'), evaluator('PASS')], lost),
    'spawn skeptic final');
});

// CON-352: a planning document git cannot read answers false. Each reader of
// `planningChanges` takes the side that accepts nothing.
const UNREAD = { planningChanges: () => false };

test('unread: a verdict before an executor run counts as changed', () => {
  // The paired confirmations (the other one of a list too).
  const two = [PASSED, ran('skeptic'), confirm('t1'), ran('executor'), ran('skeptic'), confirm('t1', { ref: OTHER })];
  is(next(two, Object.assign({}, UNREAD, SLOW)), 'spawn skeptic final', /second/);
  // A refusal the executor answered is reviewed again, not sent back.
  is(next([PASSED, ran('skeptic'), refute('t1'), ran('executor')], UNREAD), 'spawn skeptic final');
  // A refusal that used up the rounds no longer stands over documents that may
  // have changed.
  const spent = [PASSED, ran('skeptic'), refute('t1'), ran('executor'), ran('skeptic'), refute('t1', { ref: OTHER }),
    ran('executor')];
  is(next(spent, planning('t1')), 'raise final', /refused 2 of 2/);
  is(next(spent, UNREAD), 'spawn skeptic final');
});

test('unread: after a list it is a hit, reviewed once and then raised', () => {
  const lost = Object.assign(paths(null), UNREAD);
  is(next([LIST, ran('executor')], lost), 'resume evaluator evaluator');
  const again = [LIST, ran('executor'), ran('evaluator'), evaluator('PASS'), ran('skeptic'),
    confirm('r2', { findings: RECORD, ref: OTHER }), ran('executor')];
  is(next(again, lost), 'raise', /cannot be told/);
});

test('unread: done takes no document fix it cannot see', () => {
  const before = [PASSED, ran('skeptic'), refute('t1')];
  const action = next(before, planning('t1'));
  assert.deepStrictEqual(check(state([before, ran('executor')], UNREAD), action.id).missing, ['a new commit']);
});

test('planning: a refusal fixed only in the documents is reviewed again, by the gate it is due at', () => {
  const fixed = [PASSED, ran('skeptic'), refute('t1'), ran('executor')];
  is(next(fixed, planning('t2')), 'spawn skeptic final');
  is(next(fixed, planning('t1')), 'resume executor final', /no code changed/);
  is(next([BUILT, ran('evaluator'), evaluator('FAIL', { tree: 't1' }), ran('executor')], planning('t2')),
    'resume evaluator evaluator');
  // With no executor back since, the refusal goes to the executor.
  is(next([PASSED, ran('skeptic'), refute('t1')], planning('t2')), 'resume executor final', /refused/);
  // `done` takes what `next` accepts.
  const before = [PASSED, ran('skeptic'), refute('t1')];
  const action = next(before, planning('t1'));
  assert.strictEqual(check(state([before, ran('executor')], planning('t2')), action.id).done, true);
  assert.deepStrictEqual(check(state([before, ran('executor')], planning('t1')), action.id).missing, ['a new commit']);
});

test('values: every covered answer carries the counts, a spawn what its role needs', () => {
  const given = { ports: { dev_port: '5001', backend_port: '8001' }, debugAttempts: 2, cleanWorktree: true };
  const counts = (a) => [a.inputs.eval_cycles, a.inputs.executor_runs];
  const nothing = { tree: { dirty: false, hasCode: false } };
  assert.deepStrictEqual(counts(next([], nothing)), [0, 1]);
  assert.deepStrictEqual(counts(next([spawn('executor')])), [0, 1]);
  assert.deepStrictEqual(counts(next(FAILED)), [1, 2]);
  assert.strictEqual(next([], Object.assign({}, nothing, given)).inputs.debug_attempts, 2);
  const first = next(BUILT, given).inputs;
  assert.deepStrictEqual([first.last_round, first.clean_worktree, first.dev_port, first.backend_port],
    [false, true, '5001', '8001']);
  const fixed = [BUILT, ran('evaluator'), evaluator('FAIL', { head_sha: OLD }), ran('executor')];
  assert.strictEqual(next(fixed, given).inputs.last_round, true);
  const skeptic = next(PASSED, given).inputs;
  assert.deepStrictEqual([skeptic.round, skeptic.dev_port], [1, '5001']);
  is(next(BUILT, { ports: { dev_port: '1;x', backend_port: '2' } }), 'raise', /unsafe value in dev_port/);
});
