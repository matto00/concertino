'use strict';

// CON-335: what the form hook does. A record is made only for a question that
// equals a registered one. Its event carries answer_source=form-hook, which
// every reader of the log skips, so it closes nothing. CON-342: for a question
// raised with answer_via=form the event is the owner's answer and closes it,
// unless a part of a gate question was typed as free text.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { isDeepStrictEqual } = require('util');
const store = require('../ui/store');
const E = require('../ui/escalations');
const { toOptions } = require('../ui/reducer');
const {
  TOOL, SOURCE_PREFIX, isTicket, isEscalationId, isToolUseId, plainDir, isPlainFile, childEnv, mainCheckout, asksDir,
} = require('./common');
const POLICY = require('../../core/scripts/lib/answer-policy.json');

// The plugin's own copy. The source path is model-supplied: nothing under it is
// ever run or sourced.
const EMIT = path.resolve(__dirname, '..', '..', 'core', 'scripts', 'emit-event.sh');
// Well below emit-event.sh's 4000: a cut line loses answer_source, and would
// then read as a resolution.
const EVENT_BUDGET = 3000;
// The fields emit-event.sh adds itself (t, kind, ticket, role, session).
const EVENT_OVERHEAD = 400;
// emit-event.sh's own cap on a line.
const MAX_LINE = 4000;
const TEXT_FIELDS = ['form_option', 'form_answer', 'form_notes'];
const ANSWER_FIELDS = ['answer', 'sub_answers'];
// A note outlives its form only when the form was dismissed.
const NOTE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// ---------- the source noted at PreToolUse ---------------------------------
// The desktop app drops `metadata` from PostToolUse (CON-327).

// Only noteSource creates it: a form that is not ours leaves nothing behind.
function noteDir(create) {
  const data = process.env.CLAUDE_PLUGIN_DATA;
  const uid = process.getuid ? process.getuid() : 0;
  const dir = data ? path.join(data, 'ask-sources') : path.join(os.tmpdir(), 'concertino-ask-' + uid);
  if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || (process.getuid && st.uid !== uid)) throw new Error('the note directory is not ours: ' + dir);
  return dir;
}

function sourceOf(toolInput) {
  const source = toolInput && toolInput.metadata && toolInput.metadata.source;
  return typeof source === 'string' && source.startsWith(SOURCE_PREFIX) ? source : null;
}

function pruneNotes(dir) {
  for (const name of fs.readdirSync(dir).slice(0, 500)) {
    const file = path.join(dir, name);
    try {
      if (isToolUseId(name) && isPlainFile(file) && Date.now() - fs.lstatSync(file).mtimeMs > NOTE_MAX_AGE_MS) fs.unlinkSync(file);
    } catch (_) { /* another session took it first */ }
  }
}

function noteSource(payload) {
  const source = sourceOf(payload.tool_input);
  if (!source || !isToolUseId(payload.tool_use_id)) return;
  const dir = noteDir(true);
  pruneNotes(dir);
  // Created exclusively, so never written through a link.
  fs.writeFileSync(path.join(dir, payload.tool_use_id), source, { flag: 'wx' });
}

function takeNote(toolUseId) {
  if (!isToolUseId(toolUseId)) return null;
  try {
    const file = path.join(noteDir(), toolUseId);
    if (!isPlainFile(file)) return null;
    const source = fs.readFileSync(file, 'utf8');
    fs.unlinkSync(file);
    return source.startsWith(SOURCE_PREFIX) ? source : null;
  } catch (_) {
    return null;
  }
}

// ---------- matching --------------------------------------------------------

function registrations(root) {
  let names = [];
  try {
    plainDir(root, ['.concertino', 'asks']);
    names = fs.readdirSync(asksDir(root));
  } catch (_) { return []; }
  return names.filter((n) => n.endsWith('.json')).map((n) => {
    const file = path.join(asksDir(root), n);
    try {
      if (!isPlainFile(file)) return null;
      const reg = JSON.parse(fs.readFileSync(file, 'utf8'));
      return reg && reg.escalationId + '.json' === n && Array.isArray(reg.parts) && reg.parts.length
        && reg.parts.every((p) => p && p.question && p.map) ? reg : null;
    } catch (_) {
      return null;
    }
  }).filter(Boolean);
}

const textOf = (q) => (q && typeof q.question === 'string' ? q.question : null);
const own = (obj, key) => (obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);

