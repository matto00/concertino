'use strict';

// `concertino next` for setup and planning (CON-343). decide.js asks here
// before its building rules: `setup` for a ticket with no run under way,
// `planning` otherwise, which returns null when building rules apply. Pure, as
// decide is. Nothing here passes a gate: it only names what to do next.
//
// Every writing step is an action `write`, done once an `evidence` event
// labelled `step-<name>` follows it. Until then it is named again, so a stopped
// step is taken up.

const path = require('path');
const answers = require('./answers');
const verdicts = require('./verdicts');
const { emitCommand } = require('./safe');

const PROCEDURES = path.join(__dirname, 'procedures');
const DRIFT_OPTIONS = ['proceed-as-written', 'proceed-with-restated-scope', 'halt'];
const DESIGN_OPTIONS = ['proceed-to-execution', 'extend-design-gate', 'halt'];
// Answers that a writing step's own record does not hide.
const LASTING = DESIGN_OPTIONS;

const isRecord = (name) => (e) => e.kind === 'evidence' && e.role === 'orchestrator' && e.label === 'step-' + name;
// Recorded when a ticket whose delivery is over is asked to be delivered again.
const isNewDelivery = (e) => e.kind === 'evidence' && e.role === 'orchestrator' && e.label === 'new-delivery';
const isStep = (e) => e.kind === 'evidence' && e.role === 'orchestrator' && String(e.label).startsWith('step-');
const isDesign = (e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'design';
const isSetupCheck = (e) => e.kind === 'gate.result' && e.gate === 'phase:setup';
const isExecutor = (e) => (e.kind === 'agent.spawn' || e.kind === 'agent.resume') && e.agent === 'executor';
const some = (list) => Array.isArray(list) && list.length > 0;

const lastFrom = (events, from, test) => {
  for (let i = events.length - 1; i > from; i--) if (test(events[i], i)) return i;
  return -1;
};

// Where a replan of this run stands: the latest `step-replan` record, the latest
// design verdict, and, once a verdict follows the record, the position before
// which a code review covers nothing.
function replanOf(events, start) {
  const recordAt = lastFrom(events, start, isRecord('replan'));
  const verdictAt = lastFrom(events, start, isDesign);
  return { recordAt, verdictAt, voidAt: recordAt !== -1 && verdictAt > recordAt ? verdictAt : -1 };
}

// What both parts share. `from` is the position just before the part's events,
// `marks` says which of them are steps: an answer chooses something only when
// its question was raised after the latest one. A writing step may ask, then
// record, so its record does not hide a `halt` or an answer about a gate.
// `kept` names a sub-agent's question whose answer no step has taken yet.
function part(ctx, name, from, marks, kept = () => false) {
  const { state, events, position, build, raise } = ctx;
  const lastAt = Math.max(from, lastFrom(events, from, marks));
  const asked = answers.raises(events.slice(from + 1));
  const since = asked.filter((r) => events.indexOf(r.event) > lastAt);
  const byOrchestrator = (r) => !r.event.role || r.event.role === 'orchestrator' || r.event.role === 'script';
  const picked = (r) => answers.values(r.answer).filter((v) => answers.offers(r.event, v));
  const chosen = new Set([].concat(...since.filter((r) => r.answer && byOrchestrator(r)).map(picked)));
  // Marked by what is not a writing step: the latest review, check or run.
  const heldAt = Math.max(from, lastFrom(events, from, (e, i) => !isStep(e) && marks(e, i)));
  const lasting = asked.filter((r) => r.answer && byOrchestrator(r) && events.indexOf(r.event) > heldAt);
  for (const value of [].concat(...lasting.map(picked))) if (LASTING.includes(value)) chosen.add(value);
  const touched = since.concat(lasting).flatMap((r) => [r.event, r.answer]).filter(Boolean)
    .concat(events.filter((e, i) => i > lastAt && e.kind === 'budget.grant'));
  const owed = asked.filter((r) => !since.includes(r) && kept(r, events.indexOf(r.event)));
  ctx.focus(Math.max(lastAt + 1, ...touched.map(position)), owed.concat(since).filter((r) => r.answer).map((r) => ({
    escalation_id: r.event.escalation_id || null,
    asked_by: r.event.role || 'orchestrator',
    values: answers.values(r.answer),
  })));
  // A step record does not leave a question behind: a step may ask, then record.
  const open = asked.find((r) => !r.answer && !r.ignored && !events.slice(events.indexOf(r.event) + 1)
    .some((e) => e.kind === 'agent.spawn' || e.kind === 'agent.resume' || e.kind === 'verdict' || e.kind === 'pr'));
  const tag = (answer) => answer && Object.assign(answer, { part: name });
  const ask = (why, options, gate, inputs) => tag(raise(why, options, gate, inputs));
  // What the owner has answered in this delivery, before run.start and before a
  // step record too: a writing step reads each with `concertino verify`, so a
  // stopped or restarted one loses none. Ids only, never an answer.
  const questions = () => [...new Set(answers.raises(events.slice(ctx.deliveryFrom + 1))
    .filter((r) => r.answer && byOrchestrator(r) && r.event.escalation_id).map((r) => r.event.escalation_id))];
  // A step recorded three times that still does not satisfy ends with the owner.
  const write = (step, why, countFrom, inputs) => {
    const tries = events.filter((e, i) => i > countFrom && isRecord(step)(e)).length;
    if (tries >= ctx.tries && !chosen.has('retry-step')) {
      return ask('the ' + step + ' step was recorded ' + tries + ' times and is still not done', ['retry-step', 'halt']);
    }
    const ids = questions();
    return tag(build('write', step, null, why,
      Object.assign({ step, read: path.join(PROCEDURES, step + '.md'), premise: state.premisePath || null },
        // `questions` replaces `answers`: a writing step is handed no value.
        { answers: undefined }, ids.length ? { questions: ids } : {}, inputs),
      'an evidence event labelled step-' + step + ' and what that step must leave behind'));
  };
  const run = (step, why, argv, command, inputs, doneWhen) => tag(build('run', step, null, why,
    Object.assign({ command, argv, timeout_ms: 600000 }, inputs), doneWhen));
  return { since, lasting, chosen, open, asked, tag, ask, write, run, byOrchestrator, picked };
}

// No run.start, the run ended other than delivered, or a new delivery: `from` is
// the position of that run.end or record, or -1. Nothing before it is read.
function setup(ctx, from) {
  const { state, events } = ctx;
  const p = part(ctx, 'setup', from, isRecord('premise'));
  // A crafted log line waits for no answer: only `halt` ends it.
  const stop = ctx.stopped(p.chosen, state.crafted ? null : p.open, null);
  if (stop) return p.tag(stop);
  const premise = state.premise;
  if (!premise || !events.some((e, i) => i > from && isRecord('premise')(e))) {
    return p.write('premise', premise ? 'no premise record is recorded' : 'no usable premise record', from);
  }
  // An option but `halt` goes on, and so do the owner's own words, the typed
  // scope as the prompt reads it. Words that begin `halt` ask again.
  const typed = (r) => !r.event.sub_questions && ['owner', 'human'].includes(r.answer.answer_source)
    && answers.values(r.answer).some((v) => v !== '' && !/^halt\b/i.test(v));
  const settled = p.asked.some((r) => r.answer && p.byOrchestrator(r) && answers.offers(r.event, DRIFT_OPTIONS[0])
    && (p.picked(r).some((v) => v !== 'halt') || typed(r)));
  if (premise.verdict === 'material-drift' && !settled) {
    return p.ask('the premise record says material-drift', DRIFT_OPTIONS, null, { context_kind: 'ticket-drift' });
  }
  const argv = ['scripts/concertino/setup-worktree.sh', state.ticket, premise.branch, premise.speed];
  return p.run('worktree', 'the premise is recorded and no worktree exists', argv,
    argv[0] + ' "' + state.ticket + '" "' + premise.branch + '" ' + premise.speed,
    { branch: premise.branch, speed: premise.speed }, 'a new run.start');
}

// A run under way. Null: building and review decide.
function planning(ctx, start) {
  const { state, events, window, build } = ctx;
  const { recordAt, verdictAt, voidAt } = replanOf(events, start);
  const verdict = events[verdictAt];
  const passed = state.gates.design === 'ok' || state.gates.design === 'override';
  const replanned = recordAt > verdictAt;
  const ran = events.some((e, i) => i > Math.max(start, verdictAt) && isExecutor(e));
  const recordedAfter = (step) => events.some((e, i) => i > verdictAt && isRecord(step)(e));
  const changes = () => (state.planningChanges ? state.planningChanges(verdict.tree) : null);

  // What a passed gate still has to have written, before the first executor.
  const carried = passed && !ran && !!verdict && state.gates.design === 'ok' && verdict.verdict === 'REFUTE';
  const fixOwed = carried && !(recordedAfter('fix-tasks') && some(changes()));
  const listed = (e) => Array.isArray(e.findings) && e.findings.some((f) => !!f && f.class === 'record');
  let list = null;
  if (passed && !ran && !!verdict && verdict.verdict === 'CONFIRM' && listed(verdict)) {
    if (!recordedAfter('record-list')) list = 'write';
    else if (state.tree.outside || state.changedSince(verdict.head_sha) !== false) list = 'outside';
    else {
      const paths = changes();
      if (!Array.isArray(paths) || paths.some((file) => !!state.recordProblem(file))) list = 'review';
    }
  }
  const owed = passed && voidAt !== -1 && !events.some((e, i) => i > voidAt && verdicts.executorReturned(e));
  if (passed && !replanned && !fixOwed && !list && !owed) return null;

  const agents = ctx.agents;
  const designRuns = agents.filter((s) => s.agent === 'skeptic' && s.gate === 'design');
  const marks = (e, i) => isStep(e) || isDesign(e) || isSetupCheck(e) || isExecutor(e)
    || designRuns.some((s) => s.at === i);
  // A design reviewer's answer until a design verdict follows it; in a replan,
  // an executor's until it returns with a result (`owed`).
  const kept = (r, at) => (r.event.role === 'skeptic' && at > Math.max(start, verdictAt))
    || (owed && r.event.role === 'executor' && at > voidAt);
  const p = part(ctx, 'planning', start, marks, kept);
  const child = agents.length ? agents[agents.length - 1] : null;
  const stop = ctx.stopped(p.chosen, p.open, child);
  if (stop) return p.tag(stop);

  const inputs = {
    change_dir: state.changeDir || null,
    design_rounds: state.limits.design,
  };
  const since = Math.max(start, verdictAt);
  const forState = Object.assign({ models: state.models, dev_port: (state.ports || {}).dev_port,
    backend_port: (state.ports || {}).backend_port }, inputs);
  // The latest answer to the reviewer's own question that no verdict has taken.
  const reply = p.asked.filter((r) => r.answer && r.event.role === 'skeptic' && kept(r, events.indexOf(r.event))).pop();
  const replied = reply
    ? { answer: answers.values(reply.answer), escalation_id: reply.event.escalation_id || null } : {};
  // A fresh reviewer each time. Tries are counted since the latest record.
  const review = (why, extra) => {
    const from = lastFrom(events, start, isStep);
    const tries = designRuns.filter((s) => s.at > Math.max(start, from)).length;
    if (tries >= ctx.tries && !p.chosen.has('retry-review')) {
      return p.ask('the design review did not give a verdict that counts ' + tries + ' times', ['retry-review', 'halt'], 'design');
    }
    return p.tag(build('spawn', 'skeptic', 'design', why, Object.assign({
      agent_id: null,
      model: (state.models || {}).skeptic || null,
      reason_required: events.some((e, i) => i > start && e.kind === 'pr'),
    }, inputs, replied, extra), 'a design verdict on this commit with a report'));
  };
  if (replanned) return review('the plan was changed for added scope since its last review');

  if (!passed) {
    const planned = events.some((e, i) => i > start && isRecord('plan')(e));
    const checkAt = lastFrom(events, start, isSetupCheck);
    if (!verdict && !planned && !events.some((e, i) => i > start && isSetupCheck(e) && e.status === 'pass')) {
      if (checkAt !== -1 && events[checkAt].status === 'fail' && !p.chosen.has('retry-step')) {
        return p.tag(p.ask('the setup check failed', ['retry-step', 'halt']));
      }
      const argv = ['scripts/concertino/assert-phase.sh', 'setup', state.worktree, state.ticket];
      const answer = p.run('setup-check', 'the worktree is not checked yet', argv,
        argv[0] + ' setup "' + state.worktree + '" "' + state.ticket + '"', {}, 'a gate.result pass for phase:setup');
      return Object.assign(answer, { part: 'setup' });
    }
    if (!state.premise && events.some(isRecord('premise'))) {
      return p.write('premise', 'the premise record cannot be read any more', since);
    }
    const designTicket = !!state.premise && state.premise.type === 'design';
    if (designTicket && !planned && !verdict) {
      const raised = p.asked.some((r) => p.byOrchestrator(r));
      if (!raised || !events.some((e, i) => i > start && isRecord('design-questions')(e))) {
        return p.write('design-questions', 'a design ticket\'s open questions are not all raised', since, forState);
      }
      if (!state.triage || !events.some((e, i) => i > start && isRecord('design-triage')(e))) {
        return p.write('design-triage', 'the answered questions are not triaged', since, inputs);
      }
      if (state.triage.outcome === 'no-code') {
        return p.tag(ctx.finished('no answer leaves anything to build', { next_part: 'cleanup (not covered)' }));
      }
    }
    if ((!planned && !verdict) || !state.planned) {
      return p.write('plan', 'there is no recorded plan', since,
        Object.assign({ triage: designTicket && state.triage ? state.triage.path : null }, forState));
    }
    if (!verdict) return review('the plan has no design review');
    if (reply) return review('the skeptic\'s question was answered');
    // A passing or carried verdict the gate module did not count is none.
    if (!state.hasReport(verdict) || verdict.verdict === 'CONFIRM' || verdict.carried === true) {
      return review('the design verdict does not count');
    }
    if (verdict.verdict !== 'REFUTE') {
      if (p.chosen.has('retry-review')) return review('a recorded answer asks for another review');
      return p.ask('the design review ended with ' + verdict.verdict, ['retry-review', 'halt'], 'design');
    }
    const used = window.filter((e) => isDesign(e) && e.verdict === 'REFUTE' && state.hasReport(e)).length;
    const limit = state.limits.design + window.filter((e) => e.kind === 'budget.grant' && e.gate === 'design')
      .reduce((sum, e) => sum + (Number(e.rounds) || 0), 0);
    const extend = p.lasting.filter((r) => p.picked(r).includes(DESIGN_OPTIONS[1])).pop();
    if (extend && !events.slice(events.indexOf(extend.answer) + 1).some((e) => e.kind === 'budget.grant' && e.gate === 'design')) {
      const grant = emitCommand('budget.grant', {
        ticket: state.ticket, role: 'orchestrator', gate: 'design', rounds: 1, reason: 'owner-extension',
        escalation_id: extend.event.escalation_id,
      });
      if (grant.unsafe) return p.ask('the run\'s record holds an unsafe value in ' + grant.unsafe, ctx.problemOptions);
      return p.tag(build('run', null, 'design', 'the answer grants one more round and no grant is recorded',
        { command: grant.command, argv: grant.argv, timeout_ms: 120000 }, 'a budget.grant event for the design gate'));
    }
    // A limit that cannot be read is used up.
    if (!(used < limit)) return p.ask('the design review refused ' + used + ' of ' + limit + ' rounds', DESIGN_OPTIONS, 'design');
    if (recordedAfter('revise') && some(changes())) return review('the plan was revised after the refusal');
    return p.write('revise', 'the design review refused (' + used + ' of ' + limit + ' rounds)', since,
      Object.assign({ report: verdict.ref }, inputs));
  }

  if (fixOwed) {
    return p.write('fix-tasks', 'the refusal is carried and its fixes are not in the tasks', since,
      Object.assign({ report: verdict.ref }, inputs));
  }
  if (list === 'write') {
    return p.write('record-list', 'the confirmation has a Fix before merge list', since,
      Object.assign({ report: verdict.ref }, inputs));
  }
  if (list) {
    if (p.chosen.has('retry-step')) return review('a recorded answer asks for another review');
    if (list === 'outside') {
      return p.ask('something outside the planning folder changed since the confirmation with a list', ['retry-step', 'halt']);
    }
    const verdictsAt = events.map((e, i) => (i > start && isDesign(e) ? i : -1)).filter((i) => i !== -1);
    const led = verdictsAt.filter((at, n) => n + 1 < verdictsAt.length && listed(events[at])
      && events.slice(at + 1, verdictsAt[n + 1]).some(isRecord('record-list'))).length;
    if (led >= ctx.tries) {
      return p.ask('the lists of ' + led + ' design confirmations each led to another review', ['retry-step', 'halt']);
    }
    return review('the list changed more than a list may');
  }

  // A replan owes one executor run, whether or not it changes anything.
  const runs = events.filter((e, i) => i > voidAt && isExecutor(e)).length;
  if (runs >= ctx.tries && !p.chosen.has('retry-executor')) {
    return p.ask('the executor returned no result for the reviewed plan after ' + runs + ' runs', ['retry-executor', 'halt']);
  }
  return p.tag(ctx.resumeExecutor('the plan was reviewed again for added scope, which is not built', 'evaluator', {}));
}

module.exports = { setup, planning, replanOf, isNewDelivery };
