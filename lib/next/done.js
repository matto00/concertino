'use strict';

// `concertino done <ticket> <action>`: did the thing `next` named happen? Only
// what is on record counts: events written after the state the action was named
// for, the report a verdict names, and the commit. Nothing is taken on a
// caller's word, and nothing is written.
//
// The id says which action and from where. An id `next` never gave is judged by
// the same evidence after its position; `done` marks nothing and no gate reads
// it, so a made-up id gains nothing that asking about an old action would not.

const { joinAgents } = require('../../core/scripts/lib/run-facts.cjs');
const verdicts = require('./verdicts');
const answers = require('./answers');
const { decide } = require('./decide');
const { SHAPES } = require('./safe');
const { cleanProblem } = require('../../core/scripts/lib/gate-verdicts.cjs');

// Returns { done, missing: [what is not on record] }.
function check(state, id) {
  const parts = SHAPES.action_id.exec(String(id));
  const not = (...missing) => ({ done: false, missing });
  if (!parts) return not('not an action id: ' + id);
  const [, action, role, gate, at, issued] = parts;
  const position = Number(at);
  const events = state.events;
  // `run worktree` creates a run.start, so its run's is the last one before it.
  const start = (action === 'run' && role === 'worktree' ? events.slice(0, position) : events)
    .map((e) => e.kind).lastIndexOf('run.start');
  if (position <= start || position > events.length) return not('the action is not from this run: ask next again');
  // A problem stops every check that needs git; an escalation needs none.
  if (state.problem && action !== 'raise' && action !== 'wait' && action !== 'finished') return not(state.problem);
  // `finished` needs no commit: an ended run has no worktree left to ask.
  if (issued !== '-' && !state.problem && action !== 'finished' && !state.isBehind(issued)) {
    return not('the commit the action names is not behind HEAD');
  }
  const fresh = events.slice(position);
  const missing = [];
  const need = (ok, what) => { if (!ok) missing.push(what); };

  if (action === 'finished') {
    need(decide(state).action === 'finished', 'the run is not finished');
  } else if (action === 'wait') {
    // The event at the position is what is waited for.
    const waited = events[position - 1];
    if (waited.kind === 'escalation.raised') {
      // A replaced question is not waited for any longer.
      const open = answers.raises(events).find((r) => r.event === waited);
      need(!open || !!open.answer, 'an escalation.answered for that escalation');
    } else {
      const slot = joinAgents(events).find((s) => s.event === waited);
      need(!!slot && (slot.closed || fresh.some((e) => e.kind === 'verdict' && e.role === role)),
        'an agent.return or a verdict from the ' + role);
    }
  } else if (action === 'raise') {
    const options = gate.split('+');
    const found = fresh.filter((e) => e.kind === 'escalation.raised' && options.every((o) => answers.offers(e, o)));
    need(found.length > 0, 'an escalation.raised event offering ' + options.join(', '));
    // `assert-phase.sh setup` looks for this marker on a drift question.
    need(!options.includes('proceed-as-written') || !found.length
      || found.some((e) => String(e.context).startsWith('TICKET-DRIFT-ESCALATION')),
    'that question\'s context starting with TICKET-DRIFT-ESCALATION');
  } else if (action === 'write') {
    const record = 'step-' + role;
    need(fresh.some((e) => e.kind === 'evidence' && e.role === 'orchestrator' && e.label === record),
      'an evidence event labelled ' + record);
    if (role === 'premise') need(!!state.premise, 'a usable premise record');
    if (role === 'plan') need(!!state.planned, 'a change folder holding workflow-state.md');
    if (role === 'design-triage') need(!!state.triage, 'a usable design-triage.md');
    if (role === 'design-questions') {
      need(events.some((e, i) => i > start && e.kind === 'escalation.raised' && e.role === 'orchestrator'),
        'an orchestrator escalation.raised event');
    }
    if (role === 'revise' || role === 'fix-tasks') {
      const refusal = events.slice(0, position).filter((e) => e.kind === 'verdict' && e.gate === 'design').pop();
      const changed = refusal && state.planningChanges && state.planningChanges(refusal.tree);
      need(Array.isArray(changed) && changed.length > 0, 'changed planning documents');
    }
  } else if (action === 'run' && role === 'worktree') {
    need(fresh.some((e) => e.kind === 'run.start'), 'a run.start event');
  } else if (action === 'run' && role === 'setup-check') {
    need(fresh.some((e) => e.kind === 'gate.result' && e.gate === 'phase:setup' && e.status === 'pass'),
      'a gate.result pass for phase:setup');
  } else if (action === 'run') {
    need(fresh.some((e) => e.kind === 'budget.grant' && e.gate === gate), 'a budget.grant event for the ' + gate + ' gate');
  } else {
    const slot = joinAgents(events).filter((s) => s.agent === role && events.indexOf(s.event) >= position).pop();
    need(!!slot, 'an agent.spawn or agent.resume event for the ' + role);
    if (role === 'executor') {
      need(!!slot && slot.closed && slot.outcome !== 'error' && slot.outcome !== 'empty', 'a return of the executor with a result');
      // An executor that was only given an answer owes no commit, unless a
      // refusal, a retry or rework after split reviews is waiting on a change.
      const before = events.slice(start, position).filter((e) => verdicts.gateOf(e)).pop();
      const refused = before && verdicts.read(before).refused && state.hasReport(before);
      // What `next` named is read from the log as it was before the action's own
      // run: a failed run before it may have returned after the position.
      const run = events.findIndex((e, i) => i >= position && e.agent === 'executor'
        && (e.kind === 'agent.spawn' || e.kind === 'agent.resume'));
      const named = decide(Object.assign({}, state, { events: run === -1 ? events : events.slice(0, run) })).inputs || {};
      const latest = events[position - 1];
      const onlyAnswer = named.answer !== undefined && !refused
        && !(latest.kind === 'escalation.answered' && answers.values(latest).includes('rework-after-split'));
      // The list step owes no commit: an edit that needs another file is
      // returned as a note, not made.
      const listed = !!named.fix_before_merge;
      // A fix in the planning documents alone is a fix, as `next` reads it.
      const rework = events.slice(start, position).some((e) => e.kind === 'escalation.answered'
        && answers.values(e).includes('rework-after-split'));
      const fixed = before && (refused || rework) && state.planningChanges
        && (state.planningChanges(verdicts.read(before).tree) || []).length > 0;
      need(listed || onlyAnswer || fixed || (issued !== '-' && !state.head.startsWith(issued)), 'a new commit');
      need(state.tree.hasCode, 'code committed on the branch');
      need(!state.tree.dirty, 'a clean tree (there are uncommitted changes)');
    } else {
      const design = gate === 'design';
      const found = fresh.filter((e) => (design
        ? e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'design' : verdicts.gateOf(e) === gate)).pop();
      need(!!found, 'a ' + gate + ' verdict event');
      if (found) {
        need(state.hasReport(found), 'the report that verdict names');
        // A design pass is a confirmation or a carried refusal (CON-370).
        const uncounted = design
          ? (found.verdict === 'CONFIRM' || found.carried === true) && cleanProblem(events, found) !== ''
          : verdicts.unclean(events, found);
        need(!uncounted, found.clean === true
          ? 'a new report: an earlier review already used that one' : 'a verdict from a clean worktree');
        need(issued !== '-' && verdicts.read(found).sha.startsWith(issued), 'a verdict on the commit the action named');
      }
    }
  }
  return { done: missing.length === 0, missing };
}

module.exports = { check };