// The parts of one escalation as answered in this call, or null unless every
// part was asked word for word and answered.
function answeredParts(reg, payload) {
  const asked = (payload.tool_input && payload.tool_input.questions) || [];
  const shown = payload.tool_response.questions;
  const parts = [];
  for (const part of reg.parts) {
    const same = (q) => isDeepStrictEqual(q, part.question);
    if (!asked.some(same) || (Array.isArray(shown) && !shown.some(same))) return null;
    const text = part.question.question;
    const answer = own(payload.tool_response.answers, text);
    if (typeof answer !== 'string' || answer === '') return null;
    const option = own(part.map, answer);
    const notes = own(own(payload.tool_response.annotations, text), 'notes');
    parts.push({
      question: part.question,
      answer,
      option: option === undefined ? null : option,
      notes: typeof notes === 'string' && notes !== '' ? notes : null,
    });
  }
  return parts;
}

// ---------- recording -------------------------------------------------------

// The open raise a registration claims to be about, read from the run's own
// log. Throws unless the run folder and its log are plain (the event is appended
// to that file), the escalation is open there, and the registration offers the
// escalation's options, with the policy's words for a gate-passing one.
// Null when this same tool call already closed it: a repeat firing.
function openRaise(root, reg, toolUseId) {
  const run = plainDir(root, ['.concertino', 'runs', reg.ticket]);
  if (!isPlainFile(path.join(run, 'events.jsonl'))) throw new Error('the run has no plain event log');
  const { events } = store.readEvents(root, reg.ticket);
  const raise = E.listEscalations(events).find((r) => r.id === reg.escalationId);
  if (!raise || !raise.open) {
    if (events.some((e) => e.kind === 'escalation.answered' && e.answer_source === 'owner'
      && e.escalation_id === reg.escalationId && e.tool_use_id === toolUseId)) return null;
    throw new Error('the run log holds no open escalation with this id');
  }

  const subs = Array.isArray(raise.subQuestions) ? raise.subQuestions : [];
  const expected = subs.length ? subs.map((s) => toOptions(s && s.options)) : [raise.options];
  const sorted = (list) => JSON.stringify(list.map(String).sort());
  const fits = reg.parts.length === expected.length && reg.parts.every((part, i) => (
    sorted(Object.values(part.map)) === sorted(expected[i])
    && (part.question.options || []).every((o) => {
      const token = own(part.map, o.label);
      const policy = own(POLICY.gatePassing, token);
      return token !== undefined && (!policy || o.description === policy.description);
    })));
  if (!fits) throw new Error('the registration does not fit the escalation');
  return events.find((e) => e.kind === 'escalation.raised' && e.escalation_id === reg.escalationId);
}

// From the log, and only a safe name.
const safeProject = (raise) => (typeof raise.project === 'string' && /^[A-Za-z0-9._ -]{1,100}$/.test(raise.project)
  ? raise.project : null);

// Does this form close the question? Only one raised for the form, and not when
// it offers a gate option and a part was typed as free text.
function closes(raise, reg, parts) {
  const gate = reg.parts.some((p) => Object.values(p.map).some((t) => own(POLICY.gatePassing, t)));
  return raise.answer_via === 'form' && (!gate || parts.every((p) => p.option !== null));
}

function eventFields(raise, reg, record, recordRef, closing) {
  const multi = record.parts.length > 1;
  const pick = (key) => (multi ? JSON.stringify(record.parts.map((p) => p[key])) : record.parts[0][key]);
  const chosen = record.parts.map((p) => (p.option === null ? p.answer : p.option));
  const fields = [
    // Else emit-event.sh picks its own.
    ...(safeProject(raise) ? [['project', safeProject(raise)]] : []),
    ['escalation_id', reg.escalationId],
    ['answer_source', closing ? 'owner' : 'form-hook'],
    ...(closing ? [['resolution_channel', 'chat'],
      multi ? ['sub_answers', JSON.stringify(chosen)] : ['answer', chosen[0]]] : []),
    ['record', recordRef],
    ['head_sha', record.headSha],
    ['form_session', record.session],
    ['tool_use_id', record.toolUseId],
  ];
  if (multi || record.parts[0].option !== null) fields.push(['form_option', pick('option')]);
  fields.push(['form_answer', pick('answer')]);
  if (record.parts.some((p) => p.notes !== null)) fields.push(['form_notes', pick('notes')]);
  return fields.map(([k, v]) => [k, String(v).split('\u0000').join('')]);
}

