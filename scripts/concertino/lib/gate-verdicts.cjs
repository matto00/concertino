#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/gate-verdicts.cjs (the next sync overwrites local edits)
'use strict';
// gate-verdicts.cjs <events.jsonl> <runs-dir> <ticket>
//
// Judges the three recorded gate verdicts of the current run. Used only by
// check-gate-verdicts.sh. Prints one line per gate, in this order:
//
//   GATE|<design|evaluator|final>|<ok|override|fail>|<verdict>|<head_sha>|<text>
//
// The latest verdict of a gate counts, and only an event after the last
// run.start. An immediate identical repeat of a verdict is ignored
// (verdict-repeats.cjs). A verdict counts only with a report: a non-empty regular file,
// by its resolved path inside the run's folder under <runs-dir>. An owner's
// recorded answer after the latest verdict of the design or final gate clears
// that gate (a multi-part answer counts by its exact elements), provided that,
// when the answer names an escalation, that escalation was raised after the
// verdict as well; the evaluator has no override.

const fs = require('fs');
const path = require('path');
const { withoutRepeats } = require('./verdict-repeats.cjs');

const GATES = [
  { id: 'design', role: 'skeptic', gate: 'design', ok: 'CONFIRM', answer: 'proceed-to-execution' },
  { id: 'evaluator', role: 'evaluator', gate: null, ok: 'PASS', answer: null },
  { id: 'final', role: 'skeptic', gate: 'final', ok: 'CONFIRM', answer: 'proceed-to-delivery' },
];

const oneLine = (v, n) => String(v === undefined || v === null ? '' : v).replace(/[\r\n|]/g, ' ').slice(0, n || 200);

function readEvents(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter((e) => e && typeof e === 'object');
}

// The folders that are this ticket's record. emit-event.sh upper-cases the
// ticket id and persist-evidence.sh does not, so the name is compared in lower case.
function recordDirs(runsDir, ticket) {
  let names = [];
  try { names = fs.readdirSync(runsDir); } catch { return []; }
  return names.filter((n) => n.toLowerCase() === ticket.toLowerCase()).map((n) => {
    try { return fs.realpathSync(path.join(runsDir, n)); } catch { return null; }
  }).filter(Boolean);
}

function reportProblem(ref, dirs) {
  if (typeof ref !== 'string' || ref === '') return 'no report recorded for this verdict';
  const shown = oneLine(ref);
  if (!path.isAbsolute(ref)) return `report path is not absolute: ${shown}`;
  let real;
  try { real = fs.realpathSync(ref); } catch { return `report missing: ${shown}`; }
  const st = fs.statSync(real);
  if (!st.isFile()) return `report is not a file: ${shown}`;
  if (st.size === 0) return `report is empty: ${shown}`;
  if (!dirs.some((d) => real.startsWith(d + path.sep))) return `report is outside this run's record: ${shown}`;
  return '';
}

// An owner's answer is `answer` (one question) or `sub_answers` (several; the
// writer stores the JSON array as a string). It counts only as exactly the token.
function answersWith(e, token) {
  if (e.kind !== 'escalation.answered') return false;
  // CON-335: the form hook's record is not the owner's answer to the gate.
  // CON-340 (driver-ruling-aware): nor is the driver's own ruling.
  if (e.answer_source === 'form-hook' || e.answer_source === 'driver') return false;
  if (e.answer === token) return true;
  let subs = e.sub_answers;
  if (typeof subs === 'string') {
    try { subs = JSON.parse(subs); } catch { return false; }
  }
  return Array.isArray(subs) && subs.includes(token);
}

// An answer that names an escalation counts only when that escalation was
// raised after the verdict too (CON-216): an old escalation answered late must
// not clear a gate it was never about. An answer without an id counts as before.
function raisedBefore(after, i) {
  const id = after[i].escalation_id;
  if (id === undefined || id === null || id === '') return true;
  return after.slice(0, i).some((e) => e.kind === 'escalation.raised' && e.escalation_id === id);
}

function judge(allEvents, dirs, g) {
  // CON-215: an immediate identical repeat of a verdict (a retried emit) is not a review.
  const events = withoutRepeats(allEvents);
  const out = (status, verdict, sha, text) => `GATE|${g.id}|${status}|${oneLine(verdict, 40)}|${oneLine(sha, 64)}|${text}`;
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
  if (start === -1) return out('fail', 'MISSING', '', 'no run.start in the event log, so no verdict counts');
  const mine = [];
  events.forEach((e, i) => {
    if (e.kind === 'verdict' && e.role === g.role && (g.gate === null || e.gate === g.gate)) mine.push(i);
  });
  const now = mine.filter((i) => i > start);
  if (now.length === 0) {
    const before = mine.length ? events[mine[mine.length - 1]].verdict : null;
    return out('fail', 'MISSING', '', before === null
      ? 'no verdict recorded in this run'
      : `a ${oneLine(before, 40)} verdict was recorded before this run started; run the gate again`);
  }
  const at = now[now.length - 1];
  const ev = events[at];
  const problem = ev.verdict === g.ok ? reportProblem(ev.ref, dirs) : `the latest verdict is ${oneLine(ev.verdict, 40)}, not ${g.ok}`;
  if (!problem) return out('ok', ev.verdict, ev.head_sha, '');
  const after = events.slice(at + 1);
  if (g.answer && after.some((e, i) => answersWith(e, g.answer) && raisedBefore(after, i))) {
    return out('override', ev.verdict, ev.head_sha, g.answer);
  }
  // the reviewed commit of a refusal is what an offer compares with (CON-323)
  return out('fail', ev.verdict, ev.head_sha, problem);
}

