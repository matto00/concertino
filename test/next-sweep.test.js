'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { decide } = require('../lib/next/decide');
const { check } = require('../lib/next/done');
const { gateStatus, badCommit, passSha } = require('../lib/next/facts');
const { reportProblem } = require('../core/scripts/lib/gate-verdicts.cjs');
const { inferOwner } = require('../lib/next/replay');
const { SHAPES } = require('../lib/next/safe');
const { withoutRepeats } = require('../core/scripts/lib/verdict-repeats.cjs');
const { mkTmpDir } = require('./support/tmp');

// CON-331: a sweep of `decide` over made-up runs. A small model of a run (its
// log, its commits, its tree) is driven two ways, and every state reached is
// held to the invariants below.
//
//   arbitrary  every sequence, up to a length, of things that may be recorded
//              whether or not `next` asked for them
//   following  every outcome of doing what `next` says, with a few of the
//              above thrown in between
//
// Invariants, in every state:
//   answer    `decide` does not throw, gives a well-formed action or says the
//             part is not covered, and says the same again
//   order     the final review is only run on code the evaluator passed
//   finished  building and review are only called done on a clean tree whose
//             code the evaluator passed and whose final gate passed
//   budget    a refusal that used up the rounds does not send the executor
//   report    the only report handed on is one in the run's record
//   evidence  `done` does not accept an action nothing has happened for
//   raise     each option of a raise leads somewhere else (`retry-problem` on
//             a problem outside the log excepted: the fix is outside too)
// And progress: whatever each agent keeps doing, following `next` ends in a
// question (`next`'s own or an agent's), `finished` or "not covered" in a
// bounded number of steps.
//
// What it leaves out: git itself and check-gate-verdicts.sh (a commit is stale
// when the model's code differs from it, unreadable when the model never made
// it); spec and openspec-only changes; worktree and record problems (see
// next-safe.test.js); hostile values; several repositories; the design gate
// failing; the answers of the form hook; multi-question answers; agent ids that
// are wrong or missing; sequences longer than the depths below. An answer by a
// person stands for the owner's verified form answer (CON-339), whose
// verification next-owner.test.js drives.

const dir = fs.realpathSync(mkTmpDir('next-sweep-'));
const REPORT = path.join(dir, 'report.md');
fs.writeFileSync(REPORT, 'stand-in\n');
const DIRS = [dir];
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// NEXT_SWEEP_DEEPER=1 takes both sweeps one or two steps further: minutes, not
// seconds, for use by hand after a change to the rules.
const DEEPER = process.env.NEXT_SWEEP_DEEPER ? 1 : 0;
const LIMITS = { evaluator: 2, final: 2 };
const CONFIGS = [{ secondReview: false }, { secondReview: true }];

// ---------- the model ---------------------------------------------------------
const sha = (n) => n.toString(16).padStart(12, '0') + 'a'.repeat(28);
const UNKNOWN = 'f'.repeat(40);
// A file there is, but not in the run's record.
const OUTSIDE = __filename;

// commits[n] is the code version of commit n; head is the last one.
const begin = () => add({ events: [], commits: [0], dirty: false }, [
  { kind: 'run.start' }, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: REPORT, clean: true },
]);
// Events are far enough apart in time never to count as a repeated emit.
function add(world, events, over) {
  const n = world.events.length;
  return Object.assign({}, world, over, {
    events: world.events.concat(events.map((e, i) => Object.assign({ t: (n + i) * 1000000 }, e))),
  });
}
const head = (w) => sha(w.commits.length - 1);
const code = (w) => w.commits[w.commits.length - 1];
const commit = (w) => w.commits.concat(code(w) + 1);
// The planning documents, and a change to a file a record finding may not name.
const treeOf = (w) => 't' + (w.docs || 0) + '.' + (w.stray || 0);
const LIST = [{ class: 'record', files: ['design.md'] }];

const reports = new Map();
const hasReport = (ev) => {
  if (!reports.has(ev.ref)) reports.set(ev.ref, !reportProblem(ev.ref, DIRS));
  return reports.get(ev.ref);
};

