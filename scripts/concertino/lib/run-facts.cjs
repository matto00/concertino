// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/run-facts.cjs (the next sync overwrites local edits)
'use strict';

// CON-361: which agents are out, which came back and which question each answer
// belongs to, from a run's log alone; and which of those facts are missing.
//
// Usage: node run-facts.cjs <main checkout> <ticket>
// Prints one `RUN-FACT missing: ...` line per gap. Always exits 0: not a gate.

const fs = require('fs');
const path = require('path');

const ROLES = ['executor', 'evaluator', 'skeptic', 'auditor'];
const REWORK_ROLES = ['executor', 'evaluator', 'skeptic'];
const EXTEND_RE = /^extend-(design|evaluator|final)-gate$/;

function findLast(list, test) {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return list[i];
  return undefined;
}

const given = (value) => (value === undefined || value === null || value === '' ? null : String(value));

// One slot per spawn or resume, in log order, closed by the return it pairs
// with. A hook return (role=script) knows the agent id; an orchestrator return
// is only the backstop for a hook that did not fire.
function joinAgents(events) {
  const fromHook = (e) => e.kind === 'agent.return' && e.role === 'script' && given(e.agent_id) !== null;
  const everReturned = new Set(events.filter(fromHook).map((e) => String(e.agent_id)));
  const returned = new Set();
  const slots = [];
  for (const ev of events) {
    if (!ROLES.includes(ev.agent)) continue;
    if (ev.kind === 'agent.spawn' || ev.kind === 'agent.resume') {
      const resume = ev.kind === 'agent.resume';
      const stated = resume ? given(ev.agent_id) : null;
      slots.push({ event: ev, agent: ev.agent, resume, stated, id: stated, closed: false, hooked: false, outcome: null });
    } else if (fromHook(ev)) {
      const id = String(ev.agent_id);
      const mine = slots.filter((s) => s.agent === ev.agent);
      let slot = findLast(mine, (s) => s.id === id && !s.hooked);
      if (!slot) {
        const latest = findLast(mine, (s) => !s.hooked);
        if (latest && (latest.id === null || !everReturned.has(latest.id)) && (!returned.has(id) || latest.resume)) slot = latest;
      }
      // No slot: a second stop of the same turn.
      if (slot) Object.assign(slot, { id, closed: true, hooked: true, outcome: ev.outcome });
      returned.add(id);
    } else if (ev.kind === 'agent.return') {
      const latest = findLast(slots, (s) => s.agent === ev.agent);
      if (latest && !latest.closed) {
        Object.assign(latest, { closed: true, outcome: ev.outcome });
        if (latest.id === null) latest.id = given(ev.agent_id);
      }
    }
  }
  return slots;
}

// `sub_questions` and `sub_answers` are JSON-encoded strings in the log.
function listOf(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

const where = (e) => `${e.kind} of ${e.agent} at t=${e.t}`;

function answerGaps(events) {
  const gaps = [];
  const raises = new Map();
  let lastRaise = null;
  events.forEach((ev, i) => {
    if (ev.kind === 'escalation.raised') {
      lastRaise = ev;
      if (ev.escalation_id) raises.set(ev.escalation_id, ev);
    } else if (ev.kind === 'budget.grant') {
      if (!ev.reason) gaps.push(`reason on budget.grant at t=${ev.t}`);
    } else if (ev.kind === 'escalation.answered' && ev.answer_source !== 'form-hook') {
      const raise = ev.escalation_id ? raises.get(ev.escalation_id) : lastRaise;
      if (!ev.escalation_id && raise && raise.escalation_id) gaps.push(`escalation_id on the answer at t=${ev.t}`);
      const asked = raise ? listOf(raise.sub_questions).length : 0;
      const subs = listOf(ev.sub_answers);
      if (subs.length < asked) gaps.push(`${asked - subs.length} of ${asked} sub_answers on the answer at t=${ev.t}`);
      for (const value of [ev.answer, ...subs]) {
        const token = EXTEND_RE.exec(String(value).trim());
        if (token && !events.slice(i + 1).some((e) => e.kind === 'budget.grant' && e.gate === token[1])) {
          gaps.push(`budget.grant for the ${token[1]} gate after the answer at t=${ev.t}`);
        }
      }
    }
  });
  return gaps;
}

// The gaps in one run's events, as text.
function missingFacts(events) {
  const gaps = [];
  const slots = joinAgents(events);
  const start = findLast(events, (e) => e.kind === 'run.start' && e.harness);
  // Only Claude Code has the hook that records ids and returns.
  const hooked = !start || start.harness === 'claude-code';
  const recorded = events.some((e) => e.kind === 'run.cost' || (e.kind === 'agent.return' && e.role === 'script'));
  if (hooked && !recorded && slots.length) {
    gaps.push('agent returns and ids: usage recording did not run (no run.cost event or hook return)');
  }
  let afterPr = false;
  const bySpawn = new Map(slots.map((s) => [s.event, s]));
  for (const ev of events) {
    if (ev.kind === 'pr') afterPr = true;
    const slot = bySpawn.get(ev);
    if (!slot) continue;
    if (!ev.gate) gaps.push(`gate on ${where(ev)}`);
    if (slot.resume && !slot.stated) gaps.push(`agent_id on ${where(ev)}`);
    else if (slot.stated && slot.id !== slot.stated) gaps.push(`the right agent_id on ${where(ev)}: it states ${slot.stated}, ${slot.id} returned`);
    if (afterPr && REWORK_ROLES.includes(slot.agent) && !ev.reason) gaps.push(`reason on ${where(ev)}, after the PR`);
    if (!hooked || !recorded) continue;
    if (!slot.closed) gaps.push(`return for ${where(ev)}`);
    else if (slot.id === null) gaps.push(`agent id for ${where(ev)}`);
  }
  return gaps.concat(answerGaps(events));
}

function readEvents(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const events = [];
  for (const line of raw.split('\n')) {
    try {
      const ev = JSON.parse(line);
      if (ev && typeof ev === 'object') events.push(ev);
    } catch { /* blank, half-written or not JSON */ }
  }
  return events;
}

if (require.main === module) {
  const [root, ticket] = process.argv.slice(2);
  // The pattern also keeps a ticket from walking out of the runs directory.
  if (root && /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/.test(ticket || '')) {
    const events = readEvents(path.join(root, '.concertino', 'runs', ticket.toUpperCase(), 'events.jsonl'));
    for (const gap of missingFacts(events)) console.log('RUN-FACT missing: ' + gap);
  }
}

module.exports = { joinAgents, missingFacts, readEvents };
