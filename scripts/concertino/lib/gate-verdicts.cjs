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
// by its resolved path inside the run's folder under <runs-dir>. A passing one
// also needs `clean: true`, the emitter's record that the worktree was clean,
// and a report that no verdict of that gate without that record used before it
// anywhere in the log, also before a restart (CON-352).
//
// A refused gate is cleared by one thing only (CON-339): the owner's form answer
// choosing that gate's option, verified now against Claude Code's transcript
// (answer-verify.cjs), for the latest escalation offering the option that was
// raised after the verdict, and given after it. No answer line in the log is
// read, whatever its answer_source says, so neither a driver ruling
// (driver-ruling-aware) nor the hook's own form-hook event clears anything.
// An override line ends in two more fields: the commit the answer was about, and
// why the gate was refused.
//
// CON-370 (plan-fixes.cjs): a design REFUTE recorded as `carried` passes the
// design gate when it meets what a passing verdict meets, with a report no
// earlier verdict used. The evaluator gate then needs every carried fix recorded
// as checked by a clean review with its own report, whether a PASS or the
// owner's answer would have cleared it. A carried refusal's report is never used
// again, and in a delivery with plan fixes no report serves two verdicts.

const fs = require('fs');
const path = require('path');
const { withoutRepeats } = require('./verdict-repeats.cjs');
const { verify, raiseOptions, isEscalationId } = require('./answer-verify.cjs');
const { fixList, unchecked } = require('./plan-fixes.cjs');

const GATES = [
  { id: 'design', role: 'skeptic', gate: 'design', ok: 'CONFIRM', answer: 'proceed-to-execution' },
  { id: 'evaluator', role: 'evaluator', gate: null, ok: 'PASS', answer: 'proceed-past-evaluation' },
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

const realOr = (ref) => { try { return fs.realpathSync(ref); } catch { return ref; } };
const bytesOf = (ref) => { try { return fs.readFileSync(ref); } catch { return null; } };

// The same report: one path once resolved, or files with identical content.
function sameReport(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a === '' || b === '') return false;
  if (realOr(a) === realOr(b)) return true;
  const [x, y] = [bytesOf(a), bytesOf(b)];
  return x !== null && y !== null && x.equals(y);
}

const sameGate = (e, ev) => e.kind === 'verdict' && e.role === ev.role && (ev.role !== 'skeptic' || e.gate === ev.gate);

// CON-370: whether any verdict in `events`, whatever its role and gate, used the
// report `ref`.
const reportUsed = (events, ref) => events.some((e) => e.kind === 'verdict' && sameReport(e.ref, ref));

// The same for the verdicts before `ev`; one that is not in `log` counts as used.
function reportUsedBefore(log, ev) {
  const at = log.indexOf(ev);
  return at === -1 || reportUsed(log.slice(0, at), ev.ref);
}

// CON-352: whether an earlier verdict of the same gate anywhere in the log, one
// not recorded clean, used the report of `ev`. A new review means a new report,
// and a restart does not revive one. `log` is the whole log and holds `ev`
// itself, not a copy of it. CON-370: a carried refusal's report never serves
// again, and in a delivery with plan fixes no report serves two verdicts.
function reusesReport(log, ev) {
  const before = log.slice(0, Math.max(log.indexOf(ev), 0));
  if (fixList(before).length && reportUsed(before, ev.ref)) return true;
  return before.some((e) => e.kind === 'verdict' && (e.carried === true || (sameGate(e, ev) && e.clean !== true))
    && sameReport(e.ref, ev.ref));
}

// CON-352: why a passing verdict with a good report does not count, or ''.
// `log` is the whole log. The worktree record is what emit-event.sh measured;
// anything but `true` is refused.
function cleanProblem(log, ev) {
  if (ev.clean === false) return `the review's worktree was not clean (${oneLine(ev.dirty)})`;
  if (ev.clean !== true) return 'the verdict records no worktree state (an old emit-event.sh does not record it)';
  if (reusesReport(log, ev)) {
    return 'its report was already used by a verdict not recorded as clean, by a carried refusal, or, with plan fixes, '
      + 'by any earlier verdict: a new review needs a new report';
  }
  return '';
}

// Why a passing verdict does not count, or ''.
const passProblem = (log, ev, dirs) => reportProblem(ev.ref, dirs) || cleanProblem(log, ev);

// CON-370: why a carried refusal does not count, or ''. As a passing verdict,
// and its report may be one no earlier verdict used at all.
function carriedProblem(log, ev, dirs) {
  const problem = passProblem(log, ev, dirs);
  if (problem) return problem;
  return reportUsedBefore(log, ev) ? 'its report was already used by an earlier verdict: a new review needs a new report' : '';
}

