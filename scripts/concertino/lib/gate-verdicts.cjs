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
  return out('fail', ev.verdict, '', problem);
}

if (require.main === module) {
  const [log, runsDir, ticket] = process.argv.slice(2);
  const events = readEvents(log);
  const dirs = recordDirs(runsDir, ticket);
  GATES.forEach((g) => process.stdout.write(judge(events, dirs, g) + '\n'));
}

module.exports = { judge, reportProblem, GATES };