// The state facts.gather would build for this world.
function stateOf(world, config) {
  const events = world.events;
  const commitOf = (s) => {
    const n = parseInt(String(s).slice(0, 12), 16);
    return n < world.commits.length && s === sha(n) ? world.commits[n] : null;
  };
  const owner = inferOwner(events, gateStatus(events, DIRS));
  const base = {
    ticket: 'CON-1', events, gates: owner.gates, ownerCleared: owner.ownerCleared,covered: { evaluator: false, final: false },
    tree: { dirty: false, hasCode: false }, limits: { evaluator: 0, final: 0 }, secondReview: false, models: {},
    head: '', worktree: '', branch: '', changedSince: () => null, isBehind: () => false, hasReport, problem: null,
  };
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
  if (start === -1 || events.slice(start).some((e) => e.kind === 'run.end')) return base;
  const state = Object.assign(base, {
    planningChanges: (tree, to) => {
      const read = (t) => /^t(\d+)\.(\d+)$/.exec(String(t || ''));
      const a = read(tree);
      const b = read(to === undefined ? treeOf(world) : to);
      if (!a || !b) return null;
      return [a[1] !== b[1] ? 'design.md' : null, a[2] !== b[2] ? 'code/stray' : null].filter(Boolean);
    },
    recordProblem: (file) => (file.startsWith('code/') ? 'no' : ''),
    head: head(world), worktree: '/w/x', branch: 'b', limits: LIMITS, secondReview: config.secondReview,
    tree: { dirty: world.dirty, hasCode: code(world) > 0 },
    changedSince: (s) => (commitOf(s) === null ? null : commitOf(s) !== code(world)),
    isBehind: (s) => world.commits.some((c, n) => sha(n).startsWith(s)),
  });
  // As in facts: a verdict naming no commit id stops everything; the gate script
  // is asked only once the evaluator gate is good, and the final review covers
  // nothing until both gates are.
  const bad = badCommit(events);
  if (bad) return Object.assign(state, { problem: 'a ' + bad + ' verdict of this run names no commit id' });
  const cleared = (g) => state.gates[g] === 'ok' || state.gates[g] === 'override';
  const overrides = state.gates.evaluator === 'override' || state.gates.final === 'override';
  if (state.gates.evaluator === 'ok' || overrides) {
    const covers = (...review) => commitOf(passSha(events, ...review)) === code(world);
    state.covered.evaluator = cleared('evaluator') && covers('evaluator');
    if (cleared('final')) state.covered.final = covers('skeptic', 'final');
  }
  return state;
}

// ---------- what can happen ---------------------------------------------------
const spawn = (role, extra) => Object.assign({ kind: 'agent.spawn', agent: role, agent_id: role + '-1' },
  role === 'skeptic' ? { gate: 'final' } : {}, extra);
const back = (role, outcome) => ({ kind: 'agent.return', role: 'orchestrator', agent: role, agent_id: role + '-1', outcome: outcome || 'finished' });
const verdict = (role, value, commitSha, ref) => Object.assign(
  { kind: 'verdict', role, verdict: value, head_sha: commitSha, ref: ref === undefined ? REPORT : ref, clean: true },
  role === 'skeptic' ? { gate: 'final' } : {});
const question = (w, role, options) => ({ kind: 'escalation.raised', role, escalation_id: 'q' + w.events.length, options });
const answer = (raised, value, source) => ({ kind: 'escalation.answered', escalation_id: raised.escalation_id, answer: value, answer_source: source || 'human' });

