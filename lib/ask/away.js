'use strict';

// CON-365: when the owner is away, and what the driver ruled meanwhile. Away is
// opened only by the owner's verified form answer to the question `open`
// raises. A log line alone never opens it; one can only end it.

const path = require('path');
const { spawnSync } = require('child_process');
const store = require('../ui/store');
const { childEnv } = require('./common');
const { verify, raiseOptions, policyRule } = require('../../core/scripts/lib/answer-verify.cjs');

const START = 'start-away';
// The policy file's words for `start-away` name this limit too.
const LIMIT_MS = 12 * 60 * 60 * 1000;
const QUESTION = 'May the driver record small, reversible choices while you are away?';

class AwayError extends Error {}

function emit(root, args) {
  const script = path.join(root, 'scripts', 'concertino', 'emit-event.sh');
  const r = spawnSync('bash', [script, ...args, 'ticket=' + store.AWAY_TICKET, 'role=script'],
    { cwd: root, encoding: 'utf8', timeout: 30000, env: childEnv() });
  if (r.status !== 0) {
    const why = String(r.stderr || '').trim().split('\n').pop() || (r.error && r.error.message) || 'exit ' + r.status;
    throw new AwayError('the event was not written: ' + why);
  }
  return String(r.stdout || '');
}

// Raises the question the owner answers. Returns its id.
function open(root) {
  const said = emit(root, ['escalation', '--raise-only', 'question=' + QUESTION, 'options=' + START + ',stay',
    'answer_via=form']);
  const id = /^ESCALATION (\S+)$/m.exec(said);
  if (!id) throw new AwayError('no question was raised. Run `concertino sync` and try again');
  return id[1];
}

const close = (root) => { emit(root, ['away.closed']); };

const readLog = (root, ticket) => ({ ticket, events: store.readEvents(root, ticket).events });
const runLogs = (root) => store.listTickets(root).map((ticket) => readLog(root, ticket));

const isOwnerLine = (e) => e.kind === 'escalation.answered' && (e.answer_source === 'owner' || e.answer_source === 'form-hook');

// { away, since (of the latest opening that verifies, or null), until, why }.
function state(root) {
  const own = readLog(root, store.AWAY_TICKET);
  const answers = own.events.filter((e) => e.kind === 'escalation.answered' && e.answer === START).reverse();
  let id = null;
  let since = null;
  let noted = null;
  for (const answer of answers) {
    const checked = verify(root, answer.escalation_id);
    if (checked.status !== 'owner' || checked.options[0] !== START) continue;
    // A note may hold a condition, which no code can judge: it opens nothing.
    if (checked.notes[0]) { noted = answer.escalation_id; continue; }
    id = answer.escalation_id;
    since = checked.parts[0].since; // the transcript's time, never a log line's
    break;
  }
  const until = since === null ? null : since + LIMIT_MS;
  let why = null;
  if (!answers.length) why = 'it was never opened';
  else if (answers[0].escalation_id === noted) why = 'the answer carries a note; open away again without one';
  else if (answers[0].escalation_id !== id) why = 'the latest opening does not verify as the owner\'s form answer';
  else if (Date.now() >= until) why = 'the time limit has passed';
  else if (own.events.some((e) => e.kind === 'away.closed' && e.t >= since)) why = 'it was closed';
  else if ([own, ...runLogs(root)].some((log) => log.events.some(
    (e) => isOwnerLine(e) && e.escalation_id !== id && e.t > since))) why = 'the owner has answered a form since';
  return { away: why === null, since, until, why };
}

// Every driver ruling in every run log from `since` on, oldest first.
function rulingsSince(root, since) {
  const found = [];
  for (const { ticket, events } of runLogs(root)) {
    for (const e of events) {
      if (e.kind !== 'escalation.answered' || e.answer_source !== 'driver' || e.t < since) continue;
      const raise = events.find((r) => r.kind === 'escalation.raised' && r.escalation_id === e.escalation_id) || {};
      const rule = policyRule(raiseOptions(raise) || []);
      found.push({
        t: e.t,
        ticket,
        id: e.escalation_id,
        question: raise.question,
        choice: e.answer,
        reason: e.reason,
        undo: rule ? rule.undo : raise.undo,
      });
    }
  }
  return found.sort((a, b) => a.t - b.t);
}

module.exports = { open, close, state, rulingsSince, AwayError, LIMIT_MS };
