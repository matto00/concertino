'use strict';

// Replays saved run logs through `decide`: at each step the run took, what
// would `next` have said, given only what was on record before it?
//
//   node lib/next/replay.js <folder of <ticket>/events.jsonl> [--out=FILE] [--show=N]
//
// Prints counts and kinds only. --show=N also prints, for row N, the runs and
// log positions behind it: private, never to be committed.
//
// Old logs lack some facts, so this file infers them (INFERENCES) and leaves
// some steps out (EXCLUSIONS). Each predicate sees only the log.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { joinAgents, readEvents } = require('../../core/scripts/lib/run-facts.cjs');
const { decide } = require('./decide');
const { gateStatus } = require('./facts');
const verdicts = require('./verdicts');
const answers = require('./answers');
const { CATEGORIES, EXPLAINED, explain } = require('./replay-explained');

const LIMITS = { design: 2, evaluator: 3, final: 2 };
const STEP_AGENTS = ['executor', 'evaluator', 'skeptic', 'auditor'];
// The only log values the list may print; anything else is shown as "other".
const PRINTABLE = new Set([...STEP_AGENTS, 'design', 'final', 'evaluator', 'PASS', 'FAIL', 'CONFIRM', 'REFUTE', 'BLOCKER',
  'ESCALATION', 'MERGED', 'ESCALATE', 'STALE', 'BASE-MOVED', 'auditor', 'escalation.raised', 'pr', 'run.end', 'extend-design-gate', 'extend-evaluator-gate', 'extend-final-gate',
  'proceed-to-execution', 'proceed-to-delivery', 'halt']);
const printable = (value) => (PRINTABLE.has(value) ? value : 'other');

const INFERENCES = {
  return: 'an agent is taken to have returned, with a result, before the next step',
  gate: 'a skeptic spawn that states no gate takes it from the next skeptic verdict',
  change: 'code is taken to have changed since a verdict exactly when an executor ran after it',
  report: 'a verdict that names a report is taken to have one',
  clean: 'the worktree was clean at each review',
  grant: 'an answer choosing an extension is taken to have granted one round',
  owner: 'an answer by a person that chose the option passing a refused review is taken to be the owner\'s verified form answer (old logs have no transcript to check)',
  tree: 'the tree is taken to be clean, with code committed once an executor has run',
  notes: 'a `Fix before merge` list is taken to have been applied with no other change, and no change folder to have been archived',
  setup: 'the setup check is taken to have passed',
  budget: 'the limits are taken to be 2 design, 3 evaluator and 2 final refusals (the default speed)',
};

const EXCLUSIONS = {
  'before-building': 'planning: a step before the first executor spawn',
  'design-review': 'planning: a design-gate review',
  'gate-unknown': 'a skeptic spawn with no stated gate and no later verdict to take it from',
  'sub-agent-question': 'a question a sub-agent raised: no log records that it returned one',
  'follow-up-question': 'follow-up triage, which is delivery',
  'no-run-start': 'the log holds no run.start',
  'after-run-end': 'the run had ended',
  delivery: 'both reviews\' latest verdicts pass and no executor has run since, and either a pull request exists or the step is a question',
};

// EXCLUSIONS.delivery, from the log alone.
function inDelivery(all, i) {
  const before = all.slice(0, i);
  const at = (test) => before.map(test).lastIndexOf(true);
  const evaluator = at((e) => verdicts.gateOf(e) === 'evaluator');
  const final = at((e) => verdicts.gateOf(e) === 'final');
  const executor = at((e) => e.agent === 'executor' && /^agent\.(spawn|resume)$/.test(e.kind));
  const pass = evaluator !== -1 && before[evaluator].verdict === 'PASS' && final !== -1 && before[final].verdict === 'CONFIRM'
    && executor < evaluator && executor < final;
  return pass && (all[i].kind === 'escalation.raised' || before.some((e) => e.kind === 'pr'));
}

