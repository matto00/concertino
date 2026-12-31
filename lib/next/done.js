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

// Returns { done, missing: [what is not on record] }.
function check(state, id) {
  const parts = SHAPES.action_id.exec(String(id));
  const not = (...missing) => ({ done: false, missing });
  if (!parts) return not('not an action id: ' + id);
  const [, action, role, gate, at, issued] = parts;
  const position = Number(at);
  const events = state.events;
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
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
      need(answers.raises(events).some((r) => r.event === waited && r.answer), 'an escalation.answered for that escalation');
    } else {
      const slot = joinAgents(events).find((s) => s.event === waited);
      need(!!slot && (slot.closed || fresh.some((e) => e.kind === 'verdict' && e.role === role)),
        'an agent.return or a verdict from the ' + role);
    }
  } else if (action === 'raise') {
    const options = gate.split('+');
    need(fresh.some((e) => e.kind === 'escalation.raised' && options.every((o) => answers.offers(e, o))),
      'an escalation.raised event offering ' + options.join(', '));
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
      const onlyAnswer = events[position - 1].kind === 'escalation.answered' && !refused
        && !answers.values(events[position - 1]).some((v) => v === 'rework-after-split' || v === 'retry-executor');
      need(onlyAnswer || (issued !== '-' && !state.head.startsWith(issued)), 'a new commit');
      need(state.tree.hasCode, 'code committed on the branch');
      need(!state.tree.dirty, 'a clean tree (there are uncommitted changes)');
    } else {
      const found = fresh.filter((e) => verdicts.gateOf(e) === gate).pop();
      need(!!found, 'a ' + gate + ' verdict event');
      if (found) {
        need(state.hasReport(found), 'the report that verdict names');
        need(!verdicts.unclean(events, found), found.clean === true
          ? 'a new report: that one was used by a review of an unclean worktree' : 'a verdict from a clean worktree');
        need(issued !== '-' && verdicts.read(found).sha.startsWith(issued), 'a verdict on the commit the action named');
      }
    }
  }
  return { done: missing.length === 0, missing };
}

module.exports = { check };