const lineBytes = (fields) => fields.reduce(
  (n, [k, v]) => n + Buffer.byteLength(JSON.stringify(k) + ':' + JSON.stringify(v) + ',', 'utf8'), EVENT_OVERHEAD);

// The owner's answer, appended here: emit-event.sh refuses it from a caller.
// The fields it adds itself are the ones it would add.
function appendOwnerLine(root, raise, reg, fields) {
  const session = Buffer.from(process.env.CLAUDE_CODE_SESSION_ID || '', 'utf8').subarray(0, 128).toString('utf8');
  const event = Object.assign({
    t: Date.now(),
    kind: 'escalation.answered',
    project: safeProject(raise) || process.env.CONCERTINO_PROJECT || path.basename(root),
    ticket: reg.ticket,
    role: 'script',
  }, session ? { session } : {}, Object.fromEntries(fields.filter(([k]) => k !== 'project')));
  const line = Buffer.from(JSON.stringify(event) + '\n', 'utf8');
  if (line.length > MAX_LINE) throw new Error('the event is too long for one line');
  const log = path.join(root, '.concertino', 'runs', reg.ticket, 'events.jsonl');
  const { O_WRONLY, O_APPEND, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  try {
    const fd = fs.openSync(log, O_WRONLY | O_APPEND | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0));
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1) throw new Error('the run has no plain event log');
      if (fs.writeSync(fd, line) !== line.length) throw new Error('the line was only partly written');
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    throw new Error('the event was not written: ' + e.message);
  }
}

function appendEvent(root, raise, reg, record, ref, closing) {
  let fields = eventFields(raise, reg, record, ref, closing);
  // Too long: the text stays in the record file, which `record` points at.
  for (const drop of [TEXT_FIELDS, ANSWER_FIELDS]) {
    if (lineBytes(fields) > EVENT_BUDGET) fields = fields.filter(([k]) => !drop.includes(k));
  }
  if (lineBytes(fields) > EVENT_BUDGET) throw new Error('the event is too long for one line');
  if (closing) return appendOwnerLine(root, raise, reg, fields);
  const args = [EMIT, 'escalation.answered', 'ticket=' + reg.ticket, 'role=script'].concat(fields.map(([k, v]) => k + '=' + v));
  const r = spawnSync('bash', args, {
    cwd: root, encoding: 'utf8', timeout: 20000, env: childEnv({ CONCERTINO_NO_PROJECT_ENV: '1' }),
  });
  if (r.status !== 0) {
    const why = String(r.stderr || '').trim().split('\n').pop() || (r.error && r.error.message) || 'exit ' + r.status;
    throw new Error('the event was not written: ' + why);
  }
}

// Returns { repeat, closed }; throws when nothing could be recorded.
function recordOne(root, reg, parts, payload) {
  const toolUseId = payload.tool_use_id;
  if (!isTicket(reg.ticket) || !isEscalationId(reg.escalationId, reg.ticket) || !isToolUseId(toolUseId)) {
    throw new Error('the ticket, escalation id or tool call id is not a plain name');
  }
  const raise = openRaise(root, reg, toolUseId);
  if (!raise) return { repeat: true, closed: true };
  const dirs = ['.concertino', 'runs', reg.ticket, 'form-answers', reg.escalationId];
  const ref = [...dirs, toolUseId + '.json'].join('/');
  const file = path.join(root, ref);
  const session = String(payload.session_id || '');
  const record = {
    escalationId: reg.escalationId,
    ticket: reg.ticket,
    headSha: /^[0-9a-f]{40,64}$/.test(reg.headSha) ? reg.headSha : 'unknown',
    session: /^[A-Za-z0-9_-]{1,128}$/.test(session) ? session : '',
    toolUseId,
    transcriptPath: payload.transcript_path || null,
    source: SOURCE_PREFIX + root,
    recordedAt: new Date().toISOString(),
    parts,
  };
  plainDir(root, dirs, true);
  try {
    // Created exclusively: a repeat firing adds no second event.
    const { O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW } = fs.constants;
    fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n', { flag: O_WRONLY | O_CREAT | O_EXCL | (O_NOFOLLOW || 0) });
  } catch (e) {
    // Only a record file is an earlier record: a link at its name, dangling or
    // not, holds nothing that was recorded.
    if (e.code === 'EEXIST' && isPlainFile(file)) return { repeat: true, closed: false };
    if (e.code === 'EEXIST') throw new Error(ref + ' exists and is not a plain file');
    throw e;
  }
  const closing = closes(raise, reg, parts);
  try {
    appendEvent(root, raise, reg, record, ref, closing);
  } catch (e) {
    fs.rmSync(file, { force: true });
    throw e;
  }
  return { repeat: false, closed: closing };
}

