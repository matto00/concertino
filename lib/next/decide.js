'use strict';

// `concertino next`, the decision: one pure function from a run's state to the
// one thing to do now, from setup to the last review. It reads no file and
// writes nothing; lib/next/facts.js builds the state. Setup and planning are
// lib/next/plan.js (CON-343), asked before the building rules below.
//
//   events        the run's log, in order
//   gates         { design, evaluator, final }: the gate-verdict module's status
//                 of each, 'ok' | 'override' | 'fail' | 'missing'
//   covered       { evaluator, final }: does that gate's passing verdict, or the
//                 owner's override of it, still cover the code at HEAD?
//   ownerCleared  (events, index of a verdict, gate) => the gate check's answer
//                 to "did the owner clear this", { sha, raise }, or null
//   changedSince  (sha) => has code changed since that commit? null when the
//                 commit cannot be read
//   hasReport     (verdict event) => does it name a report that exists?
//   tree          { dirty, hasCode }: uncommitted changes a reviewer may not be
//                 sent over; any code committed
//   planningChanges (tree[, to]) => the planning documents that differ between a
//                 verdict's tree and the worktree (or tree `to`), null when the
//                 trees cannot be listed, false when a document cannot be read
//   recordProblem (path) => '' when a `record` finding may name it, else why not
//   archivedSince (tree) => was the change folder archived since that tree?
//   ports, debugAttempts, cleanWorktree  values a role is handed
//   limits        { design, evaluator, final }: configured rounds, before any
//                 grant
//   secondReview  a second independent final review is required (slow speed)
//   problem       what could not be established, or null
//   uncheckedFixes  ids of carried plan fixes (CON-370) the latest evaluator
//                 verdict does not record as checked
//   premise, premisePath, changeDir, planned, triage
//                 the records of setup and planning (plan.js)
//   head, worktree, branch, models, ticket
//
// An answer chooses only what its own question offered. A question a sub-agent
// raised goes back to that sub-agent; the tokens below are read only from
// questions the orchestrator raised.

const { joinAgents } = require('../../core/scripts/lib/run-facts.cjs');
const { withoutRepeats } = require('../../core/scripts/lib/verdict-repeats.cjs');
const verdicts = require('./verdicts');
const plan = require('./plan');
const answers = require('./answers');
const { SHAPES, absent, safe, emitCommand, plain } = require('./safe');

// How often the same step runs before the owner is asked (two repeats).
const TRIES = 3;
const EXTEND = { evaluator: 'extend-evaluator-gate', final: 'extend-final-gate' };
const BUDGET_OPTIONS = {
  evaluator: ['proceed-past-evaluation', 'extend-evaluator-gate', 'halt'],
  final: ['proceed-to-delivery', 'extend-final-gate', 'halt'],
};
// The options that pass a refused review: only the owner's verified answer does.
const PASSES = { evaluator: 'proceed-past-evaluation', final: 'proceed-to-delivery' };
const STALE_OVERRIDE = 'the owner\'s override does not cover HEAD, so the review runs again';
const LET_PASS = 'the owner let the evaluator refusal pass';
const SPLIT_OPTIONS = ['proceed-to-delivery', 'rework-after-split', 'halt'];
const PROBLEM_OPTIONS = ['retry-problem', 'halt'];
// Follow-up triage is delivery's: its questions are not the executor's.
const FOLLOW_UP = 'fold-in';

const lastIndex = (list, test) => {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i], i)) return i;
  return -1;
};

// The agents out or back since the run started, a skeptic's with its gate. A
// spawn that states no gate takes it from the verdict that follows it, and
// without one is the final review once the design gate is passed.
function agentSteps(events, start, designPassed) {
  const at = new Map(events.map((e, i) => [e, i]));
  return joinAgents(events).map((slot) => {
    const i = at.get(slot.event);
    let gate = slot.event.gate || null;
    if (slot.agent === 'skeptic' && !gate) {
      const verdict = events.find((e, j) => j > i && e.kind === 'verdict' && e.role === 'skeptic');
      gate = verdict && verdict.gate ? verdict.gate : (designPassed ? 'final' : 'design');
    }
    if (slot.agent === 'evaluator') gate = 'evaluator';
    return Object.assign({}, slot, { at: i, gate });
  }).filter((s) => s.at > start);
}

