'use strict';

// CON-335: turns an open escalation plus the caller's wording into the exact
// AskUserQuestion input, and registers it for the form hook to match.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const store = require('../ui/store');
const E = require('../ui/escalations');
const {
  SOURCE_PREFIX, isTicket, isEscalationId, plainDir, isPlainFile, lstat, git, asksDir, askPath,
} = require('./common');
const { verify, questionCode, raiseOptions } = require('../../core/scripts/lib/answer-verify.cjs');
const POLICY = require('../../core/scripts/lib/answer-policy.json');

// The form's limits.
const MAX_QUESTIONS = 4;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;
const HEADER_MAX = 12;
// The rendered scripts that must skip a form record, or it would read as an answer.
const READERS = ['emit-event.sh', path.join('lib', 'gate-verdicts.cjs')];

class AskError extends Error {}

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function findRaise(root, id) {
  const hits = [];
  for (const ticket of [...store.listTickets(root), store.AWAY_TICKET]) {
    const { events } = store.readEvents(root, ticket);
    const raise = E.listEscalations(events).find((r) => r.id === id);
    if (raise) hits.push({ ticket, raise, events });
  }
  if (!hits.length) throw new AskError('no escalation with id ' + JSON.stringify(id) + ' in the run logs of ' + root);
  if (hits.length > 1) {
    throw new AskError('escalation id ' + JSON.stringify(id) + ' is in several run logs: ' + hits.map((h) => h.ticket).join(', '));
  }
  if (!hits[0].raise.open) throw Object.assign(new AskError('escalation ' + id + ' is already answered'), { answered: true });
  return hits[0];
}

// The run uses the worktree's copy of the scripts, so it is checked too.
function checkRendered(root, worktree) {
  const dirs = [root];
  if (worktree && fs.existsSync(path.join(worktree, 'scripts', 'concertino', 'emit-event.sh'))) dirs.push(worktree);
  for (const dir of dirs) {
    for (const file of READERS) {
      const full = path.join(dir, 'scripts', 'concertino', file);
      let text = '';
      try { text = fs.readFileSync(full, 'utf8'); } catch (_) { /* missing counts as stale */ }
      if (!text.includes('form-hook')) {
        throw new AskError(full + ' is missing or predates form records, and would read one as an answer. Run `concertino sync` first');
      }
    }
  }
}

// One group per (sub-)question: { wording, options: [{ label, token, means }] }.
// `otherwise` says what to do with a question the form cannot hold.
function buildQuestion(ticket, id, index, headSha, expected, group, where, otherwise) {
  const fail = (msg) => { throw new AskError(where + msg); };
  if (!group.wording.trim()) fail('the question wording is empty');
  if (expected.length < MIN_OPTIONS || expected.length > MAX_OPTIONS) {
    fail('the form takes ' + MIN_OPTIONS + ' to ' + MAX_OPTIONS + ' options and this question has ' + expected.length
      + '; ' + otherwise);
  }
  const pairs = [];
  const labels = new Set();
  const seen = new Set();
  const options = group.options.map(({ label, token, means }) => {
    if (!label.trim()) fail('an option label is empty');
    if (labels.has(label)) fail('the label ' + JSON.stringify(label) + ' is used twice');
    labels.add(label);
    if (!expected.includes(token)) fail('the escalation has no option ' + JSON.stringify(token));
    if (seen.has(token)) fail('the option ' + token + ' is mapped twice');
    seen.add(token);
    pairs.push([label, token]);
    const fixed = has(POLICY.gatePassing, token) ? POLICY.gatePassing[token].description : null;
    if (fixed !== null && means !== undefined) {
      fail('the option ' + token + ': its description is fixed by the policy and --means is refused');
    }
    if (means !== undefined && !means.trim()) fail('--means is empty');
    const description = fixed !== null ? fixed : (means !== undefined ? means : 'Records the choice "' + token + '".');
    return { label, description };
  });
  const omitted = expected.filter((t) => !seen.has(t));
  if (omitted.length) fail('the mapping leaves out: ' + omitted.join(', '));
  // The code is over the mapping too, so an open form's text never comes to
  // mean other options (CON-339).
  const map = Object.fromEntries(pairs);
  const code = questionCode(id, index, headSha, map);
  return {
    index,
    headSha,
    question: {
      question: group.wording + ' [' + ticket + ' ' + code + ']',
      header: ticket.slice(0, HEADER_MAX),
      options,
      multiSelect: false,
    },
    map,
  };
}