// The report path of the role's last verdict, or ''. For lib/stack.cjs, so that
// verdict events are read in this file only.
function lastReport(events, role) {
  const found = events.filter((e) => e.kind === 'verdict' && e.role === role).pop();
  return found && typeof found.ref === 'string' ? found.ref : '';
}

// "<verdict> <report>" of the last final-gate verdict, or ''. For lib/stack.cjs.
// A CONFIRM without a valid report is named as that, never as a CONFIRM.
function lastFinal(events, dirs) {
  const found = events.filter((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final').pop();
  if (!found) return '';
  let verdict = oneLine(found.verdict, 40).replace(/ /g, '_');
  if (verdict === 'CONFIRM' && reportProblem(found.ref, dirs)) verdict = 'CONFIRM_without_a_valid_report';
  return verdict + ' ' + (oneLine(found.ref, 400) || 'none');
}

// CON-323: why a member's own final gate stops the stack that holds it, or ''.
// It does when its latest verdict is not good (no CONFIRM with a valid report,
// no owner's answer since) and came after the build, or is about the very commit
// that was built in. An older refusal of older code does not: `build` let it
// through and stack.md shows it to the stack's skeptic. A verdict or build
// without a time counts as late. For lib/stack.cjs.
function lateRefusal(events, dirs, builtAt, head) {
  const found = events.filter((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final').pop();
  if (!found) return '';
  const [, , status, verdict, , text] = judge(events, dirs, GATES.find((g) => g.id === 'final')).split('|');
  if (status !== 'fail') return '';
  if (Number.isFinite(found.t) && Number.isFinite(builtAt) && found.t < builtAt && found.head_sha !== head) return '';
  return verdict + ': ' + text;
}

// CON-323: the same for a refusal from before the ticket's run was restarted,
// with `events` its whole delivery. The new run does not count it, so the stack's
// skeptic must answer it: the stack was built after it (stack.md names it), and
// its final gate spoke after that build. Else the reason, or ''.
function untoldRefusal(events, dirs, stackEvents) {
  const isFinal = (e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final';
  const at = events.map(isFinal).lastIndexOf(true);
  if (at === -1 || at > events.map((e) => e.kind).lastIndexOf('run.start')) return '';
  const then = events.filter((e, i) => i < at || e.kind !== 'run.start');
  const [, , status, verdict] = judge(then, dirs, GATES.find((g) => g.id === 'final')).split('|');
  if (status !== 'fail' || verdict === 'MISSING') return '';
  const told = stackEvents.find((e) => e.kind === 'stack.built' && e.t >= events[at].t);
  if (told && stackEvents.some((e) => isFinal(e) && e.t >= told.t)) return '';
  return verdict + ' before its run was restarted, and the stack\'s skeptic was not told: rebuild and review the stack again';
}

// CON-323: a run is a stack run only when its id is STACK-<n> AND its last
// run.start names members, so no ticket run can borrow the rules.
function stackMembers(events, ticket) {
  if (!/^STACK-[0-9]+$/i.test(ticket)) return null;
  const starts = events.filter((e) => e.kind === 'run.start');
  const value = starts.length ? starts[starts.length - 1].stack : null;
  if (typeof value !== 'string' || value === '') return null;
  return value.split(',');
}

// The members that have no `### Ticket <ID>` line in the report at `ref`.
function missingSections(ref, members) {
  let text = '';
  try { text = fs.readFileSync(ref, 'utf8'); } catch { return members; }
  return members.filter((t) => !new RegExp('^### Ticket ' + t.replace(/[^A-Za-z0-9_-]/g, '\\$&') + '(?=$|[\\s:(])', 'm').test(text));
}

// For a stack run: STACK|<members>, then per member MEMBER|<ticket>|<the design
// and evaluator gate lines, from the member's own log>, then the stack's own
// evaluator and final lines. A report of the stack that leaves a member out
// fails that gate.
function judgeStack(events, dirs, runsDir, members) {
  const lines = ['STACK|' + members.join(',')];
  members.forEach((t) => {
    const id = t.toUpperCase();
    let own = [];
    try {
      if (/^[A-Z#][A-Z0-9_-]*[0-9]$/.test(id)) own = readEvents(path.join(runsDir, id, 'events.jsonl'));
    } catch { own = []; }
    const ownDirs = recordDirs(runsDir, id);
    GATES.filter((g) => g.id !== 'final').forEach((g) => {
      lines.push('MEMBER|' + oneLine(t, 40) + '|' + judge(own, ownDirs, g).slice('GATE|'.length));
    });
  });
  GATES.filter((g) => g.id !== 'design').forEach((g) => {
    let line = judge(events, dirs, g);
    const parts = line.split('|');
    if (parts[2] === 'ok') {
      const at = events.filter((e) => e.kind === 'verdict' && e.role === g.role && (g.gate === null || e.gate === g.gate));
      const missing = missingSections(at[at.length - 1].ref, members);
      if (missing.length) {
        line = ['GATE', g.id, 'fail', parts[3], '', 'the stack\'s report has no "### Ticket <ID>" section for ' +
          missing.join(', ') + ': ' + oneLine(at[at.length - 1].ref)].join('|');
      }
    }
    lines.push(line);
  });
  return lines;
}

if (require.main === module) {
  const [log, runsDir, ticket] = process.argv.slice(2);
  const events = readEvents(log);
  const dirs = recordDirs(runsDir, ticket);
  const members = stackMembers(events, ticket);
  const lines = members ? judgeStack(events, dirs, runsDir, members) : GATES.map((g) => judge(events, dirs, g));
  lines.forEach((line) => process.stdout.write(line + '\n'));
}

module.exports = { judge, reportProblem, recordDirs, stackMembers, lastReport, lastFinal, lateRefusal, untoldRefusal, GATES };