function decide(state) {
  const raw = state.events;
  const events = withoutRepeats(raw);
  const position = (ev) => raw.indexOf(ev) + 1;
  const head = state.head || '';
  let anchor = 0;
  let answered = [];
  // Budgets are counted over the delivery, so a restarted run gets no new one.
  const delivered = lastIndex(events, (e) => e.kind === 'run.end' && e.status === 'delivered');
  const window = events.slice(delivered + 1);
  const isExecutorRun = (e) => (e.kind === 'agent.spawn' || e.kind === 'agent.resume') && e.agent === 'executor';

  // The values the orchestrator puts on its events and hands to a role, as they
  // are once the action starts.
  const carried = (action, role, gate) => {
    const starts = action === 'spawn' || action === 'resume';
    const given = {
      eval_cycles: window.filter((e) => verdicts.gateOf(e) === 'evaluator' && verdicts.read(e).refused
        && state.hasReport(e)).length,
      executor_runs: window.filter(isExecutorRun).length + (starts && role === 'executor' ? 1 : 0),
    };
    // The design reviewer is handed no round and no ports.
    if (!starts || gate === 'design') return given;
    const ports = state.ports || {};
    if (role === 'executor') return Object.assign(given, { debug_attempts: state.debugAttempts });
    if (role === 'evaluator') {
      const { used, limit } = roundsOf('evaluator');
      return Object.assign(given, { last_round: used + 1 >= limit, clean_worktree: !!state.cleanWorktree }, ports);
    }
    return Object.assign(given, { round: roundsOf('final').used + 1 }, ports);
  };

  const build = (action, role, gate, why, inputs, doneWhen) => {
    const given = Object.assign({ worktree: state.worktree || null, branch: state.branch || null, head: head || null },
      answered.length ? { answers: answered } : {}, carried(action, role, gate), inputs);
    // A caller puts these into commands, so each is held to its shape.
    const bad = Object.keys(given).filter((k) => SHAPES[k] && !absent(given[k]) && !(k === 'report'
      || k === 'fix_before_merge' ? [].concat(given[k]).every((v) => safe(k, v)) : safe(k, given[k])));
    if ((given.answers || []).some((a) => !absent(a.escalation_id) && !safe('escalation_id', a.escalation_id))) bad.push('answers');
    if ((given.questions || []).some((id) => !safe('escalation_id', id))) bad.push('questions');
    // A spawn's gate is a log value too.
    if (gate && !safe('gate', gate)) bad.push('gate');
    if (bad.length && action !== 'raise') return raise(unsafeValue(bad.join(', ')), PROBLEM_OPTIONS);
    for (const k of bad) delete given[k];
    if (bad.length) given.unsafe_fields = bad;
    // A raise's id carries its options, so `done` can ask for those.
    const id = [action, role || '-', action === 'raise' ? inputs.options.join('+') : gate || '-', anchor,
      safe('head', head) ? head.slice(0, 12) : '-'].join('.');
    // Never an id `done` would not take.
    if (action !== 'raise' && !safe('action_id', id)) return raise(unsafeValue('the action id'), PROBLEM_OPTIONS);
    return {
      ticket: state.ticket,
      id,
      action,
      covered: true,
      role: role || null,
      gate: gate || null,
      why: plain(why),
      inputs: given,
      done_when: doneWhen,
    };
  };
  const unsafeValue = (field) => 'the run\'s record holds an unsafe value in ' + field;
  const uncovered = (part, why) => ({ ticket: state.ticket, id: null, action: null, covered: false, part, why });
  const raise = (why, options, gate, inputs) => build('raise', null, gate || null, why,
    Object.assign({ question: plain(why), options }, inputs), 'an escalation.raised event offering ' + options.join(', '));
  const finished = (why, inputs) => build('finished', null, null, why, inputs || {}, 'next still answers finished');

  // What stops a run in every part: a `halt`, an open question, a child that has
  // not returned, and a state that cannot be read.
  const stopped = (chosen, open, child) => {
    if (chosen.has('halt')) return finished('a recorded answer says halt', { status: 'halted' });
    if (open) {
      anchor = position(open.event);
      return build('wait', null, null, 'an escalation is open',
        { for: 'answer', escalation_id: open.event.escalation_id || null }, 'an escalation.answered for that escalation');
    }
    if (child && !child.closed && !events.some((e, i) => i > child.at && e.kind === 'verdict' && e.role === child.agent)) {
      anchor = position(child.event);
      // The return hook writes this; without one the run would wait for ever.
      const record = emitCommand('agent.return', {
        ticket: state.ticket, role: 'orchestrator', agent: child.agent, outcome: 'finished', agent_id: child.id,
      });
      if (record.unsafe) return raise(unsafeValue(record.unsafe), PROBLEM_OPTIONS);
      return build('wait', child.agent, child.gate, 'the ' + child.agent + ' has not returned', {
        for: 'agent',
        agent_id: child.id,
        if_it_returned_unrecorded: record.command,
        if_it_returned_unrecorded_argv: record.argv,
      }, 'an agent.return or a verdict from the ' + child.agent);
    }
    // Asked again while it lasts: `halt` is what ends it.
    return state.problem ? raise(state.problem, PROBLEM_OPTIONS) : null;
  };
  const planContext = {
    state, events, window, position, build, raise, finished, stopped,
    tries: TRIES,
    problemOptions: PROBLEM_OPTIONS,
    // Where this delivery's questions begin.
    deliveryFrom: lastIndex(events, (e) => e.kind === 'run.end' || plan.isNewDelivery(e)),
    focus: (at, list) => {
      anchor = at;
      answered = list.map((a) => Object.assign(a, { asked_by: plain(a.asked_by) }));
    },
  };

  const start = lastIndex(events, (e) => e.kind === 'run.start');
  const endedAt = lastIndex(events, (e, i) => i > start && e.kind === 'run.end');
  // A new delivery, recorded at its start, sets the ticket up again, whether the
  // last one halted or was delivered. A plain restart records nothing.
  const newAt = lastIndex(events, (e, i) => i > start && plan.isNewDelivery(e));
  if (newAt > endedAt) return plan.setup(planContext, newAt);
  // A run that ended other than delivered is set up again. A record that cannot
  // be read never starts one over.
  if ((start === -1 && endedAt === -1)
    || (endedAt !== -1 && events[endedAt].status !== 'delivered' && !(state.crafted && start !== -1))) {
    return plan.setup(planContext, endedAt);
  }
  anchor = position(events[endedAt !== -1 ? endedAt : start]);
  if (endedAt !== -1) {
    return finished('the run ended with status ' + events[endedAt].status, { status: events[endedAt].status });
  }

  const designPassed = state.gates.design === 'ok' || state.gates.design === 'override';
  const agents = agentSteps(events, start, designPassed);
  const building = agents.filter((s) => s.agent === 'executor' || s.agent === 'evaluator' || (s.agent === 'skeptic' && s.gate === 'final'));
  const resumeExecutor = (why, gate, inputs, owes) => {
    const prior = building.filter((s) => s.agent === 'executor').pop();
    return build(prior ? 'resume' : 'spawn', 'executor', gate, why, Object.assign({
      agent_id: prior ? prior.id : null,
      model: (state.models || {}).executor || null,
      reason_required: events.some((e, i) => i > start && e.kind === 'pr'),
    }, inputs), (owes || 'a new commit, a clean tree') + ' and an executor agent.' + (prior ? 'resume' : 'spawn') + ' that returned');
  };

  // CON-343: after a replan's design verdict, an older code review covers
  // nothing, here alone: the gate scripts judge as before.
  const { voidAt } = plan.replanOf(events, start);
  const voided = (e) => !!verdicts.gateOf(e) && events.indexOf(e) < voidAt;
  const stale = (gate) => voidAt !== -1 && lastIndex(events, (e) => verdicts.gateOf(e) === gate) < voidAt;
  const steps = building.map((s) => ({ at: s.at, slot: s }))
    .concat(events.map((e, i) => ({ at: i, ev: e })).filter((s) => s.at > start && verdicts.gateOf(s.ev) && !voided(s.ev)))
    .sort((a, b) => a.at - b.at);
  const last = steps.length ? steps[steps.length - 1] : null;
  const lastAt = last ? last.at : start;

  const asked = answers.raises(events.slice(start + 1));
  const since = asked.filter((r) => events.indexOf(r.event) > lastAt);
  const byOrchestrator = (r) => !r.event.role || r.event.role === 'orchestrator' || r.event.role === 'script';
  // The token answers that chose one of their own question's options.
  const picked = (r) => answers.values(r.answer).filter((v) => answers.offers(r.event, v));
  const chosen = new Set([].concat(...since.filter((r) => r.answer && byOrchestrator(r)).map(picked)));
  answered = since.filter((r) => r.answer)
    .map((r) => ({
      escalation_id: r.event.escalation_id || null,
      asked_by: plain(r.event.role || 'orchestrator'),
      values: answers.values(r.answer),
    }));
  const touched = [events[start]]
    .concat(steps.map((s) => (s.ev || s.slot.event)))
    .concat(...since.map((r) => [r.event, r.answer].filter(Boolean)))
    .concat(events.filter((e, i) => i > lastAt && (e.kind === 'budget.grant' || e.kind === 'pr')));
  anchor = Math.max(...touched.map(position));

  // A question nobody answered stops the run only while nothing has happened
  // since it: work that went on past it has left it behind. One answered by
  // nobody who counts is closed and chooses nothing, so the state behind it
  // raises it again rather than waiting for ever.
  const open = since.find((r) => !r.answer && !r.ignored && !events.slice(events.indexOf(r.event) + 1)
    .some((e) => e.kind === 'agent.spawn' || e.kind === 'agent.resume' || e.kind === 'verdict' || e.kind === 'pr'));

  // A record that cannot be read as text says nothing about which part the run
  // is in, so it comes before that question.
  if (state.crafted) {
    return chosen.has('halt') ? finished('a recorded answer says halt', { status: 'halted' })
      : raise(state.problem, PROBLEM_OPTIONS);
  }

  // Setup and planning come before every building answer.
  const planned = plan.planning(Object.assign(planContext, { agents, resumeExecutor }), start);
  if (planned) return planned;
  // An override counts only while it covers HEAD.
  const overridden = (gate) => state.gates[gate] === 'override' && state.covered[gate] && !stale(gate);
  const staleOverride = (gate) => state.gates[gate] === 'override' && !state.covered[gate];
  let reviewed = (state.gates.evaluator === 'ok' || state.gates.evaluator === 'override') && state.covered.evaluator
    && !stale('evaluator');
  // Did an executor come back between the events at `from` and `to`?
  const returnedBetween = (from, to) => events.some((e, i) => i > from && (to === undefined || i < to)
    && verdicts.executorReturned(e));
  const planning = (tree, to) => (state.planningChanges ? state.planningChanges(tree, to) : null);
  // Did an executor run after the verdict `ev` change what it read, up to the
  // verdict `until`, or to now? A tree that cannot be read compares code only; a
  // document in it that cannot be read counts as changed.
  const executorChanged = (ev, until) => {
    if (!returnedBetween(events.indexOf(ev), until ? events.indexOf(until) : undefined)) return false;
    const v = verdicts.read(ev);
    if (until ? verdicts.read(until).sha !== v.sha : state.changedSince(v.sha) === true) return true;
    const paths = planning(v.tree, until ? verdicts.read(until).tree : undefined);
    return paths === false || (!!paths && paths.length > 0);
  };
  // What the owner cleared the latest verdict of `gate` with, else null.
  const clearedBy = (gate) => {
    const at = lastIndex(events, (e) => verdicts.gateOf(e) === gate);
    return at !== -1 && state.ownerCleared ? state.ownerCleared(events, at, gate) : null;
  };
  // The final verdicts that may be paired: since the last evaluator verdict, and
  // since the last executor run that changed something.
  const finalVerdicts = () => {
    const passAt = lastIndex(events, (e) => e.kind === 'verdict' && e.role === 'evaluator');
    return events.filter((e, i) => i > passAt && i > voidAt && verdicts.gateOf(e) === 'final' && state.hasReport(e)
      && !verdicts.unclean(raw, e) && (verdicts.read(e).passed || verdicts.read(e).refused) && !executorChanged(e));
  };
  const confirms = () => finalVerdicts().filter((e) => verdicts.read(e).passed).length;
  // The owner's answer to the split question, when the latest review is the
  // confirming one and so the gate module has nothing to override. By the gate
  // check's rule (only the latest question offering delivery counts, verified),
  // about the code that is there now.
  const splitSettled = () => {
    const said = clearedBy('final');
    return !!said && answers.offers(said.raise, 'rework-after-split') && state.changedSince(said.sha) === false;
  };
  const finalPassed = overridden('final') || (state.gates.final === 'ok' && state.covered.final && !stale('final')
    && (!state.secondReview || confirms() >= 2 || splitSettled()));
  let complete = reviewed && finalPassed && !state.tree.dirty;

  // ---------- the confirmation's `Fix before merge` list -----------------
  // What the confirmation at `at` stands with that has a list: the evaluator
  // pass before it, at slow speed the other confirmation of its commit, itself.
  const standsWith = (at) => {
    const confirm = events[at];
    const passAt = lastIndex(events, (e, i) => i < at && verdicts.gateOf(e) === 'evaluator' && verdicts.read(e).passed);
    const others = state.secondReview ? events.filter((e, i) => i > passAt && i < at && verdicts.gateOf(e) === 'final'
      && state.hasReport(e) && verdicts.read(e).passed && !verdicts.unclean(raw, e)
      && verdicts.read(e).sha === verdicts.read(confirm).sha && !executorChanged(e, confirm)) : [];
    return {
      others: others.length,
      sources: [events[passAt], ...others, confirm].filter((e) => e && verdicts.read(e).record && state.hasReport(e)),
    };
  };
  // Due on the latest confirmation that covers the complete code and has a list,
  // unless an auditor is out, or the change folder was archived since and no
  // executor has returned since, with a result or without: a failed run may
  // have edited and archived.
  const listDue = () => {
    const at = lastIndex(events, (e) => verdicts.gateOf(e) === 'final');
    if (at <= Math.max(start, voidAt) || !verdicts.read(events[at]).passed || !state.hasReport(events[at])) return null;
    if (!reviewed || state.gates.final !== 'ok' || !state.covered.final) return null;
    const { others, sources } = standsWith(at);
    if ((state.secondReview && !others) || !sources.length) return null;
    if (agents.some((s) => s.agent === 'auditor' && !s.closed
      && !events.some((e, i) => i > s.at && e.kind === 'verdict' && e.role === 'auditor'))) return null;
    const v = verdicts.read(events[at]);
    const archived = !!state.archivedSince && state.archivedSince(v.tree);
    const cameBack = (e, i) => i > at && e.kind === 'agent.return' && e.agent === 'executor';
    if (archived && !events.some(cameBack)) return null;
    return { at, tree: v.tree, archived, reports: sources.map((e) => e.ref) };
  };
  const due = listDue();
  // An executor that returned after the confirmation counts as the list's.
  const applied = !!due && returnedBetween(due.at);
  // The check: every changed path must be one a record finding may name.
  const changedPaths = applied ? planning(due.tree) : null;
  const untellable = !Array.isArray(changedPaths);
  // Archiving merges the deltas into the binding specs: the gate scripts judge those.
  const merged = (p) => due.archived && p.startsWith((state.planningRoot || 'openspec') + '/specs/');
  const hit = applied && (untellable || changedPaths.some((p) => !merged(p) && !!state.recordProblem(p)));
  if (due && !applied) complete = false;
  // A clean check settles it, though the record edits are changes too.
  if (applied && !hit) complete = !state.tree.dirty;
  // More than the list: the confirmation is void, and the evaluator reads it
  // first, unless one has passed since that executor.
  if (hit) {
    complete = false;
    const ran = lastIndex(events, verdicts.executorReturned);
    reviewed = reviewed && events.some((e, i) => i > ran && verdicts.gateOf(e) === 'evaluator' && verdicts.read(e).passed);
  }
  // An answer to a question a sub-agent raised goes back to that sub-agent.
  const replied = (role) => since.find((r) => r.answer && r.event.role === role);
  const withAnswer = (r) => ({ answer: answers.values(r.answer), escalation_id: r.event.escalation_id || null });
  // It is owed until a run of that sub-agent started after the answer returns
  // with a result, or a review or another agent's step follows the question. A
  // run that returns nothing or an error does not take it.
  const hasResult = (slot) => slot.closed && slot.outcome !== 'error' && slot.outcome !== 'empty';
  const owed = asked.filter((r) => {
    const raisedAt = events.indexOf(r.event);
    const role = r.event.role;
    if (!r.answer || raisedAt <= start || !['executor', 'evaluator', 'skeptic'].includes(role)) return false;
    const answeredAt = events.indexOf(r.answer);
    return !steps.some((s) => s.at > raisedAt && (s.ev || s.slot.agent !== role
      || (role === 'executor' && s.at > answeredAt && hasResult(s.slot))));
  });
  // Every step from here hands on the ids still owed.
  for (const r of owed) {
    const id = r.event.escalation_id || null;
    if (!answered.some((a) => a.escalation_id === id)) {
      answered.push({ escalation_id: id, asked_by: plain(r.event.role), values: answers.values(r.answer) });
    }
  }
  const own = owed.find((r) => r.event.role === 'executor');
  // So nothing is done while an executor's answered question waits for it.
  if (own) complete = false;
  if (complete && events.some((e, i) => i > start && (e.kind === 'pr' || e.agent === 'auditor'))) {
    return uncovered('delivery', 'both reviews cover the code; what is left is delivery');
  }

  const halted = stopped(chosen, open, agents.length ? agents[agents.length - 1] : null);
  if (halted) return halted;

  // Whether code moved since a verdict. Unreadable is a problem, never a guess.
  let unreadable = null;
  const moved = (v) => {
    const answer = state.changedSince(v.sha);
    if (answer === null) unreadable = 'the commit of the ' + v.gate + ' verdict cannot be read (' + (v.sha || 'none') + ')';
    return answer === true;
  };

  // ---------- what to run next ----------------------------------------------
  const run = (role, gate, why, inputs) => {
    if (role === 'executor') return resumeExecutor(why, gate, inputs);
    // No reviewer is sent over uncommitted changes, by whatever path.
    if (state.tree.dirty) return retryExecutor('the tree has uncommitted changes, which no review covers', gate, {});
    const before = building.filter((s) => s.agent === role);
    const prior = before[before.length - 1];
    const action = role !== 'skeptic' && prior ? 'resume' : 'spawn';
    return build(action, role, gate, why, Object.assign({
      agent_id: action === 'resume' ? prior.id : null,
      model: (state.models || {})[role] || null,
      reason_required: events.some((e, i) => i > start && e.kind === 'pr'),
    }, inputs), 'a ' + gate + ' verdict on this commit with a report');
  };
  const lastOf = (gate) => {
    const i = lastIndex(events, (e, j) => j > start && verdicts.gateOf(e) === gate);
    return i === -1 ? null : events[i];
  };
  // A path is handed on only from a verdict whose report is in the run's record:
  // the log can name any file there is.
  const reportOf = (ev) => (ev && state.hasReport(ev) ? ev.ref : null);
  const review = (why) => (reviewed
    ? run('skeptic', 'final', why, {})
    : run('evaluator', 'evaluator', why, { report: reportOf(lastOf('evaluator')) }));

  const executorRuns = () => {
    const verdictAt = lastIndex(steps, (s) => s.ev);
    return steps.slice(verdictAt + 1).filter((s) => s.slot && s.slot.agent === 'executor').length;
  };
  // Run the executor again for `why`, unless it has been tried often enough.
  const retryExecutor = (why, gate, inputs, owes) => (executorRuns() < TRIES || chosen.has('retry-executor')
    ? resumeExecutor(why, gate, inputs, owes)
    : raise(why + ' after ' + executorRuns() + ' runs', ['retry-executor', 'halt']));
  // What to do when a refusal used up its gate's rounds, else null.
  const roundsOf = (gate) => {
    const used = gate === 'evaluator'
      ? window.filter((e) => verdicts.gateOf(e) === 'evaluator' && verdicts.read(e).refused && state.hasReport(e)).length
      : verdicts.refusedRounds(window, 'final', state.hasReport);
    const granted = window.filter((e) => e.kind === 'budget.grant' && e.gate === gate)
      .reduce((sum, e) => sum + (Number(e.rounds) || 0), 0);
    return { used, limit: state.limits[gate] + granted };
  };
  const outOfRounds = (gate) => {
    const { used, limit } = roundsOf(gate);
    if (used < limit) return null;
    const extend = since.filter((r) => r.answer && byOrchestrator(r) && picked(r).includes(EXTEND[gate])).pop();
    if (extend && !events.slice(events.indexOf(extend.answer) + 1).some((e) => e.kind === 'budget.grant' && e.gate === gate)) {
      const grant = emitCommand('budget.grant', {
        ticket: state.ticket, role: 'orchestrator', gate, rounds: 1, reason: 'owner-extension',
        escalation_id: extend.event.escalation_id,
      });
      if (grant.unsafe) return raise(unsafeValue(grant.unsafe), PROBLEM_OPTIONS);
      return build('run', null, gate, 'the answer grants one more round and no grant is recorded',
        { command: grant.command, argv: grant.argv, timeout_ms: 120000 }, 'a budget.grant event for the ' + gate + ' gate');
    }
    const why = 'the ' + gate + ' review refused ' + used + ' of ' + limit + ' rounds';
    // CON-370: with a plan fix unchecked the owner's pass would clear nothing.
    const owed = gate === 'evaluator' ? state.uncheckedFixes || [] : [];
    return owed.length
      ? raise(why + ', and plan fixes are not recorded as checked: ' + owed.join(', '),
        BUDGET_OPTIONS[gate].filter((o) => o !== PASSES[gate]), gate)
      : raise(why, BUDGET_OPTIONS[gate], gate);
  };
  const letThrough = () => review('the owner let delivery proceed, and the evaluator has not passed the code');
  // A refusal that used up the rounds and still stands, whatever has run since:
  // no executor is sent for it.
  const standing = () => {
    const step = steps.filter((s) => s.ev).pop();
    if (!step || !state.hasReport(step.ev)) return null;
    const v = verdicts.read(step.ev);
    if (!v.refused || state.changedSince(v.sha) !== false || executorChanged(step.ev)) return null;
    if (staleOverride(v.gate)) return review(STALE_OVERRIDE);
    if (v.gate === 'evaluator' && overridden(v.gate)) return state.tree.dirty ? null : review(LET_PASS);
    if (overridden(v.gate)) return reviewed ? null : letThrough();
    return outOfRounds(v.gate);
  };
  const ROUND_TOKENS = [...Object.values(EXTEND), ...Object.values(PASSES)];

  // A plan confirmed again after the last step is a changed plan: build it first.
  // It buys no round, so a spent budget holds (an override does not stop it).
  const replanned = lastIndex(events, (e) => e.kind === 'verdict' && e.gate === 'design' && e.verdict === 'CONFIRM');
  const planChanged = () => {
    anchor = Math.max(anchor, position(events[replanned]));
    const step = steps.filter((s) => s.ev).pop();
    const held = step && overridden(verdicts.gateOf(step.ev)) ? null : standing();
    return held || resumeExecutor('the plan was reviewed again after the last step', 'evaluator', {});
  };
  // Unless the owner has since let a review pass: that answer saw the new plan.
  const letGo = () => Object.keys(PASSES).some((gate) => {
    const said = overridden(gate) && clearedBy(gate);
    return !!said && events.indexOf(said.raise) > replanned;
  });
  if (last && replanned > lastAt && !letGo()) return planChanged();

  // Was the list of the confirmation `e` followed by an executor run, and did
  // that run come before the next final verdict?
  const listRun = (e) => {
    const at = events.indexOf(e);
    if (verdicts.gateOf(e) !== 'final' || !verdicts.read(e).passed || verdicts.unclean(raw, e)
      || !standsWith(at).sources.length) return false;
    const later = events.findIndex((x, i) => i > at && verdicts.gateOf(x) === 'final');
    return returnedBetween(at, later === -1 ? undefined : later);
  };
  if (due && !applied) {
    // Lists that keep leading to another review end with the owner.
    const before = window.filter((e) => events.indexOf(e) < due.at && listRun(e)).length;
    if (before >= TRIES && !chosen.has('retry-executor')) {
      return raise('the Fix before merge lists of ' + before + ' confirmations each led to another review',
        ['retry-executor', 'halt']);
    }
    return retryExecutor('the confirmation has a Fix before merge list', 'final',
      { fix_before_merge: due.reports }, 'a clean tree');
  }
  // "Cannot tell" sends it back once; a second time is the owner's.
  if (hit && untellable && !reviewed && !chosen.has('retry-problem')) {
    const untold = window.filter((e) => listRun(e) && !Array.isArray(planning(verdicts.read(e).tree)));
    const ran = lastIndex(events, verdicts.executorReturned);
    if (untold.length >= 2 && !building.some((s) => s.at > ran && s.agent !== 'executor')) {
      return raise('what changed since ' + untold.length + ' confirmations with a list cannot be told', PROBLEM_OPTIONS);
    }
  }

  if (complete) return finished('building and review are done: both reviews cover the code', { next_part: 'delivery (not covered)' });

  if (!last) {
    return state.tree.hasCode && !state.tree.dirty
      ? review('code is committed and no building step is recorded')
      : resumeExecutor('the design gate is passed and no executor has run', 'evaluator', {});
  }

  if (last.slot && last.slot.agent === 'executor') {
    const slot = last.slot;
    const lastVerdict = steps.filter((s) => s.ev).pop();
    const before = lastVerdict ? verdicts.read(lastVerdict.ev) : null;
    const gate = slot.gate || (before && before.gate === 'final' ? 'final' : 'evaluator');
    // The executor's own question, or one the orchestrator put after it came
    // back that is none of this file's: either way the answer is for the work.
    // Rework the owner asked for after split reviews owes a change too, though
    // the latest of the two verdicts may be the confirming one.
    const splitRework = !!lastVerdict && asked.some((r) => r.answer && byOrchestrator(r)
      && picked(r).includes('rework-after-split') && events.indexOf(r.event) > lastVerdict.at);
    const over = !own && !splitRework ? standing() : null;
    if (over) return over;
    const reply = own || since.filter((r) => r.answer && byOrchestrator(r)
      && !answers.offers(r.event, FOLLOW_UP)
      && !picked(r).some((v) => v === 'retry-executor' || v === 'retry-review' || v === 'retry-problem'
        || ROUND_TOKENS.includes(v))).pop();
    // An executor that asked in place of the list's edits is given it again. A
    // run without a result made none.
    const listOwed = !!due && !hit
      && asked.filter((r) => r.event.role === 'executor' && events.indexOf(r.event) > due.at).length
        >= building.filter((s) => s.agent === 'executor' && s.at > due.at && hasResult(s)).length;
    // Runs since the answer, none of which took it.
    const failed = own ? building.filter((s) => s.agent === 'executor' && s.at > events.indexOf(own.answer)).length : 0;
    if (failed >= TRIES && !chosen.has('retry-executor')) {
      return raise('the executor returned no result ' + failed + ' times after its question was answered',
        ['retry-executor', 'halt']);
    }
    if (reply) {
      return resumeExecutor('a question asked about the executor\'s work was answered', gate,
        Object.assign(withAnswer(reply), listOwed ? { fix_before_merge: due.reports } : {}));
    }
    if (slot.outcome === 'error' || slot.outcome === 'empty') {
      return retryExecutor('the executor returned ' + slot.outcome, gate, {});
    }
    if (state.tree.dirty) return retryExecutor('the executor left uncommitted changes', gate, {});
    if (!state.tree.hasCode) return retryExecutor('the executor committed no code', gate, {});
    // A refusal with no usable report is no verdict, so it asks for no change.
    const report = lastVerdict ? reportOf(lastVerdict.ev) : null;
    if (before && ((before.refused && report) || splitRework)) {
      const changed = moved(before) || executorChanged(lastVerdict.ev);
      if (unreadable) {
        return chosen.has('retry-problem') ? review('a recorded answer asks for another review') : raise(unreadable, PROBLEM_OPTIONS);
      }
      if (!changed) return retryExecutor('no code changed since the refusal', gate, { report });
    }
    return review('the executor returned');
  }

  if (last.slot) {
    const role = last.slot.agent;
    const gate = last.slot.gate;
    const reply = replied(role);
    // The evaluator comes first even when the final reviewer's question was
    // answered; the answer goes along in `inputs.answers`.
    if (reply && (gate !== 'final' || reviewed)) {
      return run(role, gate, 'the ' + role + '\'s question was answered', withAnswer(reply));
    }
    const from = lastIndex(steps, (s) => (s.ev && verdicts.gateOf(s.ev) === gate) || (s.slot && s.slot.agent === 'executor'));
    const tries = steps.slice(from + 1).filter((s) => s.slot && s.slot.gate === gate).length;
    if (tries >= TRIES && !chosen.has('retry-review')) {
      return raise('the ' + role + ' returned without a verdict ' + tries + ' times', ['retry-review', 'halt']);
    }
    if (gate === 'final' && !reviewed) return review('the code is not reviewed by the evaluator');
    return run(role, gate, 'the ' + role + ' returned without a verdict', {});
  }

  const ev = last.ev;
  const v = verdicts.read(ev);
  const role = verdicts.ROLE_OF[v.gate];
  const again = (why, inputs) => (v.gate === 'final' && !reviewed
    ? review(why)
    : run(role, v.gate, why, inputs || {}));

  const reply = replied(role);
  if (reply && !v.refused) return again('the ' + role + '\'s question was answered', withAnswer(reply));
  if (!v.passed && !v.refused) {
    if (chosen.has('retry-review')) return again('a recorded answer asks for another review');
    return raise('the ' + v.gate + ' review ended with ' + v.verdict, ['retry-review', 'halt']);
  }
  // A verdict with no report is none; a passing one that does not count for the
  // worktree it was given over (CON-352) is none either, unless the owner has
  // let it through.
  // The search for an earlier use of a report takes the log with its repeats.
  const noVerdict = (e) => !state.hasReport(e) || verdicts.unclean(raw, e);
  if (!state.hasReport(ev) || (verdicts.unclean(raw, ev) && !overridden(v.gate))) {
    const from = lastIndex(steps, (s) => s.slot && s.slot.agent === 'executor');
    const tries = steps.slice(from + 1).filter((s) => s.ev && verdicts.gateOf(s.ev) === v.gate && noVerdict(s.ev)).length;
    const lacks = !state.hasReport(ev) ? 'no report'
      : ev.clean === true ? 'a report already used by an earlier review' : 'no record of a clean worktree';
    if (tries >= TRIES && !chosen.has('retry-review')) {
      return raise('the ' + v.gate + ' verdict has ' + lacks + ' ' + tries + ' times', ['retry-review', 'halt']);
    }
    return again('the verdict has ' + lacks + ', so it is no verdict');
  }
  if (state.tree.dirty) {
    return standing() || retryExecutor('the tree has uncommitted changes, which no review covers', v.gate, {});
  }
  // Unreadable is a problem; `retry-problem` asks for the review again.
  const problemWith = () => (chosen.has('retry-problem')
    ? again('a recorded answer asks for another review') : raise(unreadable, PROBLEM_OPTIONS));

  if (v.gate === 'final' && state.secondReview && reviewed) {
    const both = finalVerdicts().filter((e) => verdicts.read(e).sha === v.sha);
    const changed = moved(v);
    if (unreadable) return problemWith();
    // Only a confirmation is followed by the second review; a lone refusal goes
    // to the executor, as the orchestrator does today.
    if (v.passed && both.length < 2 && !changed) return run('skeptic', 'final', 'the second final review', { second: true });
    const refusing = both.filter((e) => verdicts.read(e).refused);
    if (refusing.length && refusing.length < both.length && !changed) {
      if (chosen.has('rework-after-split')) {
        return retryExecutor('rework after split final reviews', 'final', { report: refusing.map((e) => e.ref) });
      }
      return raise('the two final reviews disagree', SPLIT_OPTIONS, 'final');
    }
  }

  if (v.passed) {
    moved(v);
    if (unreadable) return problemWith();
    // A confirmation of code the evaluator has not passed: the evaluator first.
    if (v.gate === 'final' && !reviewed) return review('the code is not reviewed by the evaluator');
    if (!(v.gate === 'evaluator' ? state.covered.evaluator : state.covered.final)) {
      // Running the same review again cannot help when it read this very
      // commit, and must not go on for ever when it keeps reading another.
      if (head && v.sha === head) return raise('the ' + v.gate + ' review of HEAD is reported stale', PROBLEM_OPTIONS);
      const from = lastIndex(steps, (s) => s.slot && s.slot.agent === 'executor');
      const stale = steps.slice(from + 1).filter((s) => s.ev && verdicts.gateOf(s.ev) === v.gate && verdicts.read(s.ev).passed).length;
      if (stale >= TRIES && !chosen.has('retry-review')) {
        return raise('the ' + v.gate + ' review passed ' + stale + ' times and is still stale', ['retry-review', 'halt']);
      }
    }
    return review(v.gate === 'evaluator' ? 'the evaluator passed' : 'the reviews do not cover the code');
  }

  const changed = moved(v);
  if (unreadable) return problemWith();
  if (changed) return review('the code changed after the refusal');
  // An override that does not cover HEAD passes nothing: review again, and a
  // new refusal is asked about afresh.
  if (staleOverride(v.gate)) return again(STALE_OVERRIDE);
  if (v.gate === 'evaluator' && overridden('evaluator')) return review(LET_PASS);
  // Complete code was answered above, so what is left is the evaluator.
  if (overridden(v.gate) && !reviewed) return letThrough();

  const over = outOfRounds(v.gate);
  if (over) return over;
  const { used, limit } = roundsOf(v.gate);
  // Both refusing reviews of one code go to the executor together.
  const reports = v.gate === 'final' && state.secondReview
    ? finalVerdicts().filter((e) => verdicts.read(e).sha === v.sha && verdicts.read(e).refused).map((e) => e.ref)
    : v.ref;
  return retryExecutor('the ' + v.gate + ' review refused (' + used + ' of ' + limit + ' rounds)', v.gate, { report: reports });
}

module.exports = { decide, TRIES, PROBLEM_OPTIONS };