function register(root, id, groups) {
  const { ticket, raise, events } = findRaise(root, id);
  if (!isTicket(ticket)) throw new AskError(JSON.stringify(ticket) + ' is not a ticket id (upper case, as emit-event.sh writes it)');
  if (!isEscalationId(id, ticket)) throw new AskError(JSON.stringify(id) + ' is not an escalation id of ' + ticket);

  // A record that does not verify spoils the id for good: no second form over it.
  const checked = verify(root, raise.id);
  if (checked.status === 'mismatch') {
    throw new AskError('escalation ' + id + ' does not verify (' + checked.reason + '). Raise the question again and ask that one');
  }
  const raised = events.find((e) => e.kind === 'escalation.raised' && e.escalation_id === raise.id);
  const expected = raiseOptions(raised);
  if (!expected) throw new AskError('the sub-questions of ' + id + ' cannot be read');
  const otherwise = raise.form ? 'raise it again within the form\'s limits'
    : 'raise it again with answer_via=form, within the form\'s limits';
  if (expected.length > MAX_QUESTIONS) {
    throw new AskError('the escalation has ' + expected.length + ' sub-questions and the form holds ' + MAX_QUESTIONS
      + '; ' + otherwise);
  }
  if (groups.length !== expected.length) {
    throw new AskError('the escalation has ' + expected.length + ' question(s): give one --question group for each, in order (got '
      + groups.length + ')');
  }
  const start = events.filter((e) => e.kind === 'run.start').pop();
  const worktree = start && typeof start.worktree === 'string' && path.isAbsolute(start.worktree)
    && fs.existsSync(start.worktree) ? start.worktree : null;
  // The commit the question is about: what a gate answer will cover.
  const headSha = (worktree && git(worktree, ['rev-parse', 'HEAD'])) || 'unknown';
  const parts = groups.map((g, i) => buildQuestion(ticket, id, i, headSha, expected[i], g,
    expected.length > 1 ? 'sub-question ' + (i + 1) + ': ' : '', otherwise));
  // CON-342: nothing waits on a form question, so the worktree's copy of the
  // scripts (which `sync` does not update) reads no answer.
  checkRendered(root, raise.form ? null : worktree);

  try {
    // .concertino exists (the run log was read from it); asks may not yet.
    plainDir(root, ['.concertino']);
    plainDir(root, ['.concertino', 'asks'], true);
  } catch (e) {
    throw new AskError(e.message);
  }
  if (lstat(askPath(root, id)) && !isPlainFile(askPath(root, id))) {
    throw new AskError(askPath(root, id) + ' is not a plain file');
  }
  let previous = null;
  try { previous = JSON.parse(fs.readFileSync(askPath(root, id), 'utf8')); } catch (_) { /* first ask */ }
  const known = previous ? [].concat(previous.history || [], previous.parts || []) : [];

  const registration = {
    escalationId: id,
    ticket,
    headSha,
    registeredAt: new Date().toISOString(),
    parts,
    // Earlier wordings, so that an answer to one of them still verifies.
    history: known.filter((k) => !parts.some((p) => isDeepStrictEqual(k, p))),
  };
  const tmp = path.join(asksDir(root), id + '.json.' + crypto.randomBytes(6).toString('hex') + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(registration, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(tmp, askPath(root, id));

  return { questions: parts.map((p) => p.question), metadata: { source: SOURCE_PREFIX + root } };
}

// CON-342: an open question as the log holds it, for the driver to read before
// it rules or asks. Registers nothing.
function show(root, id) {
  const { ticket, raise, events } = findRaise(root, id);
  const raised = events.find((e) => e.kind === 'escalation.raised' && e.escalation_id === raise.id);
  const expected = raiseOptions(raised);
  if (!expected) throw new AskError('the sub-questions of ' + id + ' cannot be read');
  const subs = Array.isArray(raise.subQuestions) ? raise.subQuestions : [];
  const gates = {};
  for (const token of [].concat(...expected)) {
    if (has(POLICY.gatePassing, token)) gates[token] = POLICY.gatePassing[token].description;
  }
  return {
    escalationId: id,
    ticket,
    role: raised.role || null,
    question: raised.question || null,
    ...(subs.length
      ? { subQuestions: subs.map((s, i) => ({ question: (s && s.question) || null, options: expected[i] })) }
      : { options: expected[0] }),
    context: raised.context || null,
    ...(raised.context_ref ? { contextRef: raised.context_ref } : {}),
    ...(raised.internal !== undefined ? { internal: raised.internal, undo: raised.undo || null } : {}),
    gates,
  };
}

module.exports = { register, show, findRaise, AskError };
