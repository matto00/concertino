'use strict';

// CON-328: `concertino report rounds` — review rounds per delivered ticket,
// gate re-runs after the PR, and defects found after merge, from the local
// event logs and a defect list. Read only.

const fs = require('fs');
const path = require('path');
const { withoutRepeats } = require('../../core/scripts/lib/verdict-repeats.cjs');
const { readEvents, stackMembers } = require('../../core/scripts/lib/gate-verdicts.cjs');
const { resolveOut, bold, dim } = require('./shared');

const GATES = [
  ['design', 'design skeptic'],
  ['evaluator', 'evaluator'],
  ['final', 'final skeptic'],
  ['other', 'skeptic, no gate recorded'],
];
const REFUSALS = ['REFUTE', 'FAIL'];
const DAY_MS = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const isReview = (e) => e.kind === 'verdict' && (e.role === 'skeptic' || e.role === 'evaluator');
const gateOf = (e) => (e.role === 'evaluator' ? 'evaluator' : (e.gate === 'design' || e.gate === 'final' ? e.gate : 'other'));

// The delivered tickets, ordered by first delivery, each with its events.
function deliveredTickets(runsDir, { since, first } = {}) {
  const found = [];
  for (const name of fs.readdirSync(runsDir)) {
    let events;
    try { events = readEvents(path.join(runsDir, name, 'events.jsonl')); } catch { continue; }
    const times = events.filter((e) => e.kind === 'run.end' && e.status === 'delivered' && Number.isFinite(e.t)).map((e) => e.t);
    if (!times.length || stackMembers(events, name)) continue;
    found.push({ ticket: name.toUpperCase(), delivered: Math.min(...times), events: withoutRepeats(events) });
  }
  found.sort((a, b) => a.delivered - b.delivered || (a.ticket < b.ticket ? -1 : 1));
  const chosen = since ? found.filter((t) => dayOf(t.delivered) >= since) : found;
  return first ? chosen.slice(0, first) : chosen;
}

// A run is a run.start and what follows it, up to the next one.
function runsOf(events) {
  const runs = [[]];
  for (const e of events) {
    if (e.kind === 'run.start') runs.push([]);
    runs[runs.length - 1].push(e);
  }
  return runs.filter((r) => r.length);
}

function reviewedAfterPr(events) {
  const pr = events.findIndex((e) => e.kind === 'pr');
  return pr === -1 ? null : events.slice(pr + 1).some(isReview);
}

function share(results) {
  const opened = results.filter((r) => r !== null);
  return { rerun: opened.filter(Boolean).length, opened: opened.length, without: results.length - opened.length };
}

function buildRounds(tickets) {
  const gates = {};
  const classes = {};
  let reviews = 0;
  let classed = 0;
  for (const t of tickets) {
    for (const e of t.events.filter(isReview)) {
      const gate = gates[gateOf(e)] || (gates[gateOf(e)] = { verdicts: 0, refusals: 0 });
      gate.verdicts += 1;
      if (REFUSALS.includes(e.verdict)) gate.refusals += 1;
      reviews += 1;
      if (!Array.isArray(e.findings)) continue;
      classed += 1;
      for (const f of e.findings) classes[f.class] = (classes[f.class] || 0) + 1;
    }
  }
  return {
    delivered: tickets.length,
    from: tickets.length ? dayOf(tickets[0].delivered) : null,
    to: tickets.length ? dayOf(tickets[tickets.length - 1].delivered) : null,
    gates,
    reviews,
    classed,
    classes,
    afterPr: {
      tickets: share(tickets.map((t) => reviewedAfterPr(t.events))),
      runs: share([].concat(...tickets.map((t) => runsOf(t.events).map(reviewedAfterPr)))),
    },
  };
}

