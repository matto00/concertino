'use strict';

// Tokens per merged ticket (CON-265), a pure function of the event logs. Used
// by `concertino report tokens` and the dashboard's METRICS panel.
//
// The four token kinds are never added together: every figure is a set of
// { input, cacheWrite, cacheRead, output }. Missing is not zero: a merged
// ticket whose records are absent, partial or in the old inflated form is
// "unknown", counted and listed but never averaged.

const KINDS = [
  { key: 'input', field: 'input_tokens', label: 'in' },
  { key: 'cacheWrite', field: 'cache_creation_tokens', label: 'cache-write' },
  { key: 'cacheRead', field: 'cache_read_tokens', label: 'cache-read' },
  { key: 'output', field: 'output_tokens', label: 'out' },
];
// Every merged ticket has these; the auditor only when the log shows one ran.
const REQUIRED_ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic'];
// Roles that are spawned as sub-agents, so their spawns can be checked.
const SUBAGENT_ROLES = ['executor', 'evaluator', 'skeptic', 'auditor'];

const zero = () => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });

function addInto(target, source) {
  for (const { key } of KINDS) target[key] += source[key];
  return target;
}

function bump(map, name, source) {
  if (!map[name]) map[name] = zero();
  addInto(map[name], source);
}

function kindsOfEvent(ev) {
  const out = zero();
  for (const { key, field } of KINDS) out[key] = Number(ev[field]) || 0;
  return out;
}

// Role agents with a trace and no usage event anywhere (a later firing may
// have attributed one), each with the whole time it was seen running.
function unattributedAgents(traces, runs) {
  const recorded = new Set();
  for (const run of runs) {
    for (const ev of run.events || []) {
      if (ev.kind === 'run.cost' && ev.scope === 'agent') recorded.add(String(ev.agent_id));
    }
  }
  const agents = new Map();
  for (const t of traces) {
    const id = String(t.agent_id);
    if (recorded.has(id) || !Number.isFinite(t.first) || !Number.isFinite(t.last)) continue;
    const seen = agents.get(id);
    agents.set(id, { role: t.role, first: Math.min(t.first, seen ? seen.first : t.first), last: Math.max(t.last, seen ? seen.last : t.last) });
  }
  return [...agents.values()];
}

// The members of a PR stack's own run, or null for a ticket's run. As in
// core/scripts/lib/stack-run.sh: a STACK-<n> id AND a last run.start naming
// members, so no ticket can pass for a stack.
function stackMembers(ticket, events) {
  if (!/^STACK-[0-9]+$/i.test(String(ticket))) return null;
  const start = events.filter((e) => e.kind === 'run.start').pop();
  return start && start.stack ? String(start.stack).split(',') : null;
}

