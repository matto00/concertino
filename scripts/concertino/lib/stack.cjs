#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/stack.cjs (the next sync overwrites local edits)
'use strict';
// stack.cjs (CON-323): what the stack scripts read from the event logs. It only
// reads; every event is written by emit-event.sh. Node 16 compatible.
//
//   stack.cjs run <root> <id>          the last run.start, as JSON
//   stack.cjs offer <root> <ticket>    the last stack.offer of its current run
//   stack.cjs last-offer <root> <ticket>  the same, of its current delivery: a
//                                      restarted run is still that delivery
//   stack.cjs refused-in <root> <ticket> <stack>  what an earlier stack refused
//   stack.cjs member-of <root> <ticket>  `holds STACK-n` and/or
//                                      `unknown STACK-n` (cannot tell)
//   stack.cjs built <root> <stack>     the last stack.built, as JSON
//   stack.cjs state <root> <stack>     open | partial | landed | abandoned | none
//   stack.cjs ref <root> <ticket> <role>  the report of the role's last verdict
//   stack.cjs has-landed <root> <id> <stack> <pr> [partial]
//   stack.cjs proof <root> <id>        "<commit> <head>" of its last landing
//   stack.cjs final <root> <ticket>    "<verdict> <report>" of its own final gate
//   stack.cjs late-refusal <root> <ticket> <stack> <head>  why its own final gate
//                                      stops that stack, built with it at <head>
//   stack.cjs landed-since-offer <root> <ticket>  yes, if it landed after it
// Nothing to report is empty output, exit 0. An unreadable log is exit 1.

const fs = require('fs');
const path = require('path');
const { judge, lastReport, lastFinal, lateRefusal, untoldRefusal, recordDirs, reportProblem, GATES } = require('./gate-verdicts.cjs');

const runsDir = (root) => path.join(root, '.concertino', 'runs');