// The log as it would have read with the facts a current run records.
function withInferred(prefix, report) {
  const out = [];
  for (const ev of prefix) {
    out.push(ev.kind === 'verdict' ? Object.assign({}, ev, { clean: true }, ev.ref ? { ref: report } : {}) : ev);
    // CON-343: records old logs never had. The setup check is taken to have
    // passed, and (the `notes` inference) a design list to have been applied.
    if (ev.kind === 'run.start') out.push({ t: ev.t, kind: 'gate.result', gate: 'phase:setup', status: 'pass' });
    if (ev.kind === 'verdict' && ev.gate === 'design') {
      out.push({ t: ev.t, kind: 'evidence', role: 'orchestrator', label: 'step-record-list' });
    }
    if (ev.kind !== 'escalation.answered') continue;
    for (const value of answers.values(ev)) {
      const gate = /^extend-(evaluator|final)-gate$/.exec(value);
      if (gate) out.push({ t: ev.t, kind: 'budget.grant', gate: gate[1], rounds: 1 });
    }
  }
  for (const slot of joinAgents(out)) {
    if (!slot.closed) out.push({ t: slot.event.t, kind: 'agent.return', role: 'orchestrator', agent: slot.agent, outcome: 'finished' });
  }
  return out;
}

// The option that passes each gate's refusal.
const PASSES = { design: 'proceed-to-execution', evaluator: 'proceed-past-evaluation', final: 'proceed-to-delivery' };
const gateNamed = (e) => (e.kind === 'verdict' && e.gate === 'design' ? 'design' : verdicts.gateOf(e));

// The INFERENCES.owner rule, for a log with no transcripts: what `gather` would
// report as the gates' status and as `ownerCleared` if every answer by a person
// were a verified one. Never used to decide a live run.
function inferOwner(events, status) {
  // As the gate check: only the latest question offering the option, after the verdict.
  const ownerCleared = (list, at, gate) => {
    const token = PASSES[gate];
    const raise = list.slice(at + 1).filter((e) => e.kind === 'escalation.raised' && answers.offers(e, token)).pop();
    const hit = raise && answers.raises(list).find((r) => r.event === raise);
    if (!hit || !hit.answer || hit.answer.answer_source === 'driver' || !answers.values(hit.answer).includes(token)) return null;
    return { sha: list[at].head_sha || '', raise };
  };
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
  const gates = Object.assign({}, status);
  for (const gate of Object.keys(PASSES)) {
    const at = events.map(gateNamed).lastIndexOf(gate);
    if (gates[gate] === 'fail' && at > start && ownerCleared(events, at, gate)) gates[gate] = 'override';
  }
  return { gates, ownerCleared };
}

function stateBefore(all, i, report, dirs) {
  const events = withInferred(all.slice(0, i), report);
  const ranAfter = (at) => events.some((e, j) => j > at && e.agent === 'executor' && /^agent\.(spawn|resume)$/.test(e.kind));
  const lastVerdict = (test) => events.map((e) => e.kind === 'verdict' && test(e)).lastIndexOf(true);
  const covers = (gate) => !ranAfter(lastVerdict((e) => verdicts.gateOf(e) === gate));
  const owner = inferOwner(events, gateStatus(events, dirs));
  return {
    ticket: 'REPLAY-1',
    events,
    gates: owner.gates,
    ownerCleared: owner.ownerCleared,
    covered: { evaluator: covers('evaluator'), final: covers('final') },
    changedSince: (sha) => ranAfter(lastVerdict((e) => verdicts.gateOf(e) && e.head_sha === sha)),
    isBehind: () => true,
    planningChanges: () => [],
    recordProblem: () => '',
    archivedSince: () => false,
    hasReport: (ev) => !!ev.ref,
    tree: { dirty: false, outside: false, hasCode: events.some((e) => e.agent === 'executor' && e.kind === 'agent.spawn') },
    premise: null, premisePath: null, changeDir: '', planned: false, triage: null,
    limits: LIMITS,
    secondReview: false,
    head: '', worktree: '', branch: '', models: {}, problem: null,
  };
}

// What the run did at position i: { label } or { excluded }, or null when the
// event is not a step.
function actualStep(all, i, built) {
  const ev = all[i];
  if ((ev.kind === 'agent.spawn' || ev.kind === 'agent.resume') && STEP_AGENTS.includes(ev.agent)) {
    let gate = ev.gate;
    if (ev.agent === 'skeptic' && !gate) {
      const verdict = all.find((e, j) => j > i && e.kind === 'verdict' && e.role === 'skeptic');
      gate = verdict && verdict.gate;
      if (!gate) return { excluded: 'gate-unknown' };
    }
    if (ev.agent === 'skeptic' && gate === 'design') return { excluded: 'design-review' };
    if (!built && ev.agent !== 'executor') return { excluded: 'before-building' };
    if (ev.agent === 'auditor') return { label: 'delivery' };
    return { label: ev.agent === 'skeptic' ? 'skeptic/' + printable(gate) : ev.agent, verb: ev.kind === 'agent.resume' ? 'resume' : 'spawn' };
  }
  if (ev.kind === 'escalation.raised') {
    if (!built) return { excluded: 'before-building' };
    if (ev.role !== 'orchestrator' && ev.role !== 'script') return { excluded: 'sub-agent-question' };
    if (answers.offers(ev, 'fold-in')) return { excluded: 'follow-up-question' };
    return { label: 'raise' };
  }
  return null;
}