// Why a ticket's own records may not be its whole cost because of a stack, or
// null. A stack is reviewed once, under its own run, so a ticket that landed
// through one is short of that review. A held ticket runs no final gate of its
// own, so only one passed since its last offer shows it was delivered alone; a
// landing that was never recorded looks the same as none.
function stackReason(events, stacks) {
  const landed = events.filter((e) => e.kind === 'stack.landed').pop();
  if (landed) return 'landed through ' + landed.stack + ', whose shared review is not in its records';
  const offer = events.filter((e) => e.kind === 'stack.offer').pop();
  if (!offer) return null;
  const alone = events.some((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final' && e.verdict === 'CONFIRM' && e.t > offer.t);
  if (alone) return null;
  const named = offer.stack || stacks.join(', ');
  return 'offered to a stack' + (named ? ' (' + named + ')' : '') + ' with no final gate of its own since, so it may have landed through one';
}

// The stack runs and their usage, which is in no ticket's figures.
function stackUsage(stackRuns) {
  const runs = stackRuns.map(({ ticket, members, events }) => {
    const counted = events.filter((e) => e.kind === 'run.cost' && Number(e.usage_v) === 2);
    return { ticket, members, tokens: counted.length ? counted.reduce((sum, e) => addInto(sum, kindsOfEvent(e)), zero()) : null };
  });
  const known = runs.filter((r) => r.tokens);
  return { runs, tokens: known.length ? known.reduce((sum, r) => addInto(sum, r.tokens), zero()) : null };
}

// One merged ticket's entry, or null when the ticket is not merged. `stacks`
// are the stack runs that name it.
function ticketEntry(ticket, events, lost, stacks) {
  const delivered = events.filter((e) => e.kind === 'run.end' && e.status === 'delivered');
  if (!delivered.length) return null;

  const starts = events.filter((e) => e.kind === 'run.start').sort((a, b) => a.t - b.t);
  const speed = (starts.length && starts[starts.length - 1].speed) || 'unknown';
  const usage = events.filter((e) => e.kind === 'run.cost');
  const counted = usage.filter((e) => Number(e.usage_v) === 2);

  const reasons = [];
  if (!counted.length) reasons.push('no usage records');
  if (usage.length > counted.length) reasons.push('has records in the old, inflated form');
  if (counted.length) {
    const required = REQUIRED_ROLES.slice();
    if (events.some((e) => (e.kind === 'agent.spawn' && e.agent === 'auditor') || (e.kind === 'verdict' && e.role === 'auditor'))) {
      required.push('auditor');
    }
    for (const role of required) {
      if (!counted.some((e) => e.role === role)) reasons.push('no record for ' + role);
    }
    for (const role of SUBAGENT_ROLES) {
      const spawned = events.filter((e) => e.kind === 'agent.spawn' && e.agent === role).length;
      const recorded = new Set(counted.filter((e) => e.role === role && e.scope === 'agent').map((e) => String(e.agent_id))).size;
      if (recorded < spawned) reasons.push(role + ': ' + recorded + ' of ' + spawned + ' spawned agents recorded');
    }
  }

  const stacked = stackReason(events, stacks);
  if (stacked) reasons.push(stacked);

  // A role agent that no ticket could be found for, running during this
  // ticket's run, may have been this ticket's.
  const from = starts.length ? starts[0].t : Math.min(...events.map((e) => e.t));
  const to = Math.max(...delivered.map((e) => e.t));
  const during = lost.filter((a) => a.first <= to && a.last >= from);
  for (const a of during) reasons.push('an unattributed ' + a.role + ' agent ran during it');
  const flags = { unattributedDuring: during.length };

  if (reasons.length) {
    return { ticket, speed, status: 'unknown', reasons, tokens: null, byRole: null, byRoleModel: null, ...flags };
  }
  const tokens = zero();
  const byRole = {};
  const byRoleModel = {};
  for (const ev of counted) {
    const kinds = kindsOfEvent(ev);
    addInto(tokens, kinds);
    // A helper's usage belongs to the role that spawned it, though its record
    // is not that role's own (the completeness checks above go by `role`).
    const owner = ev.spawned_by || ev.role;
    bump(byRole, owner, kinds);
    if (!byRoleModel[owner]) byRoleModel[owner] = {};
    bump(byRoleModel[owner], ev.model || 'unknown', kinds);
  }
  return { ticket, speed, status: 'complete', reasons: [], tokens, byRole, byRoleModel, ...flags };
}

// Totals over complete tickets divided by their number; null with none.
function average(total, count) {
  if (!count) return null;
  const out = zero();
  for (const { key } of KINDS) out[key] = total[key] / count;
  return out;
}

function summarise(entries) {
  const complete = entries.filter((e) => e.status === 'complete');
  const total = complete.reduce((sum, e) => addInto(sum, e.tokens), zero());
  return { merged: entries.length, complete: complete.length, unknown: entries.length - complete.length, average: average(total, complete.length) };
}

// `runs` is any iterable of { ticket, events }. A role average is that role's
// total over ALL complete tickets, so the roles add up to the overall average.
// `traces` are the lines of usage-unattributed.jsonl.
function computeTokenMetrics(runs, traces) {
  const tickets = [];
  const all = [...(runs || [])];
  const lost = unattributedAgents(traces || [], all);
  // A stack run is not a ticket: it is set apart before anything is counted.
  const stackRuns = [];
  const ticketRuns = [];
  for (const run of all) {
    const events = run.events || [];
    const members = stackMembers(run.ticket, events);
    if (members) stackRuns.push({ ticket: run.ticket, members, events });
    else ticketRuns.push({ ticket: run.ticket, events });
  }
  for (const { ticket, events } of ticketRuns) {
    const holding = stackRuns.filter((s) => s.members.includes(ticket)).map((s) => s.ticket);
    const entry = ticketEntry(ticket, events, lost, holding);
    if (entry) tickets.push(entry);
  }
  stackRuns.sort((a, b) => String(a.ticket).localeCompare(String(b.ticket), 'en', { numeric: true }));
  tickets.sort((a, b) => String(a.ticket).localeCompare(String(b.ticket), 'en', { numeric: true }));

  const complete = tickets.filter((e) => e.status === 'complete');
  const roleTotals = {};
  const modelTotals = {};
  for (const e of complete) {
    for (const [role, kinds] of Object.entries(e.byRole)) bump(roleTotals, role, kinds);
    for (const [role, models] of Object.entries(e.byRoleModel)) {
      if (!modelTotals[role]) modelTotals[role] = {};
      for (const [model, kinds] of Object.entries(models)) bump(modelTotals[role], model, kinds);
    }
  }
  const perTicket = (totals) => Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, average(v, complete.length)]));

  const speeds = [...new Set(tickets.map((e) => e.speed))].sort();
  return Object.assign(summarise(tickets), {
    byRole: perTicket(roleTotals),
    byRoleModel: Object.fromEntries(Object.entries(modelTotals).map(([role, models]) => [role, perTicket(models)])),
    bySpeed: Object.fromEntries(speeds.map((s) => [s, summarise(tickets.filter((e) => e.speed === s))])),
    unattributed: { agents: lost.length, tickets: tickets.filter((e) => e.unattributedDuring).map((e) => e.ticket) },
    stacks: stackUsage(stackRuns),
    tickets,
  });
}

function formatCount(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.round(n));
}

// "in 1.2k · cache-write 30.0k · cache-read 1.4M · out 8.0k". Takes the shape
// above, or the reducer's run.tokens keys through `names`.
function formatKinds(kinds, names) {
  return KINDS.map(({ key, label }) => label + ' ' + formatCount(kinds[names ? names[key] : key] || 0)).join(' · ');
}

module.exports = { computeTokenMetrics, formatKinds, formatCount, KINDS };
