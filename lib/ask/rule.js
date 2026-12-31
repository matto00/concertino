'use strict';

// CON-340: records a ruling of the driver session as the driver's own, for the
// decisions core/scripts/lib/answer-policy.json delegates and, while the owner is away
// (CON-365), a choice its raiser marked internal. It records and refuses
// honestly made calls. Agents run as the same user as the owner, so this is not
// a security boundary.
//
// The invariant: no run goes on with a ruling that is not in the log.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const store = require('../ui/store');
const E = require('../ui/escalations');
const { toOptions } = require('../ui/reducer');
const { findRaise, AskError } = require('./register');
const { isTicket, isEscalationId, plainDir, isPlainFile, lstat, childEnv } = require('./common');
const A = require('./away');
const { raiseOptions, internalRefusal } = require('../../core/scripts/lib/answer-verify.cjs');
const POLICY = require('../../core/scripts/lib/answer-policy.json');

// Never the driver's, whatever the policy file says.
const PASSING = ['proceed-to-execution', 'proceed-past-evaluation', 'proceed-to-delivery', ...Object.keys(POLICY.gatePassing)];
// The rendered scripts that must treat a ruling as the driver's.
const MARKER = 'driver-ruling-aware';
const READERS = ['emit-event.sh', path.join('lib', 'gate-verdicts.cjs')];
const OWNER = 'the owner must decide';

class RuleError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code || 1;
  }
}

const refuse = (message, code) => { throw new RuleError(message, code); };
const notYours = (why) => refuse(why + ': ' + OWNER);

function find(root, id) {
  try {
    return findRaise(root, id);
  } catch (e) {
    if (!(e instanceof AskError)) throw e;
    return refuse(e.message, e.answered ? 2 : 1);
  }
}

// The run folder and what is written there are what they appear to be.
function checkPaths(root, ticket) {
  let run;
  try { run = plainDir(root, ['.concertino', 'runs', ticket]); } catch (e) { refuse(e.message); }
  if (!isPlainFile(path.join(run, 'events.jsonl'))) refuse('the run has no plain event log');
  const answers = path.join(run, 'answers');
  if (lstat(answers) && !lstat(answers).isDirectory()) refuse(answers + ' is not a plain directory');
  return run;
}

const lastRunStart = (events) => events.map((e) => e.kind).lastIndexOf('run.start');

function checkDelegated(events, raise, option) {
  const raised = events.find((e) => e.kind === 'escalation.raised' && e.escalation_id === raise.id);
  if (!raised || (raised.sub_questions !== undefined && raised.sub_questions !== '')) {
    notYours('it has several parts');
  }
  const set = (list) => JSON.stringify(list.map(String).sort());
  const offered = set(raise.options);
  const rule = POLICY.driver.find((r) => set(r.options) === offered);
  if (!rule) {
    if (raised.internal === undefined) {
      notYours('the policy delegates no decision with the options ' + (raise.options.join(', ') || '(none)'));
    }
    const why = internalRefusal(raised, raiseOptions(raised) || [], option);
    if (why) notYours(why);
    return { marked: true };
  }
  if (rule.rule.some((o) => PASSING.includes(o))) {
    notYours('the policy rule ' + rule.id + ' names an option that passes a refused gate, so it is not used');
  }
  if (!rule.rule.includes(option)) notYours(JSON.stringify(option) + ' is not an option the driver may choose here');
  return rule;
}

// Every record since the run last started says the orchestrator was spawned.
function checkSpawned(events) {
  const records = events.slice(lastRunStart(events) + 1).filter((e) => e.kind === 'run.topology');
  if (!records.length) notYours('the run does not record that its orchestrator was spawned');
  if (records.some((e) => e.topology !== 'spawned')) {
    notYours('the run records an orchestrator that is the main session (an inline run)');
  }
}

function checkNoFormAnswer(events, id) {
  if (events.some((e) => e.kind === 'escalation.answered' && e.answer_source === 'form-hook' && e.escalation_id === id)) {
    notYours('the owner already answered this escalation in a form');
  }
}

const offers = (raise, option) => raise.options.includes(option)
  || (raise.subQuestions || []).some((s) => toOptions(s && s.options).includes(option));

// Once per gate per run, counted conservatively: any answer, by anyone, to an
// earlier question offering the same extra round uses it up. The window starts
// at the last delivery and ignores run.start, which a re-run of setup rewrites.
function checkFirstRound(events, id, option) {
  const from = events.reduce((at, e, i) => (e.kind === 'run.end' && e.status === 'delivered' ? i + 1 : at), 0);
  const window = events.slice(from);
  const list = E.listEscalations(window);
  // An answer recorded by hand without an id counts for the raise before it,
  // and one that leaves a form question open still counts (CON-342).
  const spoken = new Set();
  let latest = null;
  for (const e of window) {
    if (e.kind === 'escalation.raised') latest = e.escalation_id;
    else if (e.kind === 'escalation.answered' && e.answer_source !== 'form-hook') spoken.add(e.escalation_id || latest);
  }
  if (list.some((r) => r.id !== id && offers(r, option) && (!r.open || spoken.has(r.id)))) {
    notYours('an earlier question offering ' + option + ' was already answered in this run, and the driver grants one extra round per gate');
  }
}