function predicted(action) {
  // CON-343: setup and planning answers are labelled by their part.
  if (!action.covered || action.part) return { label: action.part };
  if (action.action === 'spawn' || action.action === 'resume') {
    return { label: action.role === 'skeptic' ? 'skeptic/' + action.gate : action.role, verb: action.action };
  }
  if (action.action === 'finished') return { label: action.inputs.status === 'halted' ? 'halt' : 'delivery' };
  if (action.action === 'wait') return { label: 'wait for ' + action.inputs.for };
  return { label: action.action };
}

// Where the run stood, in words the log alone supports.
function context(all, i) {
  const before = all.slice(0, i);
  const last = before.filter((e) => e.kind === 'escalation.answered' || e.kind === 'pr' || /^agent\.(spawn|resume)$/.test(e.kind) || e.kind === 'verdict' || e.kind === 'run.end').pop();
  let after = 'nothing';
  if (last) {
    if (last.kind === 'verdict') {
      after = printable(last.role) + (last.gate ? ' ' + printable(last.gate) : '') + ' ' + printable(last.verdict);
    } else if (last.kind === 'escalation.answered') {
      const picked = answers.values(last).filter((v) => PRINTABLE.has(v) && /^(extend-|proceed-to-|halt$)/.test(v));
      after = 'an answer' + (picked.length ? ' (' + picked.join(', ') + ')' : ' (other)');
    } else if (last.agent) after = 'a ' + printable(last.agent) + ' with no verdict';
    else after = printable(last.kind);
  }
  return 'after ' + after + (before.some((e) => e.kind === 'pr') ? ', PR open' : '');
}