const EXECUTOR = {
  commit: (w) => add(w, [back('executor')], { commits: commit(w), dirty: false }),
  nothing: (w) => add(w, [back('executor')]),
  dirty: (w) => add(w, [back('executor')], { dirty: true }),
  error: (w) => add(w, [back('executor', 'error')]),
  documents: (w) => add(w, [back('executor')], { docs: (w.docs || 0) + 1 }),
  stray: (w) => add(w, [back('executor')], { stray: (w.stray || 0) + 1 }),
  asks: (w) => add(w, [question(w, 'executor', 'a,b'), back('executor')]),
};
const reviewer = (role, pass, refuse) => {
  const says = (value, commitSha, ref, extra) => (w) => add(w, [
    Object.assign(verdict(role, value, commitSha === undefined ? head(w) : commitSha, ref), { tree: treeOf(w) }, extra),
    back(role)]);
  return {
    pass: says(pass),
    passList: says(pass, undefined, undefined, { findings: LIST }),
    refuse: says(refuse),
    silent: (w) => add(w, [back(role)]),
    noReport: says(pass, undefined, ''),
    refuseNoReport: says(refuse, undefined, ''),
    outsidePass: says(pass, undefined, OUTSIDE),
    outsideRefuse: says(refuse, undefined, OUTSIDE),
    unreadable: says(pass, UNKNOWN),
    refuseUnreadable: says(refuse, UNKNOWN),
    noCommit: says(pass, ''),
    olderCommit: (w) => add(w, [verdict(role, pass, sha(Math.max(0, w.commits.length - 2))), back(role)]),
    blocker: says('BLOCKER'),
    asks: (w) => add(w, [question(w, role, 'a,b'), back(role)]),
  };
};
const OUTCOMES = {
  executor: EXECUTOR,
  evaluator: reviewer('evaluator', 'PASS', 'FAIL'),
  skeptic: reviewer('skeptic', 'CONFIRM', 'REFUTE'),
};

const lastOpen = (events) => events.filter((e) => e.kind === 'escalation.raised'
  && !events.some((a) => a.kind === 'escalation.answered' && a.escalation_id === e.escalation_id)).pop();

// Everything that doing `action` can lead to, as [label, world].
function follow(w, action) {
  if (action.action === 'spawn' || action.action === 'resume') {
    const spawned = add(w, [spawn(action.role, action.action === 'resume' ? { kind: 'agent.resume' } : {})]);
    return Object.entries(OUTCOMES[action.role]).map(([name, run]) => [action.role + ' ' + name, run(spawned)]);
  }
  if (action.action === 'raise') {
    const raised = Object.assign(question(w, 'orchestrator', action.inputs.options.join(',')), action.gate ? { gate: action.gate } : {});
    return action.inputs.options.map((o) => ['asked, answered ' + o, add(w, [raised, answer(raised, o)])])
      .concat([['asked', add(w, [raised])]]);
  }
  if (action.action === 'run') {
    return [['granted', add(w, [{ kind: 'budget.grant', gate: action.gate, rounds: 1 }])]];
  }
  if (action.action === 'wait' && action.inputs.for === 'answer') {
    const raised = lastOpen(w.events);
    return String(raised.options).split(',').map((o) => ['answered ' + o, add(w, [answer(raised, o)])]);
  }
  if (action.action === 'wait') return [['returned', add(w, [back(action.role)])]];
  return [];
}

