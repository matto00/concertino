'use strict';

// Filesystem access for the run event logs. Everything that touches disk lives
// here so the reducer can stay pure.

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
// escalation id, so it never stands for the latest raise.
function answersDir(root, ticket) {
  return path.join(runDir(root, ticket), 'answers');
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
// from a crashed emitter must not take a whole reader down. This is one of two
// ways a run's `malformed` count grows — the other is a fully-parsed event
// whose reducer.js rejects a field's value (e.g. an unrecognised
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

function readAll(root) {
  const out = new Map();
  for (const ticket of listTickets(root)) out.set(ticket, readEvents(root, ticket));
  return out;
}

// CON-216: which file an answer goes to. `target` is undefined for the
// original behaviour (answer.json, whatever the log says). Otherwise it is
// { escalationId, raisedAt, allowOlder }: the raise is looked up in the log
// right now (a raise without an id by its time), and the latest raise keeps
// answer.json while any other raise gets answers/<id>.json. A raise that is
// no longer the latest is refused as 'superseded' unless allowOlder is set.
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

// The control-plane write. `O_EXCL` ('wx') makes this atomic: the first writer
// wins outright, at the filesystem level, so two writers answering the same
// escalation at once can never both believe they succeeded — the loser gets
// EEXIST, not a silent overwrite. This function does not emit
// `escalation.answered`; `concertino rule` records that itself.
//
// Never throws. A permissions problem or a missing run directory is exactly
// as reportable as "already answered" — the caller surfaces `error`.
// `source` (CON-340) marks a driver ruling.
function writeAnswer(root, ticket, answer, target, source) {
  let where;
  try {
    where = resolveTarget(root, ticket, target);
    if (!where.ok) return where;
    fs.mkdirSync(path.dirname(where.file), { recursive: true });
    // CON-342: a file without the driver mark is not a ruling on a form
    // question, so one left there does not stand in a ruling's way.
    if (source === 'driver' && where.raise && where.raise.form) {
      const stored = readAnswerFileRaw(where.file);
      if (stored && stored.source !== 'driver') fs.unlinkSync(where.file);
    }
    fs.writeFileSync(where.file, JSON.stringify(source ? { answer, source } : { answer }), { flag: 'wx' });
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

// Best-effort, defensive read of an answer file. Never throws: a missing file
// or a torn/malformed one both simply mean "nothing recorded yet".
function readAnswerFileRaw(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

module.exports = {
  AWAY_TICKET, runsDir, runDir, eventsPath, answerPath, answersDir, listTickets, readEvents, readAll, writeAnswer,
};