function replay(folder) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'next-replay-'));
  const report = path.join(fs.realpathSync(tmp), 'report.md');
  fs.writeFileSync(report, 'stand-in\n');
  const dirs = [fs.realpathSync(tmp)];
  const total = { logs: 0, steps: 0, agreed: 0, disagreed: 0, verbDiffers: 0, excluded: {} };
  const rows = new Map();
  try {
    for (const name of fs.readdirSync(folder).sort()) {
      const events = readEvents(path.join(folder, name, 'events.jsonl'));
      if (!events.length) continue;
      total.logs++;
      let built = false;
      const started = events.findIndex((e) => e.kind === 'run.start');
      events.forEach((ev, i) => {
        if (ev.kind === 'agent.spawn' && ev.agent === 'executor') built = true;
        const actual = actualStep(events, i, built);
        if (!actual) return;
        if (started === -1 || started > i) actual.excluded = 'no-run-start';
        else if (events.slice(started, i).some((e) => e.kind === 'run.end')) actual.excluded = 'after-run-end';
        if (!actual.excluded && inDelivery(events, i)) actual.excluded = 'delivery';
        if (actual.excluded) { total.excluded[actual.excluded] = (total.excluded[actual.excluded] || 0) + 1; return; }
        total.steps++;
        const action = decide(stateBefore(events, i, report, dirs));
        const said = predicted(action);
        if (said.label === actual.label) {
          total.agreed++;
          if (said.verb && actual.verb && said.verb !== actual.verb) total.verbDiffers++;
          return;
        }
        total.disagreed++;
        // A planning answer is explained as the part was before it had steps.
        const why = String((action.part ? 'the design gate is not passed in this run' : action.why) || '').replace(/\d+/g, 'N');
        const key = [said.label, actual.label, context(events, i), why].join(' | ');
        if (!rows.has(key)) rows.set(key, { said: said.label, did: actual.label, context: context(events, i), why, at: [] });
        rows.get(key).at.push(name + ':' + i);
      });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const list = [...rows.values()].sort((a, b) => b.at.length - a.at.length || (a.said + a.did).localeCompare(b.said + b.did));
  return { total, rows: list };
}

// The checked-in list (docs/next-replay.md). It holds counts and kinds only.
function render({ total, rows }) {
  const lines = ['# `concertino next` against recorded runs', '',
    'Written by `node lib/next/replay.js <folder> --out=docs/next-replay.md`. Do not edit by hand. The logs are private',
    'and not in this repository: this file holds counts and kinds only.', '',
    '## What old logs cannot show', '',
    'These runs were logged before CON-361, so the replay infers:', ''];
  for (const text of Object.values(INFERENCES)) lines.push('- ' + text + '.');
  lines.push('', 'So the replay cannot test: a child that has not returned; an executor that came back with an error, with nothing,',
    'with uncommitted files or with no commit; a commit made by anyone but an executor; a project\'s own limits.', '',
    '## Totals', '',
    '| | count |', '|---|---|',
    '| logs | ' + total.logs + ' |', '| steps compared | ' + total.steps + ' |', '| agreed | ' + total.agreed + ' |',
    '| disagreed | ' + total.disagreed + ' |',
    '| agreed on the role, not on spawn against resume (not counted as disagreeing) | ' + total.verbDiffers + ' |', '',
    '## Steps left out', '', '| steps | why |', '|---|---|');
  for (const [key, count] of Object.entries(total.excluded).sort()) lines.push('| ' + count + ' | ' + EXCLUSIONS[key] + ' |');

  const groups = new Map();
  for (const row of rows) {
    const at = explain(row);
    if (!groups.has(at)) groups.set(at, []);
    groups.get(at).push(row);
  }
  const steps = (list) => list.reduce((sum, r) => sum + r.at.length, 0);
  lines.push('', '## Disagreements', '',
    '**A category is a judgement, not a proof.** These logs do not record commits, return results or limits, so most of',
    'what is called a "bug in that run" cannot be confirmed: read it as the likeliest reading. The second count is the',
    'steps whose claim the log itself shows (a missing verdict, report, answer or gate); each kind below says which.', '',
    '| category | steps | of them shown by the log |', '|---|---|---|');
  for (const [id, name] of Object.entries(CATEGORIES)) {
    const of = rows.filter((r) => (EXPLAINED[explain(r)] || {}).category === id);
    lines.push('| ' + name + ' | ' + steps(of) + ' | ' + steps(of.filter((r) => EXPLAINED[explain(r)].shown)) + ' |');
  }
  lines.push('| unexplained | ' + steps(groups.get(-1) || []) + ' | 0 |');
  for (const [at, list] of [...groups].sort((a, b) => steps(b[1]) - steps(a[1]))) {
    const e = EXPLAINED[at];
    lines.push('', '### ' + steps(list) + ' steps: ' + (e ? CATEGORIES[e.category] : 'UNEXPLAINED'), '', e ? e.text : 'No entry matches.', '',
      e && e.shown ? '*Shown by the log.*' : '*Not confirmed by the log: a judgement.*', '',
      '| steps | next says | the run did | where the run stood |', '|---|---|---|---|');
    const shown = new Map();
    for (const r of list) {
      const key = [r.said, r.did, r.context].join(' | ');
      shown.set(key, (shown.get(key) || 0) + r.at.length);
    }
    for (const [key, count] of [...shown].sort((a, b) => b[1] - a[1])) lines.push('| ' + count + ' | ' + key + ' |');
  }
  lines.push('', '## Spawn against resume', '',
    'Where next and the run name the same role, ' + total.verbDiffers + ' steps differ in spawning a new agent against',
    'resuming one. That is the orchestrator\'s fallback when an agent cannot be resumed, which no log records.');
  return lines.join('\n') + '\n';
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.find((a) => a.startsWith('--' + name + '=')) || '').split('=').slice(1).join('=');
  const folder = args.find((a) => !a.startsWith('--'));
  if (!folder) { console.error('usage: node lib/next/replay.js <folder> [--out=FILE] [--show=N]'); process.exit(1); }
  const result = replay(folder);
  const text = render(result);
  if (flag('out')) fs.writeFileSync(flag('out'), text);
  process.stdout.write(text);
  const show = Number(flag('show'));
  // --show=N counts the rows in the order the replay holds them (most steps first).
  if (show && result.rows[show - 1]) console.log('row ' + show + ': ' + result.rows[show - 1].at.join(' '));
}

module.exports = { replay, render, inferOwner, INFERENCES, EXCLUSIONS };