// CON-365: a marked choice waits for the owner while any reviewer's latest word
// does not pass, and is the driver's only while the owner is away. Returns since
// when.
function checkAway(root, events) {
  const from = events.reduce((at, e, i) => (e.kind === 'run.end' && e.status === 'delivered' ? i + 1 : at), 0);
  const latest = new Map();
  for (const e of events.slice(from)) {
    if (e.kind !== 'verdict' || String(e.verdict).startsWith('ESCALATION')) continue;
    latest.set(e.role + (e.role === 'skeptic' ? ' ' + e.gate : ''), e.verdict);
  }
  for (const [who, verdict] of latest) {
    if (!['PASS', 'CONFIRM', 'MERGE'].includes(verdict)) notYours('the latest verdict of the ' + who + ' does not pass');
  }
  const { away, since, why } = A.state(root);
  if (!away) notYours('the owner is not away (' + why + ')');
  return since;
}

// The waiter runs the worktree's copy of the scripts, so it is checked too.
function checkRendered(root, events, marked) {
  const start = events.filter((e) => e.kind === 'run.start').pop();
  const worktree = start && typeof start.worktree === 'string' && path.isAbsolute(start.worktree)
    && fs.existsSync(path.join(start.worktree, 'scripts', 'concertino', 'emit-event.sh')) ? start.worktree : null;
  for (const dir of worktree ? [root, worktree] : [root]) {
    const readers = READERS.map((file) => [file, MARKER]);
    if (marked) readers.push([path.join('lib', 'answer-verify.cjs'), 'internalRefusal']);
    for (const [file, marker] of readers) {
      const full = path.join(dir, 'scripts', 'concertino', file);
      let text = '';
      try { text = fs.readFileSync(full, 'utf8'); } catch (_) { /* missing counts as stale */ }
      if (!text.includes(marker)) refuse(full + ' is missing or predates driver rulings. Run `concertino sync` first');
    }
  }
}

// Every condition, read fresh. Returns the raise.
function check(root, id, option) {
  const { ticket, raise, events } = find(root, id);
  if (!isTicket(ticket)) refuse(JSON.stringify(ticket) + ' is not a ticket id (upper case, as emit-event.sh writes it)');
  if (!isEscalationId(id, ticket)) refuse(JSON.stringify(id) + ' is not an escalation id of ' + ticket);
  const run = checkPaths(root, ticket);
  const rule = checkDelegated(events, raise, option);
  checkSpawned(events);
  checkNoFormAnswer(events, id);
  if (rule.oncePerRun) checkFirstRound(events, id, option);
  const awaySince = rule.marked ? checkAway(root, events) : null;
  return { ticket, raise, events, run, awaySince };
}

const logged = (root, ticket, id) => store.readEvents(root, ticket).events.some(
  (e) => e.kind === 'escalation.answered' && e.answer_source === 'driver' && e.escalation_id === id);

// Removes the answer file this call created, and only a driver-marked one.
function removeOwn(file) {
  try {
    if (JSON.parse(fs.readFileSync(file, 'utf8')).source === 'driver') fs.unlinkSync(file);
  } catch (_) { /* already gone */ }
}

function write(root, ticket, raise, option, reason, awaySince) {
  const fields = [['answer', option], ['resolution_channel', 'cli'], ['answer_source', 'driver'], ['reason', reason],
    ['escalation_id', raise.id], ...(awaySince === null ? [] : [['away_since', String(awaySince)]])];
  const project = process.env.CONCERTINO_PROJECT || path.basename(root);
  if (E.answeredLineBytes({ project, ticket, fields }) > E.MAX_EVENT_LINE) {
    refuse('the reason is too long for one event line (limit ' + E.MAX_EVENT_LINE + ' bytes); shorten it');
  }
  const target = { escalationId: raise.id, raisedAt: raise.t, allowOlder: true };
  const result = store.writeAnswer(root, ticket, option, target, 'driver');
  if (!result.ok) refuse(result.error, result.reason === 'answered' ? 2 : 1);

  const script = path.join(root, 'scripts', 'concertino', 'emit-event.sh');
  const args = [script, 'escalation.answered', 'ticket=' + ticket, 'role=script'].concat(fields.map(([k, v]) => k + '=' + v));
  const r = spawnSync('bash', args, { cwd: root, encoding: 'utf8', timeout: 30000, env: childEnv() });
  // The log decides: a child that failed after its append has recorded it.
  if (r.status === 0 || logged(root, ticket, raise.id)) return;
  removeOwn(result.file);
  const why = String(r.stderr || '').trim().split('\n').pop() || (r.error && r.error.message) || 'exit ' + r.status;
  refuse('the event was not written, so the question stays open: ' + why);
}

// Returns { ticket }; throws RuleError (code 1 refused, 2 already answered).
function rule(root, { id, option, reason }) {
  if (typeof reason !== 'string' || !reason.trim()) refuse('give a reason with --reason "..."');
  if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(reason)) refuse('the reason must be one line, without control characters');

  const first = check(root, id, option);
  checkRendered(root, first.events, first.awaySince !== null);

  // Held over the last check and the write, so two calls cannot both take the
  // one extra round. A held lock is never broken automatically.
  const lock = path.join(first.run, 'rule.lock');
  try {
    fs.writeFileSync(lock, String(process.pid) + '\n', { flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    refuse('another ruling is being recorded, or one was interrupted: if it persists, remove ' + lock);
  }
  try {
    const { ticket, raise, awaySince } = check(root, id, option);
    write(root, ticket, raise, option, reason, awaySince);
    return { ticket };
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

module.exports = { rule, RuleError };
