'use strict';

// Filesystem access for the run event logs. Everything that touches disk lives
// here so the reducer and renderer can stay pure.

const fs = require('fs');
const path = require('path');
const escalations = require('./escalations');
// CON-365: the log of `concertino away`. It is no ticket and no run.
const { AWAY_TICKET } = require('../../core/scripts/lib/answer-verify.cjs');

function runsDir(root) {
  return path.join(root, '.concertino', 'runs');
}

function runDir(root, ticket) {
  return path.join(runsDir(root), ticket);
}

function eventsPath(root, ticket) {
  return path.join(runDir(root, ticket), 'events.jsonl');
}

function answerPath(root, ticket) {
  return path.join(runDir(root, ticket), 'answer.json');
}

// CON-216: an answer to a raise that is NOT the latest lives here, one file per
// escalation id, so a poll loop on the latest raise never reads it.
function answersDir(root, ticket) {
  return path.join(runDir(root, ticket), 'answers');
}

// Where a reaped run's full pre-kill scrollback lands (lib/ui/reap.js). Lives
// in the same per-ticket run directory as events.jsonl/answer.json, so it is
// discovered, gitignored and pruned alongside them for free (retention.js's
// prune() already removes the whole runDir, not just events.jsonl).
function scrollbackPath(root, ticket) {
  return path.join(runDir(root, ticket), 'session-scrollback.txt');
}

function listTickets(root) {
  let entries;
  try {
    entries = fs.readdirSync(runsDir(root), { withFileTypes: true });
  } catch (e) {
    return [];
  }
  return entries.filter((e) => e.isDirectory() && e.name !== AWAY_TICKET).map((e) => e.name);
}

// A malformed line is skipped and counted, never thrown. A half-written line
// from a crashed emitter must not take the whole dashboard down. This is one
// of two ways a run's `malformed` count grows — the other is a fully-parsed
// event whose reducer.js rejects a field's value (e.g. an unrecognised
// `phase.enter` phase); that event still reaches `run.events`, unlike the
// lines counted here, which never become events at all.
function readEvents(root, ticket) {
  let raw;
  try {
    raw = fs.readFileSync(eventsPath(root, ticket), 'utf8');
  } catch (e) {
    return { events: [], malformed: 0 };
  }

  const events = [];
  let malformed = 0;

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch (e) {
      malformed++;
      continue;
    }
    if (ev && typeof ev.t === 'number' && typeof ev.kind === 'string') events.push(ev);
    else malformed++;
  }

  return { events, malformed };
}

// A fresh cache instance for readAll's optional second argument. The caller
// owns the lifetime — lib/ui/watch.js creates one before its poll loop and
// reuses it for the life of the dashboard process; a caller that never
// creates one (every pre-existing call site, including readAll(root) with
// one argument) gets the old always-reparse behaviour unchanged.
function createEventsCache() {
  return new Map();
}