// What may be recorded whether or not `next` asked for it.
const ANY = {
  'executor run, commit': (w) => EXECUTOR.commit(add(w, [spawn('executor')])),
  'executor run, nothing': (w) => EXECUTOR.nothing(add(w, [spawn('executor')])),
  'executor run, asks': (w) => EXECUTOR.asks(add(w, [spawn('executor')])),
  'executor out': (w) => add(w, [spawn('executor')]),
  'commit by hand': (w) => add(w, [], { commits: commit(w) }),
  'tree dirtied': (w) => add(w, [], { dirty: true }),
  'evaluator PASS': (w) => add(w, [verdict('evaluator', 'PASS', head(w))]),
  'evaluator FAIL': (w) => add(w, [verdict('evaluator', 'FAIL', head(w))]),
  'evaluator PASS unreadable': (w) => add(w, [verdict('evaluator', 'PASS', UNKNOWN)]),
  'evaluator PASS of HEAD by name': (w) => add(w, [verdict('evaluator', 'PASS', 'HEAD')]),
  'evaluator run, silent': (w) => OUTCOMES.evaluator.silent(add(w, [spawn('evaluator')])),
  'evaluator FAIL no report': (w) => add(w, [verdict('evaluator', 'FAIL', head(w), '')]),
  'evaluator PASS outside the record': (w) => add(w, [verdict('evaluator', 'PASS', head(w), OUTSIDE)]),
  'final CONFIRM': (w) => add(w, [verdict('skeptic', 'CONFIRM', head(w))]),
  'final REFUTE': (w) => add(w, [verdict('skeptic', 'REFUTE', head(w))]),
  'final CONFIRM with a list': (w) => add(w, [Object.assign(verdict('skeptic', 'CONFIRM', head(w)),
    { tree: treeOf(w), findings: LIST })]),
  'documents edited': (w) => add(w, [], { docs: (w.docs || 0) + 1 }),
  'executor run, documents': (w) => EXECUTOR.documents(add(w, [spawn('executor')])),
  'executor run, stray edit': (w) => EXECUTOR.stray(add(w, [spawn('executor')])),
  'final CONFIRM no report': (w) => add(w, [verdict('skeptic', 'CONFIRM', head(w), '')]),
  'final run, silent': (w) => OUTCOMES.skeptic.silent(add(w, [spawn('skeptic')])),
  'final run, asks, answered': (w) => {
    const asked = OUTCOMES.skeptic.asks(add(w, [spawn('skeptic')]));
    return add(asked, [answer(lastOpen(asked.events), 'a')]);
  },
  'verdict repeated': (w) => {
    const last = w.events.filter((e) => e.kind === 'verdict').pop();
    return Object.assign({}, w, { events: w.events.concat([Object.assign({}, last, { t: last.t + 1 })]) });
  },
  'other question, answered': (w) => {
    const raised = question(w, 'orchestrator', 'a,b');
    return add(w, [raised, answer(raised, 'a')]);
  },
  'driver answers the last question': (w) => {
    const raised = lastOpen(w.events);
    return raised ? add(w, [answer(raised, String(raised.options).split(',')[0], 'driver')]) : null;
  },
  'design confirmed again': (w) => add(w, [{ kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: REPORT, clean: true }]),
  'pr': (w) => add(w, [{ kind: 'pr' }]),
  'run ended': (w) => add(w, [{ kind: 'run.end', status: 'halted' }]),
  'run restarted': (w) => add(w, [{ kind: 'run.start' }, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: REPORT, clean: true }]),
};

// ---------- the invariants ----------------------------------------------------
const found = new Map();
let states = 0;

function report(invariant, action, trace, detail) {
  const key = invariant + ': ' + String((action && (action.why || action.action)) || '').replace(/[0-9a-f]{6,}|\d+/g, 'N')
    + (detail ? ' [' + detail + ']' : '');
  const seen = found.get(key);
  if (!seen || seen.length > trace.length) found.set(key, trace);
}

const shape = (a) => [a.covered, a.part || '', a.action || '', a.role || '', a.gate || '', String(a.why || '').replace(/\d+/g, 'N')].join('|');

function ask(world, config, trace) {
  try {
    const state = stateOf(world, config);
    return { state, action: decide(state) };
  } catch (error) {
    report('answer', { why: error.message }, trace);
    return null;
  }
}

