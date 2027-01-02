// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/answer-verify.cjs (the next sync overwrites local edits)
'use strict';
// answer-verify.cjs (CON-339): the one place that decides "the owner said this".
// The hook's record (form-answers/) only points at a tool call. The question,
// the answer and the decision are read from Claude Code's own transcript, on
// every call. Anything missing, unknown or unclear is a mismatch.
//
// It does not stop an agent that sets out to forge: the transcript, the record
// and the registration are files the same user can write. Node 16 compatible.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const POLICY = require('./answer-policy.json');

// CON-342: the sources whose answer closes a question raised for the form
// (answer_via=form). Every reader of the log that closes a question uses this.
const FORM_SOURCES = ['owner', 'driver'];

const TOOL = 'AskUserQuestion';
const SOURCE_PREFIX = 'concertino:';
const EXIT = { owner: 0, driver: 10, open: 11, mismatch: 12 };

const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/; // what emit-event.sh accepts
const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,127}$/; // a session or tool call id

// Values that become path components, so none holds a separator or a dot.
// emit-event.sh upper-cases the ticket it is given, so any other case would
// name a run folder other than the one checked.
const isTicket = (v) => typeof v === 'string' && v.length <= 64 && TICKET_RE.test(v) && v === v.toUpperCase();
// The shape emit-event.sh gives an id: <ticket>-<milliseconds>-<hex>.
const isEscalationId = (v, ticket) => typeof v === 'string' && v.length <= 128 && v.startsWith(ticket + '-')
  && /^[0-9]+-[0-9a-f]*$/.test(v.slice(ticket.length + 1));
const isToolUseId = (v) => typeof v === 'string' && NAME_RE.test(v);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => isObject(obj) && Object.prototype.hasOwnProperty.call(obj, key);
const own = (obj, key) => (has(obj, key) ? obj[key] : undefined);
const sorted = (list) => JSON.stringify(list.map(String).sort());

// The code a question ends in binds it to its escalation, position, commit and
// label-to-option mapping, so a registration edited later no longer fits.
function questionCode(id, index, headSha, map) {
  const pairs = Object.keys(map).sort().map((label) => [label, map[label]]);
  return crypto.createHash('sha256').update(JSON.stringify([id, index, headSha, pairs])).digest('hex').slice(0, 12);
}

const optionList = (v) => {
  if (Array.isArray(v)) return v.map(String);
  return typeof v === 'string' && v !== '' ? v.split(',') : [];
};

// The options of an escalation.raised event, one list per (sub-)question, or
// null when its sub_questions cannot be read.
function raiseOptions(raise) {
  let subs = raise.sub_questions;
  if (typeof subs === 'string' && subs !== '') {
    try { subs = JSON.parse(subs); } catch { return null; }
    if (!Array.isArray(subs)) return null;
  }
  if (Array.isArray(subs) && subs.length) return subs.map((s) => optionList(s && s.options));
  return [optionList(raise.options)];
}

class Mismatch extends Error {}
const no = (why) => { throw new Mismatch(why); };