// Whether the run log says this question was raised for the form. False when
// that cannot be read: the question is then spoken of as before.
function isFormQuestion(root, reg) {
  try {
    if (!isTicket(reg.ticket)) return false;
    // Plain before it is read: a FIFO here would hang the hook.
    if (!isPlainFile(path.join(plainDir(root, ['.concertino', 'runs', reg.ticket]), 'events.jsonl'))) return false;
    return store.readEvents(root, reg.ticket).events.some(
      (e) => e.kind === 'escalation.raised' && e.escalation_id === reg.escalationId && e.answer_via === 'form');
  } catch (_) {
    return false;
  }
}

// What the driver is told about one escalation.
function outcome(reg, parts, done, form) {
  const what = parts.map((p) => (p.option === null ? 'free text' : p.option)).join(', ');
  const said = done.repeat ? 'already recorded' : 'recorded ' + what;
  if (!form) return said;
  return said + (done.closed
    ? (reg.ticket === store.AWAY_TICKET ? '; check it with concertino verify ' + reg.escalationId + ', there is no run to resume'
      : '; verify it, then send the run RESUME ' + reg.ticket)
    : '; the question stays open, ask the same id again; do not resume the run');
}

// PostToolUse. Returns the text to tell the driver, or null to stay silent.
function record(payload) {
  const noted = takeNote(payload.tool_use_id);
  const source = sourceOf(payload.tool_input) || noted;
  if (!source) return null;
  const response = payload.tool_response;
  const nothing = (why) => 'concertino: the form hook recorded nothing (' + why + '). The question stays open.';
  if (!response || typeof response !== 'object') return nothing('the form returned no response');
  if (Object.prototype.hasOwnProperty.call(response, 'afkTimeoutMs')) return nothing('the form closed itself');
  if (!response.answers || !Object.keys(response.answers).length) return nothing('no answer');

  const given = source.slice(SOURCE_PREFIX.length);
  const root = path.isAbsolute(given) && fs.existsSync(given) ? fs.realpathSync(given) : null;
  const main = root && mainCheckout(root);
  if (!main || fs.realpathSync(main) !== root) throw new Error('the form source is not a main checkout');

  const asked = ((payload.tool_input && payload.tool_input.questions) || []).map(textOf);
  const lines = [];
  for (const reg of registrations(root)) {
    if (!reg.parts.some((p) => asked.includes(textOf(p.question)))) continue;
    // One bad registration never stops another ticket's record.
    const form = isFormQuestion(root, reg);
    const say = (text) => lines.push({ form, text: reg.escalationId + ': ' + text });
    try {
      const parts = answeredParts(reg, payload);
      if (!parts) {
        say('nothing recorded (a question differs from the registered one, or is unanswered)');
        continue;
      }
      say(outcome(reg, parts, recordOne(root, reg, parts, payload), form));
    } catch (e) {
      say('NOT recorded (' + e.message + ')');
    }
  }
  if (!lines.length) return nothing('no question matched a registered ask');
  // A form question has no other answer path, so it is never pointed to one.
  const asBefore = 'A form record closes nothing and passes no gate: '
    + 'answer the escalation through the current answer path as well.';
  const mixed = lines.some((l) => l.form);
  const told = lines.map((l) => (mixed && !l.form ? l.text + '. ' + asBefore.slice(0, -1) : l.text)).join('; ') + '.';
  return 'concertino form hook. ' + told + (mixed ? '' : ' ' + asBefore);
}

// The whole hook: returns what to print, or null.
function handle(payload) {
  if (!payload || payload.tool_name !== TOOL) return null;
  const event = payload.hook_event_name;
  let text = null;
  try {
    if (event === 'PreToolUse') noteSource(payload);
    else if (event === 'PostToolUse') text = record(payload);
  } catch (e) {
    if (event === 'PostToolUse') text = 'concertino: the form hook failed: ' + e.message;
  }
  return text ? { hookSpecificOutput: { hookEventName: event, additionalContext: text } } : null;
}

module.exports = { handle };