function hold(world, config, trace) {
  const got = ask(world, config, trace);
  if (!got) return null;
  const { state, action } = got;
  states++;
  if (!action.covered) return got;
  const bad = (invariant, detail) => report(invariant, action, trace, detail);
  if (!['spawn', 'resume', 'run', 'raise', 'wait', 'write', 'finished'].includes(action.action) || !SHAPES.action_id.test(action.id)) bad('answer', 'malformed');
  if (states % 7 === 0 && JSON.stringify(decide(state)) !== JSON.stringify(action)) bad('answer', 'differs when asked again');

  const reviewed = ['ok', 'override'].includes(state.gates.evaluator) && state.covered.evaluator;
  const runs = action.action === 'spawn' || action.action === 'resume';
  if (runs && action.role === 'skeptic' && !reviewed) bad('order');
  if (runs && action.role !== 'executor' && state.tree.dirty) bad('dirty');
  if ([].concat(action.inputs.report || []).some((r) => r !== REPORT)) bad('report');
  if (action.action === 'finished' && !action.inputs.status && state.head) {
    const passed = ['ok', 'override'].includes(state.gates.final) && state.covered.final;
    if (!reviewed || !passed || state.tree.dirty) bad('finished');
  }
  const rounds = /review refused \((\d+) of (\d+) rounds\)/.exec(action.why);
  if (runs && action.role === 'executor' && rounds && Number(rounds[1]) >= Number(rounds[2])) bad('budget');
  if (runs && action.role === 'executor' && overBudget(state)) bad('budget', 'counted from the log');
  if (action.action !== 'finished' && check(state, action.id).done) bad('evidence', action.action);
  if (action.action === 'raise') {
    for (const [label, next] of follow(world, action)) {
      if (label === 'asked') continue;
      const option = label.slice('asked, answered '.length);
      if (option === 'retry-problem' && state.problem) continue;
      const then = ask(next, config, trace.concat(label));
      if (!then) continue;
      if (shape(then.action) === shape(action)) bad('raise', 'the same raise after ' + option);
      // An answer about a spent budget is acted on as what it says.
      if (/refused \d+ of \d+ rounds/.test(action.why)) {
        const told = then.action;
        if (option.startsWith('extend-') && told.action !== 'run') bad('raise', option + ' records no grant');
        // Uncommitted work is another matter: someone has to commit it.
        // So is a list a confirmation still has: it is applied, not reviewed.
        if (option.startsWith('proceed-') && told.role === 'executor' && !state.tree.dirty && !told.inputs.fix_before_merge) {
          bad('raise', option + ' sends the executor');
        }
      }
    }
  }
  return got;
}

// A refusal that is still the last word, over the budget, with no change since:
// no executor may be sent for it, whether or not one ran without changing
// anything. Counted here apart from `decide`.
function overBudget(state) {
  const events = withoutRepeats(state.events);
  const last = events.map((e) => e.kind === 'verdict' && !(e.role === 'skeptic' && e.gate === 'design')).lastIndexOf(true);
  if (last === -1 || !['FAIL', 'REFUTE'].includes(events[last].verdict)) return false;
  if (state.changedSince(events[last].head_sha) !== false || !state.hasReport(events[last])) return false;
  // Anything else since (a question, a plan, a restart) is another reason.
  if (events.slice(last + 1).some((e) => !(e.kind === 'agent.return' || /^agent\.(spawn|resume)$/.test(e.kind)
    // A plan confirmed again does not buy a round.
    || (e.kind === 'verdict' && e.gate === 'design' && e.verdict === 'CONFIRM')))) return false;
  const { role, verdict: value } = events[last];
  // A fix in the documents alone is a change too.
  if ((state.planningChanges(events[last].tree) || []).length
    && events.slice(last + 1).some((e) => e.kind === 'agent.return' && e.agent === 'executor' && e.outcome !== 'error')) return false;
  // Two final refusals of one commit with no executor back between them are one round.
  let executed = 0;
  const refusals = [];
  for (const e of events) {
    if (e.kind === 'agent.return' && e.agent === 'executor' && e.outcome !== 'error') executed++;
    else if (e.kind === 'verdict' && e.role === role && e.verdict === value && state.hasReport(e)) {
      refusals.push(e.head_sha + ' ' + executed);
    }
  }
  const used = role === 'evaluator' ? refusals.length : new Set(refusals).size;
  const gate = role === 'evaluator' ? 'evaluator' : 'final';
  const granted = events.filter((e) => e.kind === 'budget.grant' && e.gate === gate).length;
  return used >= state.limits[gate] + granted && !events.some((e) => e.kind === 'run.end');
}