// Whether the owner cleared the refusal at events[at]. `run` is { root, ticket };
// without it nothing is cleared. Returns { sha, raise } (the commit the answered
// question was about, and the question) or { why }. The one rule for that:
// `concertino next` asks it here too, so the two cannot disagree.
function ownerAnswer(events, at, g, run) {
  const none = 'no question offering ' + g.answer + ' is open after this verdict';
  if (!run || !run.root || !run.ticket) return { why: none };
  const dirs = recordDirs(path.join(run.root, '.concertino', 'runs'), run.ticket);
  if (g.id === 'evaluator' && unchecked(events, events[at], dirs).length) return { why: 'a plan fix is not recorded as checked' };
  const offers = (e) => (raiseOptions(e) || []).some((list) => list.includes(g.answer));
  // The latest question counts, so an older answer never outlives a newer one.
  const raise = events.slice(at + 1).filter((e) => e.kind === 'escalation.raised' && offers(e)).pop();
  if (!raise) return { why: none };
  const id = raise.escalation_id;
  if (!isEscalationId(id, run.ticket.toUpperCase())) return { why: 'the latest question offering ' + g.answer + ' has no id of this ticket' };
  const no = (why) => ({ why: id + ': ' + why });
  if (events.filter((e) => e.kind === 'escalation.raised' && e.escalation_id === id).length !== 1) {
    return no('the id is on more than one raise in the log');
  }
  const found = verify(run.root, id);
  if (found.status !== 'owner') return no(found.reason);
  const parts = found.parts.filter((p) => p.offered.includes(g.answer));
  if (!parts.length || parts.some((p) => p.option !== g.answer)) return no('the owner did not choose ' + g.answer);
  const since = events[at].t;
  if (!Number.isFinite(since) || parts.some((p) => !(p.since > since))) return no('it was answered before this verdict');
  if (parts.some((p) => p.headSha !== parts[0].headSha)) return no('its answers are about different commits');
  return { sha: parts[0].headSha, raise };
}

// `log` is the whole log, where `allEvents` is a slice of it (CON-352: an
// earlier use of a report is looked for in all of it).
function judge(allEvents, dirs, g, run, log = allEvents) {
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
  const carried = g.id === 'design' && ev.verdict === 'REFUTE' && ev.carried === true;
  let problem = `the latest verdict is ${oneLine(ev.verdict, 40)}, not ${g.ok}`;
  if (ev.verdict === g.ok) problem = passProblem(log, ev, dirs);
  else if (carried) problem = carriedProblem(log, ev, dirs);
  const owed = g.id === 'evaluator' ? unchecked(log, ev, dirs) : [];
  if (owed.length) {
    return out('fail', ev.verdict, ev.head_sha, (problem ? problem + '; ' : '') + 'plan fixes not recorded as checked: '
      + owed.join(', ') + '. No owner answer clears this: run the evaluator again');
  }
  if (!problem) return out('ok', ev.verdict, ev.head_sha, carried ? fixList(log).map((f) => f.id).join(', ') : '');
  const cleared = ownerAnswer(events, at, g, run);
  if (cleared.sha) return out('override', ev.verdict, ev.head_sha, g.answer + '|' + oneLine(cleared.sha, 64) + '|' + problem);
  // the reviewed commit of a refusal is what an offer compares with (CON-323)
  // An answer never covers code changed since the refusal, except at the design gate, which is not compared.
  const only = g.id === 'design' ? '' : ' (only while the code is what that review read)';
  return out('fail', ev.verdict, ev.head_sha, problem + '; no owner answer clears it: ' + oneLine(cleared.why, 300)
    + '. To clear it: run the gate again, or raise the question with the option ' + g.answer
    + ' and have the owner answer it with `concertino ask`' + only);
}

// One reviewer's verdicts, repeats left out (`gate` null: any). For
// lib/plan-fixes.cjs, so that verdict events are read in this file only.
function verdictsOf(events, role, gate) {
  return withoutRepeats(events).filter((e) => e.kind === 'verdict' && e.role === role && (!gate || e.gate === gate));
}

// The report path of the role's last verdict, or ''. For lib/stack.cjs, so that
// verdict events are read in this file only.
function lastReport(events, role) {
  const found = events.filter((e) => e.kind === 'verdict' && e.role === role).pop();
  return found && typeof found.ref === 'string' ? found.ref : '';
}