// `<ticket> <defect ticket> <created date>` lines; `# window:`, `# rule:` and
// `# unclear: <ticket> ...` comments. Any other line is an error, never skipped.
function parseDefects(text) {
  const out = { defects: [], window: '', rules: [], unclear: new Set() };
  text.split('\n').forEach((line, i) => {
    const comment = /^#\s*(window|rule|unclear):\s*(.*)$/.exec(line);
    if (comment) {
      if (comment[1] === 'window') out.window = comment[2];
      else if (comment[1] === 'rule') out.rules.push(comment[2]);
      else (comment[2].match(/[A-Za-z][A-Za-z0-9_]*-\d+|#\d+/g) || []).forEach((id) => out.unclear.add(id.toUpperCase()));
      return;
    }
    if (line.startsWith('#') || !line.trim()) return;
    const [ticket, defect, created, rest] = line.trim().split(/\s+/);
    if (rest !== undefined || !DATE.test(created || '')) {
      throw new Error(`defect list line ${i + 1} is not "<ticket> <defect ticket> <created date>"`);
    }
    out.defects.push({ ticket: ticket.toUpperCase(), defect: defect.toUpperCase(), created });
  });
  const dates = out.window.match(/\d{4}-\d{2}-\d{2}/g);
  if (!dates) throw new Error('the defect list has no "# window:" line with dates');
  out.end = dates.sort()[dates.length - 1];
  return out;
}

function buildDefects(tickets, list) {
  const delivery = new Map(tickets.map((t) => [t.ticket, dayOf(t.delivered)]));
  const counted = list.defects.filter((d) => delivery.has(d.ticket));
  const within = (days) => counted.filter((d) => daysBetween(delivery.get(d.ticket), d.created) <= days).length;
  const observed = [...delivery.values()].map((day) => Math.max(0, daysBetween(day, list.end)));
  return {
    count: counted.length,
    within1: within(1),
    within2: within(2),
    window: list.window,
    unclear: list.unclear.size,
    observed: observed.length
      ? { min: Math.min(...observed), max: Math.max(...observed), mean: observed.reduce((a, b) => a + b, 0) / observed.length }
      : null,
  };
}

const per = (n, of, scale = 1) => (of ? (n * scale / of).toFixed(scale === 1 ? 2 : 1) : 'n/a');
const percent = ({ rerun, opened }) => `${rerun} of ${opened} (${opened ? Math.round(rerun * 100 / opened) + '%' : 'n/a'})`;

function renderRounds(r, defects) {
  const n = r.delivered;
  const lines = [bold('concertino report rounds'), ''];
  lines.push(`delivered tickets: ${n}` + (n ? ` (first delivery ${r.from} to ${r.to})` : ''));
  if (!n) return lines.join('\n');

  lines.push('', bold('review verdicts per delivered ticket') + dim(' (retried emits dropped)'));
  for (const [key, label] of GATES) {
    const g = r.gates[key];
    if (g) lines.push(`  ${label}: ${per(g.verdicts, n)} (refusals ${per(g.refusals, n)})`);
  }
  const refusals = Object.values(r.gates).reduce((sum, g) => sum + g.refusals, 0);
  lines.push(`  all: ${per(r.reviews, n)} (refusals ${per(refusals, n)})`);

  lines.push('', bold('gate re-runs after the PR') + dim(' (a skeptic or evaluator verdict after the pr event)'));
  lines.push(`  tickets: ${percent(r.afterPr.tickets)} that opened a PR, ${r.afterPr.tickets.without} with no pr event`);
  lines.push(`  runs: ${percent(r.afterPr.runs)} that opened a PR, ${r.afterPr.runs.without} with no pr event`);

  lines.push('', bold('finding classes'));
  const classes = Object.entries(r.classes).map(([name, count]) => `${name} ${count}`).join(', ');
  lines.push(r.classed
    ? `  ${classes || 'no finding'} (in ${r.classed} of ${r.reviews} review verdicts that record findings)`
    : '  none recorded');

  lines.push('', bold('defects found after merge'));
  if (!defects) {
    lines.push('  not measured (no --defects list)');
    return lines.join('\n');
  }
  lines.push(`  ${defects.count} on these tickets: ${per(defects.count, n, 100)} per 100 delivered tickets`);
  lines.push(`  created within 1 day of delivery: ${per(defects.within1, n, 100)} per 100; within 2 days: ${per(defects.within2, n, 100)} per 100`);
  lines.push(`  window: ${defects.window}`);
  lines.push(`  unclear cases, not counted: ${defects.unclear}`);
  const o = defects.observed;
  lines.push(`  days of observation after delivery: ${o.min} to ${o.max}, mean ${o.mean.toFixed(1)}`);
  lines.push('  Figures with different observation time are not directly comparable.');
  return lines.join('\n');
}

function optionValue(args, name) {
  if (args[name] === undefined) return undefined;
  if (args[name] === true || args[name] === '') throw new Error(`--${name} needs a value: --${name}=<value>`);
  return args[name];
}

function runRounds(args) {
  const runs = optionValue(args, 'runs');
  const runsDir = runs ? path.resolve(runs) : path.join(resolveOut(args), '.concertino', 'runs');
  const since = optionValue(args, 'since');
  if (since && !DATE.test(since)) throw new Error('--since needs a date, YYYY-MM-DD');
  const first = optionValue(args, 'first');
  if (first !== undefined && !/^[1-9][0-9]*$/.test(first)) throw new Error('--first needs a positive number');
  const file = optionValue(args, 'defects');
  const list = file ? parseDefects(fs.readFileSync(file, 'utf8')) : null;
  const tickets = deliveredTickets(runsDir, { since, first: first && Number(first) });
  console.log(renderRounds(buildRounds(tickets), list && buildDefects(tickets, list)));
}

module.exports = { runRounds, deliveredTickets, buildRounds, parseDefects, buildDefects, renderRounds };