const lstat = (p) => {
  try { return fs.lstatSync(p); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
};

// A regular file under its own name only: not a link, a FIFO or a hard link.
const isPlain = (st) => !!st && st.isFile() && st.nlink === 1;

function readJsonFile(file, what) {
  if (!isPlain(lstat(file))) no(what + ' is missing or not a plain file');
  let value = null;
  try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { no(what + ' cannot be read'); }
  if (!isObject(value)) no(what + ' cannot be read');
  return value;
}

function readLog(root, ticket) {
  let text = '';
  try {
    text = fs.readFileSync(path.join(root, '.concertino', 'runs', ticket, 'events.jsonl'), 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return text.split('\n').map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(isObject);
}

// The record files of an escalation, by tool call id.
function recordIds(root, ticket, id) {
  const parts = ['.concertino', 'runs', ticket, 'form-answers', id];
  let names;
  try { names = fs.readdirSync(path.join(root, ...parts)); } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  if (!names.length) return [];
  parts.reduce((dir, part) => {
    const next = path.join(dir, part);
    const st = lstat(next);
    if (!st || !st.isDirectory()) no('the record folder is not a plain directory');
    return next;
  }, root);
  return names.map((name) => {
    const toolUseId = name.endsWith('.json') ? name.slice(0, -5) : '';
    if (!isToolUseId(toolUseId)) no('the record folder holds a file that is not a record');
    return toolUseId;
  });
}

// ---------- the transcript --------------------------------------------------

function findTranscript(configDir, session) {
  const projects = path.join(configDir, 'projects');
  let names = [];
  try { names = fs.readdirSync(projects); } catch { no('the transcript was not found'); }
  const found = [];
  for (const name of names) {
    const file = path.join(projects, name, session + '.jsonl');
    const st = lstat(file);
    if (st) found.push({ file, st });
  }
  if (!found.length) no('the transcript was not found');
  if (found.length > 1) no('there is more than one transcript of that session');
  if (!isPlain(found[0].st)) no('the transcript is not a plain file');
  return found[0].file;
}

// Calls `use` with every line that holds `needle`. Transcripts can be large, so
// the file is read in chunks and no other line is turned into text.
function eachLineWith(file, needle, use) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const chunk = Buffer.alloc(1 << 16);
    let pieces = [];
    const flush = () => {
      const line = Buffer.concat(pieces);
      pieces = [];
      if (line.includes(needle)) use(line.toString('utf8'));
    };
    let read;
    while ((read = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
      let from = 0;
      let at;
      const data = chunk.subarray(0, read);
      while ((at = data.indexOf(10, from)) !== -1) {
        pieces.push(Buffer.from(data.subarray(from, at)));
        flush();
        from = at + 1;
      }
      if (from < read) pieces.push(Buffer.from(data.subarray(from)));
    }
    if (pieces.length) flush();
  } finally {
    fs.closeSync(fd);
  }
}

// The call line and the result line of one form, each exactly once.
function formLines(file, toolUseId) {
  const calls = [];
  const results = [];
  eachLineWith(file, toolUseId, (text) => {
    let line = null;
    try { line = JSON.parse(text); } catch { no('a transcript line about the form cannot be read'); }
    const content = isObject(line) && isObject(line.message) && Array.isArray(line.message.content) ? line.message.content : [];
    for (const block of content) {
      if (!isObject(block)) continue;
      if (line.type === 'assistant' && block.type === 'tool_use' && block.id === toolUseId) calls.push({ line, block });
      if (line.type === 'user' && block.type === 'tool_result' && block.tool_use_id === toolUseId) results.push({ line, block });
    }
  });
  if (calls.length !== 1) no('the transcript does not hold exactly one call of the form');
  if (results.length !== 1) no('the transcript does not hold exactly one result of the form');
  return { call: calls[0], result: results[0] };
}

const realPath = (p) => { try { return fs.realpathSync(p); } catch { return null; } };

// The form as the owner answered it, or a mismatch.
function ownerForm(root, configDir, record, toolUseId) {
  if (typeof record.session !== 'string' || !NAME_RE.test(record.session)) no('the record names no session');
  const { call, result } = formLines(findTranscript(configDir, record.session), toolUseId);
  for (const { line } of [call, result]) {
    if (line.isSidechain !== false || line.sessionId !== record.session) no('the form was not asked in the recorded session itself');
  }
  if (call.block.name !== TOOL) no('the recorded call is not a form');
  if (result.block.is_error !== undefined && result.block.is_error !== false) no('the form ended in an error');

  const input = call.block.input;
  const source = isObject(input) && isObject(input.metadata) ? input.metadata.source : undefined;
  if (typeof source !== 'string' || !source.startsWith(SOURCE_PREFIX)) no('the form was not asked for concertino');
  const asked = realPath(source.slice(SOURCE_PREFIX.length));
  if (asked === null || asked !== realPath(root)) no('the form was asked for another project');

  const line = result.line;
  const decision = line.permissionDecision;
  if (!isObject(decision)) no('the result holds no permission decision');
  if (decision.decision !== 'accept' || decision.source !== 'user_temporary' || decision.reasonType !== undefined) {
    no('the owner did not give this answer (the decision is not the owner\'s own)');
  }
  if (line.toolDenialKind !== undefined) no('the form was refused or dismissed');
  if (line.executedInput !== undefined) no('the form\'s input was replaced before it ran');
  const response = line.toolUseResult;
  if (!isObject(response) || !isObject(response.answers) || !Array.isArray(response.questions)) no('the result holds no answers');
  if (has(response, 'afkTimeoutMs')) no('the form closed itself');
  const time = typeof line.timestamp === 'string' ? Date.parse(line.timestamp) : NaN;
  if (!Number.isFinite(time)) no('the result holds no time');
  if (!Array.isArray(input.questions)) no('the form holds no questions');
  return { time, asked: input.questions, shown: response.questions, answers: response.answers, annotations: response.annotations };
}

// ---------- one record ------------------------------------------------------

// The registration entry this question was asked from, or a mismatch.
function entryOf(entries, id, ticket, index, question) {
  const text = question.question;
  const found = entries.find((e) => isObject(e) && e.index === index && typeof e.headSha === 'string' && isObject(e.map)
    && isDeepStrictEqual(e.question, question)
    && text.endsWith('[' + ticket + ' ' + questionCode(id, index, e.headSha, e.map) + ']'));
  if (!found) no('the question does not match a registered ask of this escalation');
  return found;
}

function checkOptions(question, map, expected) {
  const options = Array.isArray(question.options) ? question.options : [];
  const labels = options.map((o) => (isObject(o) ? o.label : undefined));
  if (new Set(labels).size !== labels.length || labels.length !== Object.keys(map).length
    || !labels.every((label) => has(map, label)) || sorted(Object.values(map)) !== sorted(expected)) {
    no('the question does not offer the escalation\'s options');
  }
  for (const option of options) {
    const token = map[option.label];
    const fixed = own(POLICY.gatePassing, token);
    if (fixed && option.description !== fixed.description) {
      no('the option ' + token + ' does not show the description of this project\'s policy: run `concertino sync`, '
        + 'then raise the question again');
    }
  }
}

function checkRecord(ctx, toolUseId) {
  const { root, configDir, id, ticket, expected } = ctx;
  const dir = path.join(root, '.concertino', 'runs', ticket, 'form-answers', id);
  const record = readJsonFile(path.join(dir, toolUseId + '.json'), 'the record');
  if (record.escalationId !== id || record.ticket !== ticket || record.toolUseId !== toolUseId
    || !Array.isArray(record.parts) || record.parts.length !== expected.length) {
    no('the record does not fit the escalation');
  }
  const form = ownerForm(root, configDir, record, toolUseId);
  const parts = record.parts.map((part, index) => {
    const question = isObject(part) ? part.question : null;
    if (!isObject(question) || typeof question.question !== 'string') no('the record does not fit the escalation');
    const text = question.question;
    for (const list of [form.asked, form.shown]) {
      const same = list.filter((q) => isObject(q) && q.question === text);
      if (same.length !== 1 || !isDeepStrictEqual(same[0], question)) no('the form did not ask the recorded question');
    }
    const entry = entryOf(ctx.entries, id, ticket, index, question);
    checkOptions(question, entry.map, expected[index]);
    const answer = own(form.answers, text);
    if (typeof answer !== 'string' || answer === '') no('the form holds no answer to the question');
    const token = own(entry.map, answer);
    const option = token === undefined ? null : token;
    if (part.answer !== answer || part.option !== option) no('the record does not hold the answer the form holds');
    const note = own(own(form.annotations, text), 'notes');
    return { answer, option, notes: typeof note === 'string' && note !== '' ? note : null, headSha: entry.headSha };
  });
  return { time: form.time, parts };
}

// ---------- the escalation --------------------------------------------------

// The policy rule for exactly these options, one list per (sub-)question.
const policyRule = (expected) => (expected.length === 1
  ? POLICY.driver.find((r) => sorted(r.options) === sorted(expected[0])) : undefined);

// An option's words, so that no punctuation hides one.
const wordsOf = (option) => option.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// CON-365: why a question its raiser marked internal is still not the driver's,
// or null. The words of an option can only refuse, never open an unmarked one.
function internalRefusal(raise, expected, answer) {
  const { raisers, reservedTokens, reservedWords, unchosenWords } = POLICY.internal;
  if (String(raise.internal) !== 'true' || typeof raise.undo !== 'string' || !raise.undo.trim()) {
    return 'it is not marked internal=true with an undo text';
  }
  if (expected.length !== 1 || (raise.sub_questions !== undefined && raise.sub_questions !== '')) return 'it has several parts';
  if (!raisers.includes(raise.role)) return 'the driver never rules a question of the role ' + JSON.stringify(raise.role);
  const options = expected[0];
  if (options.length < 2) return 'it offers fewer than two options';
  const tokens = [...Object.keys(POLICY.gatePassing), ...POLICY.driver.flatMap((r) => r.options), ...reservedTokens];
  // A token is the whole option; one of several words also counts inside it.
  const names = (words, token) => words.join('-') === token
    || (token.includes('-') && ('-' + words.join('-') + '-').includes('-' + token + '-'));
  if (options.map(wordsOf).some((words) => tokens.some((t) => names(words, t)) || words.some((w) => reservedWords.includes(w)))) {
    return 'it offers an option that halts, passes or delivers';
  }
  if (!options.includes(answer)) return JSON.stringify(answer) + ' is not an option it offers';
  if (wordsOf(answer).some((w) => unchosenWords.includes(w))) return 'to park or wait is to leave the question open';
  return null;
}

function delegated(raise, expected, answer) {
  const rule = policyRule(expected);
  if (!rule) return !internalRefusal(raise, expected, answer);
  return rule.rule.includes(answer) && !rule.rule.some((o) => has(POLICY.gatePassing, o));
}

// ---------- away periods (CON-365, CON-372) ---------------------------------
// The one statement of what opens an away period and what ends one, for
// `concertino away` and `rule` (lib/ask/away.js) and for `verify`.

const AWAY_TICKET = 'AWAY-0'; // the log of `concertino away`; no ticket, no run
const AWAY_START = 'start-away';
// The policy file's words for `start-away` name this limit too.
const AWAY_LIMIT_MS = 12 * 60 * 60 * 1000;

const isAwayStartLine = (e) => e.kind === 'escalation.answered' && e.answer === AWAY_START;
const isAwayCloseLine = (e, since) => e.kind === 'away.closed' && e.t >= since;
const isOwnerLineAfter = (e, id, since) => e.kind === 'escalation.answered'
  && (e.answer_source === 'owner' || e.answer_source === 'form-hook') && e.escalation_id !== id && e.t > since;

// What the answer to `id` opens: { since }, { noted: true } or null. A log line
// alone never opens anything.
function awayOpening(root, id, opts = {}) {
  const checked = verify(root, id, { configDir: opts.configDir, opening: true });
  if (checked.status !== 'owner' || checked.options[0] !== AWAY_START) return null;
  // A note may hold a condition, which no code can judge: it opens nothing.
  if (checked.notes[0]) return { noted: true };
  return { since: checked.parts[0].since }; // the transcript's time, never a log line's
}

// Whether every time falls inside an away period, ended or not. A log that is
// there and cannot be read throws.
function allInAwayPeriods(root, configDir, times) {
  // The lines `away` counts too: a damaged one is skipped.
  const lines = (ticket) => readLog(root, ticket).filter((e) => typeof e.t === 'number' && typeof e.kind === 'string');
  const away = lines(AWAY_TICKET);
  const runs = fs.readdirSync(path.join(root, '.concertino', 'runs'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== AWAY_TICKET);
  const all = [away, ...runs.map((d) => lines(d.name))].flat();

  const periods = [];
  const seen = new Set();
  away.forEach((line, at) => {
    const id = line.escalation_id;
    if (!isAwayStartLine(line) || seen.has(id)) return;
    seen.add(id);
    const opening = awayOpening(root, id, { configDir });
    if (!opening || opening.noted) return;
    const { since } = opening;
    // A later opening ends this one whether it verifies or not, as for `away`,
    // which looks at the newest one only.
    const later = away.slice(at + 1).find((e) => isAwayStartLine(e) && e.escalation_id !== id);
    const ends = all.filter((e) => isOwnerLineAfter(e, id, since))
      .concat(away.filter((e) => isAwayCloseLine(e, since)), later || [])
      .map((e) => e.t);
    periods.push({ since, end: ends.reduce((a, b) => Math.min(a, b), since + AWAY_LIMIT_MS) });
  });
  return times.every((t) => Number.isFinite(t) && periods.some((p) => t >= p.since && t < p.end));
}

// ---------- without a record -------------------------------------------------

// Without a record, only the log speaks, and it can never say "the owner".
function withoutRecord(ctx, events, raise) {
  const { root, configDir, id, expected } = ctx;
  const answers = events.filter((e) => e.kind === 'escalation.answered' && e.escalation_id === id);
  if (answers.some((e) => e.answer_source === 'owner' || e.answer_source === 'form-hook')) {
    no('the log claims an answer of the owner and there is no record of it');
  }
  const rulings = answers.filter((e) => e.answer_source === 'driver');
  if (rulings.length) {
    if (!rulings.every((e) => delegated(raise, expected, e.answer))) no('the driver ruled on a decision that is not delegated to it');
    // A marked choice is the driver's only while the owner is away. Not asked
    // of an opening's own check, which a driver result can never pass.
    if (!policyRule(expected) && !ctx.opening && !allInAwayPeriods(root, configDir, rulings.map((e) => e.t))) {
      no('the driver ruled on a marked question while no away period was open');
    }
    const given = rulings[rulings.length - 1].answer;
    return { status: 'driver', options: [given], answers: [given], reason: 'ruled by the driver, not answered by the owner' };
  }
  return {
    status: 'open',
    reason: answers.length ? 'the answer in the log is not a form answer' : 'no form answer yet',
  };
}

function judgeEscalation(root, configDir, id, ticket, opening) {
  const events = readLog(root, ticket);
  const raises = events.filter((e) => e.kind === 'escalation.raised' && e.escalation_id === id);
  if (raises.length !== 1) no(raises.length ? 'the id is on more than one raise in the log' : 'the log holds no escalation with this id');
  const expected = raiseOptions(raises[0]);
  if (!expected) no('the sub-questions of the escalation cannot be read');

  const toolUseIds = recordIds(root, ticket, id);
  if (!toolUseIds.length) return withoutRecord({ root, configDir, id, expected, opening }, events, raises[0]);

  const registration = readJsonFile(path.join(root, '.concertino', 'asks', id + '.json'), 'the registration');
  if (registration.escalationId !== id || registration.ticket !== ticket) no('the registration does not fit the escalation');
  const entries = [].concat(registration.history || [], registration.parts || []);
  const ctx = { root, configDir, id, ticket, expected, entries };
  const records = toolUseIds.map((t) => checkRecord(ctx, t)).sort((a, b) => a.time - b.time);

  const parts = expected.map((offered, i) => {
    const chosen = records.filter((r) => r.parts[i].option !== null);
    if (new Set(chosen.map((r) => r.parts[i].option)).size > 1) no('two form answers choose different options');
    return {
      offered,
      option: chosen.length ? chosen[0].parts[i].option : null,
      since: chosen.length ? chosen[0].time : null, // the earliest answer that chose it
      headSha: chosen.length ? chosen[chosen.length - 1].parts[i].headSha : null,
    };
  });
  const latest = records[records.length - 1].parts;
  return {
    status: 'owner',
    options: parts.map((p) => p.option),
    answers: latest.map((p) => p.answer),
    notes: latest.map((p) => p.notes),
    head_sha: latest[0].headSha,
    reason: null,
    parts,
  };
}

// Returns { id, ticket, status, options, answers, notes, head_sha, reason,
// parts }. Never throws: what cannot be checked is a mismatch.
function verify(root, id, opts = {}) {
  const configDir = opts.configDir || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const shaped = typeof id === 'string' ? /^(.+)-[0-9]+-[0-9a-f]*$/.exec(id) : null;
  const ticket = shaped && isTicket(shaped[1]) && isEscalationId(id, shaped[1]) ? shaped[1] : null;
  const base = { id, ticket, status: 'mismatch', options: [], answers: [], notes: [], head_sha: null, reason: null, parts: [] };
  try {
    if (!ticket) no('this is not an escalation id');
    return Object.assign(base, judgeEscalation(root, configDir, id, ticket, opts.opening));
  } catch (e) {
    // Never e.message of another error: a parse error can quote a transcript.
    base.reason = e instanceof Mismatch ? e.message : 'it could not be checked (' + (e.code || e.name) + ')';
    return base;
  }
}

module.exports = {
  verify, questionCode, raiseOptions, isTicket, isEscalationId, isToolUseId, EXIT, SOURCE_PREFIX, TOOL, FORM_SOURCES,
  policyRule, internalRefusal,
  AWAY_TICKET, AWAY_START, AWAY_LIMIT_MS, awayOpening, isAwayStartLine, isAwayCloseLine, isOwnerLineAfter,
};