// Reads only the bytes appended to `ticket`'s log since `cache`'s last read
// of it, parses just the newly-complete lines, and appends them to the
// cached accumulators. Unchanged size+mtime short-circuits to the cached
// `events` array itself (not a copy) — see test/store.test.js, which checks
// this by reference equality, the only way to prove no re-parse happened.
//
// A trailing partial line (the writer mid-write) is deliberately left
// unconsumed: `offset` only advances past the last '\n' actually seen, so
// the half-line is re-read whole once its newline lands on a later poll.
//
// Truncation or a rewrite from underneath us (file size shrinks, or mtime
// moves backward — should never happen to an append-only log, but must not
// wedge this if it does) discards the cache entry and re-reads from byte 0,
// identical to a cold start.
function readIncremental(root, ticket, cache) {
  const p = eventsPath(root, ticket);
  let stat;
  try {
    stat = fs.statSync(p);
  } catch (e) {
    cache.delete(ticket);
    return { events: [], malformed: 0 };
  }

  let entry = cache.get(ticket);
  if (entry && (stat.size < entry.size || stat.mtimeMs < entry.mtimeMs)) entry = null;

  if (entry && stat.size === entry.size && stat.mtimeMs === entry.mtimeMs) {
    return { events: entry.events, malformed: entry.malformed };
  }

  const offset = entry ? entry.offset : 0;
  const events = entry ? entry.events : [];
  let malformed = entry ? entry.malformed : 0;

  const length = stat.size - offset;
  let raw = '';
  if (length > 0) {
    let fd;
    try {
      fd = fs.openSync(p, 'r');
    } catch (e) {
      cache.delete(ticket);
      return { events: [], malformed: 0 };
    }
    try {
      const buf = Buffer.alloc(length);
      fs.readSync(fd, buf, 0, length, offset);
      raw = buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  }

  let consumed = 0;
  if (raw) {
    const lastNewline = raw.lastIndexOf('\n');
    if (lastNewline !== -1) {
      const complete = raw.slice(0, lastNewline + 1);
      consumed = Buffer.byteLength(complete, 'utf8');
      for (const line of complete.split('\n')) {
        if (!line.trim()) continue;
        let ev;
        try {
          ev = JSON.parse(line);
        } catch (e) {
          malformed++;
          continue;
        }
        if (ev && typeof ev.t === 'number' && typeof ev.kind === 'string') events.push(ev);
        else malformed++;
      }
    }
  }

  cache.set(ticket, {
    offset: offset + consumed,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    events,
    malformed,
  });

  return { events, malformed };
}

// `cache`, when passed, is a Map created by createEventsCache() and owned by
// the caller across many calls — this is what lets the per-second poll loop
// in lib/ui/watch.js cost O(bytes appended) instead of O(total log size).
// Omitted (the original, single-argument signature), this behaves exactly as
// it always has: a full read and re-parse of every ticket's log, with
// nothing persisted between calls — every pre-existing call site keeps
// working unmodified.
//
// Either way, every call evicts cache entries for tickets no longer present
// on disk, so a long-lived dashboard process's cache is bounded by the
// current on-disk ticket count, not by every ticket it has ever seen.
function readAll(root, cache) {
  const out = new Map();
  const tickets = listTickets(root);

  if (cache) {
    const present = new Set(tickets);
    for (const ticket of Array.from(cache.keys())) {
      if (!present.has(ticket)) cache.delete(ticket);
    }
  }

  for (const ticket of tickets) {
    out.set(ticket, cache ? readIncremental(root, ticket, cache) : readEvents(root, ticket));
  }
  return out;
}

// CON-216: which file an answer goes to. `target` is undefined for the
// original behaviour (answer.json, whatever the log says). Otherwise it is
// { escalationId, raisedAt, allowOlder }: the raise is looked up in the log
// right now (a raise without an id by its time), and the latest raise keeps
// answer.json while any other raise gets answers/<id>.json. A raise that is
// no longer the latest is refused as 'superseded' unless allowOlder is set
// (the dashboard never sets it; the command names its target on purpose).
// The id must come from the log, so it can never be a path.
function resolveTarget(root, ticket, target) {
  if (!target) return { ok: true, file: answerPath(root, ticket) };
  const list = escalations.listEscalations(readEvents(root, ticket).events);
  const id = target.escalationId;
  const raise = id ? list.find((r) => r.id === id) : list.find((r) => !r.id && r.t === target.raisedAt);
  if (!raise) {
    return { ok: false, reason: 'unknown', error: 'no such escalation in this run\'s log; nothing was recorded' };
  }
  if (raise.latest) return { ok: true, file: answerPath(root, ticket), raise };
  const safe = id && /^[A-Za-z0-9#_.-]+$/.test(id) && id !== '.' && id !== '..';
  if (!target.allowOlder || !safe) {
    return { ok: false, reason: 'superseded', error: 'a newer escalation was raised; nothing was recorded' };
  }
  return { ok: true, file: path.join(answersDir(root, ticket), id + '.json'), raise };
}

// The control-plane write. `O_EXCL` ('wx') makes this atomic: the first writer
// wins outright, at the filesystem level, so two dashboards answering the same
// escalation at once can never both believe they succeeded — the loser gets
// EEXIST, not a silent overwrite. `emit-event.sh --await`, blocked in its poll
// loop, is the reader; it records `escalation.answered` itself once it picks
// the file up, so this function does not also emit that event — doing both
// would double it in the log (see the writer's tests and the slice2a report
// for why that split was chosen).
//
// CON-340: a driver-marked file whose question is still open holds a ruling that
// is being written, or was never logged. No writer replaces it.
function driverPending(root, ticket, file, raise) {
  const stored = readAnswerFileRaw(file);
  if (!stored || stored.source !== 'driver') return null;
  const list = escalations.listEscalations(readEvents(root, ticket).events);
  const hit = raise && raise.id ? list.find((r) => r.id === raise.id) : list[list.length - 1];
  if (hit && !hit.open) return null;
  return {
    ok: false,
    reason: 'driver-pending',
    error: 'a driver ruling is being written or was never logged, so nothing was recorded. Try again; if this '
      + 'persists, remove ' + file + ' (and rule.lock in the run folder, if present)',
  };
}

// Never throws. A permissions problem or a missing run directory is exactly
// as reportable as "already answered" — the caller (the escalation screen)
// surfaces `error` on screen rather than letting either crash the dashboard.
// `source` (CON-340) marks a driver ruling; the dashboard's answer has none.
// CON-342: `concertino answer` marks its file `cli` with its `channel`, so a
// poll loop knows that the command records the event itself.
function writeAnswer(root, ticket, answer, target, source, channel) {
  let where;
  try {
    where = resolveTarget(root, ticket, target);
    if (!where.ok) return where;
    fs.mkdirSync(path.dirname(where.file), { recursive: true });
    // CON-342: nothing reads a dashboard answer to a form question, so the file
    // it left does not stand in a ruling's way.
    if (source === 'driver' && where.raise && where.raise.form) {
      const stored = readAnswerFileRaw(where.file);
      if (stored && stored.source !== 'driver') fs.unlinkSync(where.file);
    }
    fs.writeFileSync(where.file, JSON.stringify(source ? { answer, source, channel } : { answer }), { flag: 'wx' });
    return source ? { ok: true, file: where.file } : { ok: true };
  } catch (e) {
    if (e && e.code === 'EEXIST') {
      return driverPending(root, ticket, where.file, where.raise)
        || { ok: false, reason: 'answered', error: 'already answered' };
    }
    return {
      ok: false,
      reason: 'error',
      error: 'could not write answer: ' + String((e && e.message) || e).split('\n')[0],
    };
  }
}

// Best-effort, defensive read of `answer.json` — shared by writeSubAnswer
// (to read the current state before a read-modify-write) and readSubAnswers
// (to hand the same state back to a caller). Never throws: a missing file or
// a torn/malformed one both simply mean "nothing recorded yet" to a caller.
function readAnswerFileRaw(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

// The multi-part control-plane write (CON-46). Unlike writeAnswer's single
// create-once `O_EXCL`, this file legitimately gets several updates — one per
// sub-question answered — so atomicity here comes from write-temp-then-
// `renameSync` (design.md Decision 3): `--await`'s single reader never
// observes a torn/partial write, since a rename within one directory is
// atomic on the filesystems Concertino targets. This is a weaker guarantee
// than O_EXCL's "first writer wins outright" for two dashboards racing the
// SAME sub-question index — accepted, documented risk (Decision 3) — but a
// reopen of the SAME index that has already recorded an answer (the file, as
// last read, already has a non-null slot at `index`) is refused exactly like
// `writeAnswer`'s "already answered" race, so a stale wizard step can never
// silently clobber a decision that already reached disk.
//
// Never throws — an error is exactly as reportable as "already answered";
// the caller (the escalation screen, via watch.js) surfaces `error` on
// screen rather than letting either crash the dashboard.
// CON-179: a `subAnswers` entry is either the bare value (the shape every
// slot has always had) or `{ question, value }` once a caller supplies the
// sub-question's own text — see writeSubAnswer's `question` param. Reading
// back "the value regardless of shape" is needed in more than one place
// (completeness/emptiness checks here, and the resolve loop in
// emit-event.sh has its own copy of this exact normalization in JS), so it
// is factored out once here rather than re-derived ad hoc.
function subAnswerValue(entry) {
  return (entry && typeof entry === 'object' && !Array.isArray(entry) && 'value' in entry) ? entry.value : entry;
}

function subAnswerQuestion(entry) {
  return (entry && typeof entry === 'object' && !Array.isArray(entry) && 'question' in entry) ? entry.question : null;
}

// CON-179 (cycle-2 review, finding 4): once a provenance-mismatched
// answer.json reaches `complete: true`, every slot is non-null — so every
// future writeSubAnswer() call for any index hits the "already answered"
// refusal below, forever. emit-event.sh's own resolve loop treats a
// mismatch as non-terminal (keeps polling, never resolves it), but nothing
// on the WRITE side could ever correct it: not the dashboard, not the CLI,
// only hand-deleting answer.json. Pre-CON-179 this at least resolved
// (wrongly, but resolvably) — CON-179 must not make a bad file permanently
// stuck.
//
// This mirrors the exact check emit-event.sh's try_resolve() runs (see its
// header comment for the full rationale) so "does the write side agree this
// file is stale" and "does the read side agree it is malformed" never
// diverge: an entry with no recorded `question` (the legacy shape) is never
// itself CLASSIFIED as mismatched (there is nothing in it to compare against
// sub_questions) — but it is not exempt from the discard that follows a
// mismatch found elsewhere in the same file: the whole file is discarded as
// one unit (see writeSubAnswer below), so a legacy entry sitting alongside a
// mismatched one is wiped as collateral, exactly like every other
// already-recorded answer in that file. An entry whose recorded `question`
// disagrees with the CURRENT sub_questions[index] means this file was
// answered against a different, or differently-ordered, raise of this
// escalation.
function hasProvenanceMismatch(subAnswers, subQuestions) {
  if (!Array.isArray(subQuestions)) return false; // nothing to check against
  return subAnswers.some((entry, i) => {
    const q = subAnswerQuestion(entry);
    if (q == null) return false;
    const expected = subQuestions[i] && subQuestions[i].question;
    return expected != null && q !== expected;
  });
}

// `question` is optional (and additive — every existing caller that omits it
// keeps writing the exact bare-value shape it always has). When supplied, it
// is the sub-question's own text (as raised — see lib/cli/answer.js's
// readEscalationShape and controllers/escalation.js's answer-sub dispatch,
// both of which read it from the SAME escalation.raised event this
// escalation's `total` was itself derived from). Recording it here is what
// lets emit-event.sh's resolve loop detect a stored-text-vs-currently-raised
// mismatch (CON-151's silent positional misattribution) instead of trusting
// the array's index alone.
//
// `subQuestions` (optional, additive) is the full raised sub-question array
// (same source `question` itself comes from) — passing it lets a call here
// recover from a provenance-mismatched file (see hasProvenanceMismatch
// above) by discarding it and starting fresh, instead of refusing every
// slot as "already answered" forever.
// `channel` (CON-342) is given by `concertino answer` only; see writeAnswer.
function writeSubAnswer(root, ticket, index, value, total, question, subQuestions, target, channel) {
  try {
    const where = resolveTarget(root, ticket, target);
    if (!where.ok) return where;
    const file = where.file;
    if (!Number.isInteger(index) || !Number.isInteger(total) || index < 0 || index >= total) {
      return {
        ok: false,
        reason: 'error',
        error: 'sub-question index out of range: ' + index + ' of ' + total,
      };
    }

    fs.mkdirSync(path.dirname(file), { recursive: true });

    const existing = readAnswerFileRaw(file);
    if (existing && existing.source === 'driver') {
      return driverPending(root, ticket, file, where.raise) || { ok: false, reason: 'answered', error: 'already answered' };
    }
    const arityMatches = existing && Array.isArray(existing.subAnswers) && existing.subAnswers.length === total;
    const mismatched = arityMatches && hasProvenanceMismatch(existing.subAnswers, subQuestions);
    // CON-179 (cycle-3 review, finding 3): a discard must not be silent. The
    // whole file is discarded as one unit on a mismatch (never partially —
    // there is no reliable way to tell which OTHER slots are still trustworthy
    // once one is proven to belong to a different raise), which can destroy
    // real, previously-recorded answers as collateral, including a legacy
    // entry that was never itself mismatched (see hasProvenanceMismatch's own
    // comment above). Count what is actually being thrown away so a caller
    // can tell the human, rather than resetting quietly.
    const discardedCount = mismatched
      ? existing.subAnswers.filter((a) => subAnswerValue(a) != null).length
      : 0;
    const subAnswers = (arityMatches && !mismatched)
      ? existing.subAnswers.slice()
      : new Array(total).fill(null);

    if (subAnswers[index] != null) {
      return { ok: false, reason: 'answered', error: 'already answered' };
    }

    subAnswers[index] = (question != null) ? { question, value } : value;
    const complete = subAnswers.length === total && subAnswers.every((a) => subAnswerValue(a) != null);
    const payload = { subAnswers, total, complete, ...(channel ? { source: 'cli', channel } : {}) };

    const tmp = file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(payload));
    fs.renameSync(tmp, file);
    return discardedCount > 0
      ? { ok: true, complete, discarded: true, discardedCount }
      : { ok: true, complete };
  } catch (e) {
    return {
      ok: false,
      reason: 'error',
      error: 'could not write sub-answer: ' + String((e && e.message) || e).split('\n')[0],
    };
  }
}

// Safely reads `answer.json`'s multi-part shape back — used by watch.js's
// `open-escalation` handling (design.md Decision 7) to resume the wizard at
// the first unanswered step rather than defaulting to step 0 unconditionally.
// `null` on any missing file, parse failure, or a shape that doesn't look
// like a multi-part answer (e.g. the single-question `{answer: "..."}`
// shape) — never throws, and never returns a half-valid result a caller
// might mistake for real state.
function readSubAnswers(root, ticket, target) {
  const where = resolveTarget(root, ticket, target && Object.assign({}, target, { allowOlder: true }));
  if (!where.ok) return null;
  const parsed = readAnswerFileRaw(where.file);
  if (!parsed || !Array.isArray(parsed.subAnswers) || typeof parsed.total !== 'number') return null;
  return {
    subAnswers: parsed.subAnswers,
    total: parsed.total,
    complete: !!parsed.complete,
  };
}

module.exports = {
  AWAY_TICKET, runsDir, runDir, eventsPath, answerPath, answersDir, scrollbackPath, listTickets, readEvents, readAll,
  writeAnswer, writeSubAnswer, readSubAnswers, subAnswerValue, createEventsCache,
};