function events(root, id) {
  let text;
  try {
    text = fs.readFileSync(path.join(runsDir(root), id.toUpperCase(), 'events.jsonl'), 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return [];
    throw e;
  }
  return text.split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter((e) => e && typeof e === 'object');
}

// The events from the last run.start on; none without one.
function fromStart(all) {
  const start = all.map((e) => e.kind).lastIndexOf('run.start');
  return start === -1 ? [] : all.slice(start);
}
const current = (root, id) => fromStart(events(root, id));

// The events of the ticket's current delivery: those after its last run.end
// with status=delivered. A new run.start alone (a restarted run) does not end
// it, so what the owner or a reviewer decided before the restart still stands.
function sinceDelivered(all) {
  const end = all.map((e) => e.kind === 'run.end' && e.status === 'delivered').lastIndexOf(true);
  return all.slice(end + 1);
}
const delivery = (root, id) => sinceDelivered(events(root, id));
// A reader that judges a slice also hands on the whole log it is a slice of
// (CON-352), so both are taken from one read.

const last = (list, kind) => list.filter((e) => e.kind === kind).pop() || null;

// A member's stack.landed has no `complete`; the stack's own says true or
// false. Any other value is not a whole landing.
const whole = (e) => e.complete === undefined || e.complete === true;

function stackState(root, id) {
  const evs = current(root, id);
  const at = evs.map((e) => e.kind).lastIndexOf('stack.built');
  if (at === -1) return 'none';
  const after = evs.slice(at + 1);
  const landed = after.filter((e) => e.kind === 'stack.landed');
  // Only an explicit true: the stack's own log always says.
  if (landed.some((e) => e.complete === true)) return 'landed';
  if (after.some((e) => e.kind === 'stack.abandoned')) return 'abandoned';
  return landed.length ? 'partial' : 'open';
}

function recordOf(root, id) {
  const built = last(current(root, id), 'stack.built');
  if (!built || typeof built.record !== 'string') return null;
  try { return JSON.parse(fs.readFileSync(built.record, 'utf8')); } catch { return null; }
}

const readable = (record) => !!record && Array.isArray(record.members) && record.members.length > 0 &&
  record.members.every((m) => !!m && typeof m.ticket === 'string' && m.ticket !== '');

// A record of that stack in which the ticket has a pull request.
const leftRecord = (root, stack, want) => fs.readdirSync(path.join(runsDir(root), stack))
  .filter((f) => /^attempt-[0-9]+\.json$/.test(f)).some((f) => {
    let record = null;
    try { record = JSON.parse(fs.readFileSync(path.join(runsDir(root), stack, f), 'utf8')); } catch { return false; }
    return readable(record) && record.members.some((m) => m.ticket.toUpperCase() === want && !!m.pr);
  });

// A ticket belongs to a stack from its build until that stack is closed or has
// landed as a whole. Three answers, because the callers differ in which side is
// the safe one:
//   holds    the newest such stack whose readable record lists it
//   unknown  the newest that may hold it: its log cannot be read, or names the
//            ticket beside an unreadable record, or shows no build although a
//            record with a pull request of the ticket is there
// A caller that would be looser for a member acts on `holds` only; one that
// refuses a second stack, or a delivery outside it, acts on either.
function memberOf(root, ticket) {
  let names = [];
  try {
    names = fs.readdirSync(runsDir(root));
  } catch (e) {
    if (!e || e.code !== 'ENOENT') throw e;
  }
  const want = ticket.toUpperCase();
  const answer = { holds: '', unknown: '' };
  names.filter((n) => /^STACK-[0-9]+$/.test(n))
    .sort((a, b) => Number(b.slice(6)) - Number(a.slice(6)))
    .forEach((n) => {
      let record = null;
      try {
        const state = stackState(root, n);
        if (state === 'landed' || state === 'abandoned' || (state === 'none' && !leftRecord(root, n, want))) return;
        record = state === 'none' ? null : recordOf(root, n);
        const named = String((last(events(root, n), 'run.start') || {}).stack || '').toUpperCase().split(',');
        if (state !== 'none' && !readable(record) && named[0] !== '' && !named.includes(want)) return;
      } catch { record = null; }
      if (!readable(record)) answer.unknown = answer.unknown || n;
      else if (record.members.some((m) => m.ticket.toUpperCase() === want)) answer.holds = answer.holds || n;
    });
  return answer;
}

// What the earlier stacks that held the ticket refused, in this delivery: one
// line per gate whose last verdict in them is a refusal that no owner's answer
// cleared. A stack that was closed before its review says nothing, so the one
// before it is asked. A new stack begins with new reviews, and they must be told.
function refusedIn(root, ticket, except) {
  const want = ticket.toUpperCase();
  let names = [];
  try {
    names = fs.readdirSync(runsDir(root));
  } catch (e) {
    if (!e || e.code !== 'ENOENT') throw e;
  }
  const from = delivery(root, ticket)[0];
  const stacks = names.filter((n) => /^STACK-[0-9]+$/.test(n) && n !== except.toUpperCase())
    .sort((a, b) => Number(b.slice(6)) - Number(a.slice(6)))
    .map((n) => {
      const log = events(root, n);
      return { n, log, evs: fromStart(log), dirs: recordDirs(runsDir(root), n) };
    })
    .filter(({ evs }) => evs.length && String(evs[0].stack || '').toUpperCase().split(',').includes(want) &&
      !(from && evs[evs.length - 1].t < from.t));
  return GATES.filter((g) => g.id !== 'design').map((g) => {
    for (const { n, log, evs, dirs } of stacks) {
      const [, , status, verdict] = judge(evs, dirs, g, { root, ticket: n }, log).split('|');
      if (verdict === 'MISSING') continue;
      if (status !== 'fail') return '';
      const ref = g.id === 'final' ? lastFinal(evs, dirs, log).split(' ').slice(1).join(' ') : lastReport(evs, g.role);
      // A passing verdict is refused for its report, or (CON-352) because it
      // was not given from a clean worktree.
      const why = verdict !== g.ok ? '' : reportProblem(ref, dirs) ? ' without a valid report' : ' that does not count';
      return n + ' ' + g.id + ' gate: ' + verdict + why + ', report ' + (ref || 'none');
    }
    return '';
  }).filter(Boolean).join('\n');
}

function main(argv) {
  const [cmd, root, id, ...rest] = argv;
  const print = (v) => { if (v !== null && v !== undefined && v !== '') process.stdout.write(v + '\n'); };
  const json = (v) => print(v ? JSON.stringify(v) : '');
  if (cmd === 'run') json(last(events(root, id), 'run.start'));
  else if (cmd === 'offer') json(last(current(root, id), 'stack.offer'));
  else if (cmd === 'last-offer') json(last(delivery(root, id), 'stack.offer'));
  else if (cmd === 'refused-in') print(refusedIn(root, id, rest[0] || ''));
  else if (cmd === 'member-of') {
    const m = memberOf(root, id);
    print(m.holds ? 'holds ' + m.holds : '');
    print(m.unknown ? 'unknown ' + m.unknown : '');
  }
  else if (cmd === 'built') json(last(current(root, id), 'stack.built'));
  else if (cmd === 'state') print(stackState(root, id));
  else if (cmd === 'ref') print(lastReport(current(root, id), rest[0]));
  else if (cmd === 'final') {
    const log = events(root, id);
    print(lastFinal(sinceDelivered(log), recordDirs(runsDir(root), id), log));
  }
  else if (cmd === 'late-refusal') {
    const stack = current(root, rest[0]);
    const built = last(stack, 'stack.built');
    const dirs = recordDirs(runsDir(root), id);
    const run = { root, ticket: id };
    const log = events(root, id);
    print(lateRefusal(fromStart(log), dirs, built ? built.t : null, rest[1], run, log)
      || untoldRefusal(sinceDelivered(log), dirs, stack, rest[1], run, log));
  } else if (cmd === 'landed-since-offer') {
    const kinds = events(root, id).map((e) => e.kind);
    print(kinds.lastIndexOf('stack.landed') > kinds.lastIndexOf('stack.offer') ? 'yes' : '');
  } else if (cmd === 'has-landed') {
    const [stack, pr, partial] = rest;
    const hit = current(root, id).some((e) => e.kind === 'stack.landed' && e.stack === stack &&
      String(e.pr) === pr && (partial === 'partial' || whole(e)));
    print(hit ? 'yes' : '');
  } else if (cmd === 'proof') {
    const e = events(root, id).filter((x) => x.kind === 'stack.landed' && whole(x)).pop();
    if (e && e.commit && e.head) print(e.commit + ' ' + e.head);
  } else {
    process.stderr.write('stack.cjs: unknown command ' + cmd + '\n');
    process.exit(2);
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    process.stderr.write('stack.cjs: ' + String((e && e.message) || e) + '\n');
    process.exit(1);
  }
}

module.exports = { stackState, memberOf };