// "<verdict> <report>" of the last final-gate verdict, or ''. For lib/stack.cjs.
// A CONFIRM that does not count is named as that, never as a CONFIRM. Repeats are
// left out as `judge` leaves them out, so the two answer alike.
function lastFinal(events, dirs, log = events) {
  const found = withoutRepeats(events).filter((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final').pop();
  if (!found) return '';
  let verdict = oneLine(found.verdict, 40).replace(/ /g, '_');
  if (verdict === 'CONFIRM' && reportProblem(found.ref, dirs)) verdict = 'CONFIRM_without_a_valid_report';
  else if (verdict === 'CONFIRM' && cleanProblem(log, found)) verdict = 'CONFIRM_that_does_not_count';
  return verdict + ' ' + (oneLine(found.ref, 400) || 'none');
}

// The final gate of a member of a stack built at `head`: an owner's answer
// counts only when it was about exactly that commit (CON-339).
function memberFinal(events, dirs, run, head, log) {
  const [, , status, verdict, , text, answered] = judge(events, dirs, GATES.find((g) => g.id === 'final'), run, log).split('|');
  if (status !== 'override') return { status, verdict, text };
  if (answered === head) return { status: 'ok', verdict, text };
  return { status: 'fail', verdict, text: 'the owner\'s answer was about another commit than the one built' };
}

// CON-323: why a member's own final gate stops the stack that holds it, or ''.
// It does when its latest verdict is not good (no CONFIRM with a valid report,
// no owner's answer about the built commit since) and came after the build, or
// is about the very commit that was built in. An older refusal of older code
// does not: `build` let it through and stack.md shows it to the stack's skeptic.
// A verdict or build without a time counts as late. For lib/stack.cjs.
function lateRefusal(events, dirs, builtAt, head, run, log = events) {
  const found = events.filter((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final').pop();
  if (!found) return '';
  const { status, verdict, text } = memberFinal(events, dirs, run, head, log);
  if (status !== 'fail') return '';
  if (Number.isFinite(found.t) && Number.isFinite(builtAt) && found.t < builtAt && found.head_sha !== head) return '';
  return verdict + ': ' + text;
}

// CON-323: the same for a refusal from before the ticket's run was restarted,
// with `events` its whole delivery. The new run does not count it, so the stack's
// skeptic must answer it: the stack was built after it (stack.md names it), and
// its final gate spoke after that build. Else the reason, or ''.
function untoldRefusal(events, dirs, stackEvents, head, run, log = events) {
  const isFinal = (e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final';
  const at = events.map(isFinal).lastIndexOf(true);
  if (at === -1 || at > events.map((e) => e.kind).lastIndexOf('run.start')) return '';
  const then = events.filter((e, i) => i < at || e.kind !== 'run.start');
  const { status, verdict } = memberFinal(then, dirs, run, head, log);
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
function judgeStack(events, dirs, runsDir, members, root, ticket) {
  const lines = ['STACK|' + members.join(',')];
  members.forEach((t) => {
    const id = t.toUpperCase();
    let own = [];
    try {
      if (/^[A-Z#][A-Z0-9_-]*[0-9]$/.test(id)) own = readEvents(path.join(runsDir, id, 'events.jsonl'));
    } catch { own = []; }
    const ownDirs = recordDirs(runsDir, id);
    GATES.filter((g) => g.id !== 'final').forEach((g) => {
      lines.push('MEMBER|' + oneLine(t, 40) + '|' + judge(own, ownDirs, g, { root, ticket: id }).slice('GATE|'.length));
    });
  });
  GATES.filter((g) => g.id !== 'design').forEach((g) => {
    let line = judge(events, dirs, g, { root, ticket });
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

// Before the command line runs: plan-fixes.cjs requires this file back.
module.exports = {
  judge, ownerAnswer, readEvents, reportProblem, cleanProblem, reportUsed, reportUsedBefore, recordDirs, stackMembers,
  lastReport, lastFinal, lateRefusal, untoldRefusal, GATES, verdictsOf,
};

if (require.main === module) {
  const [log, runsDir, ticket] = process.argv.slice(2);
  const events = readEvents(log);
  const dirs = recordDirs(runsDir, ticket);
  const members = stackMembers(events, ticket);
  // <runs-dir> is <main checkout>/.concertino/runs.
  const root = path.resolve(runsDir, '..', '..');
  const lines = members ? judgeStack(events, dirs, runsDir, members, root, ticket)
    : GATES.map((g) => judge(events, dirs, g, { root, ticket }));
  lines.forEach((line) => process.stdout.write(line + '\n'));
}