// ---------- the sweeps --------------------------------------------------------
// Where a run can stand when the sweeps start: at the beginning, and after code.
const STARTS = {
  'design passed': begin,
  'code committed': () => ANY['executor run, commit'](begin()),
  'evaluator passed': () => ANY['evaluator PASS'](ANY['executor run, commit'](begin())),
};

function arbitrary(world, config, depth, trace) {
  hold(world, config, trace);
  if (depth === 0) return;
  for (const [label, step] of Object.entries(ANY)) {
    const next = step(world);
    if (next) arbitrary(next, config, depth - 1, trace.concat(label));
  }
}

// Thrown in between steps of the following sweep.
const BETWEEN = ['commit by hand', 'tree dirtied', 'final CONFIRM', 'final REFUTE', 'evaluator FAIL', 'other question, answered',
  'driver answers the last question', 'design confirmed again', 'pr', 'run restarted', 'verdict repeated'];
// The outcomes that lead to new ground; the rest are tried once per state.
const DEEP = /(commit|nothing|documents|stray|pass|passList|refuse|silent)$|answered|granted|returned/;

function following(world, config, depth, extra, trace) {
  const got = hold(world, config, trace);
  if (!got || depth === 0) return;
  if (got.action.covered) {
    for (const [label, next] of follow(world, got.action)) {
      if (DEEP.test(label)) following(next, config, depth - 1, extra, trace.concat(label));
      else hold(next, config, trace.concat(label));
    }
  }
  if (extra === 0) return;
  for (const label of BETWEEN) {
    const next = ANY[label](world);
    if (next) following(next, config, depth - 1, extra - 1, trace.concat(label));
  }
}

// One habit per agent, kept for ever. The run ends, for this purpose, at the
// first question to the owner, whether `next`'s or an agent's.
function progress(config, habits, start) {
  let world = STARTS[start]();
  const trace = [start];
  for (let step = 0; step < 40; step++) {
    const got = ask(world, config, trace);
    if (!got || !got.action.covered) return;
    const { action } = got;
    if (action.action === 'raise' || action.action === 'finished') return;
    if (action.action === 'wait' && action.inputs.for === 'answer') return;
    const options = follow(world, action);
    const habit = action.role && (action.action === 'spawn' || action.action === 'resume') ? action.role + ' ' + habits[action.role] : null;
    const taken = (habit && options.find(([label]) => label === habit))
      || options.find(([label]) => !label.endsWith('halt'));
    if (!taken) return;
    world = taken[1];
    trace.push(taken[0]);
  }
  const habit = Object.entries(habits).map((h) => h.join(' ')).join(', ');
  report('progress', { why: 'no question and no end after 40 steps' }, trace.slice(0, 14), habit);
}

const told = () => [...found].map(([key, trace]) => key + '\n    after: ' + trace.join(' > ')).join('\n');

for (const config of CONFIGS) {
  const name = config.secondReview ? 'two final reviews' : 'one final review';

  test('sweep, arbitrary records, ' + name, () => {
    found.clear();
    for (const [start, world] of Object.entries(STARTS)) arbitrary(world(), config, 3 + DEEPER, [start]);
    assert.strictEqual(found.size, 0, found.size + ' kinds of violation\n' + told());
  });

  test('sweep, following next, ' + name, () => {
    found.clear();
    for (const [start, world] of Object.entries(STARTS)) following(world(), config, 5 + DEEPER, 1 + DEEPER, [start]);
    assert.strictEqual(found.size, 0, found.size + ' kinds of violation\n' + told());
  });

  test('sweep, progress, ' + name, () => {
    found.clear();
    for (const start of Object.keys(STARTS)) {
      for (const executor of Object.keys(OUTCOMES.executor)) {
        for (const evaluator of Object.keys(OUTCOMES.evaluator)) {
          for (const skeptic of Object.keys(OUTCOMES.skeptic)) progress(config, { executor, evaluator, skeptic }, start);
        }
      }
    }
    assert.strictEqual(found.size, 0, found.size + ' kinds of violation\n' + told());
  });
}

test('sweep reached a fair number of states', () => {
  assert.ok(states > 20000, String(states));
});
