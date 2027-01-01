'use strict';

// `.concertino/queue.json` (CON-333): read and validate, lock, atomic write,
// change log. The file holds intent only; states are worked out in state.js.

const fs = require('fs');
const path = require('path');
const { canonicalIn } = require('../../core/scripts/lib/ticket-id.cjs');

const VERSION = 1;
const DEFAULT_LANES = 2;
// The ticket id shape core/scripts/emit-event.sh accepts.
const ID_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;
const LOCK_STALE_MS = 10 * 60 * 1000;
const LOCK_WAIT_MS = 10 * 1000;

class QueueError extends Error {}

const queuePath = (root) => path.join(root, '.concertino', 'queue.json');
const logPath = (root) => path.join(root, '.concertino', 'queue-log.jsonl');
const lockDir = (root) => path.join(root, '.concertino', 'queue.lock.d');
// Ids are compared case-insensitively; the queue stores them in upper case, as
// emit-event.sh does for run directories.
const normId = (id) => String(id).toUpperCase();

function emptyQueue() {
  return { version: VERSION, rev: 0, updated_at: null, lanes: DEFAULT_LANES, note: '', entries: [] };
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isId = (v) => typeof v === 'string' && ID_RE.test(v);

function entryProblem(e) {
  if (!isObject(e) || !isId(e.ticket)) return 'an entry has no valid ticket id';
  const bad = (what) => 'entry ' + e.ticket + ': ' + what;
  if (!isText(e.why)) return bad('"why" is missing');
  if (e.after != null && !(Array.isArray(e.after) && e.after.every((a) => isObject(a) && isId(a.ticket) && isText(a.why)))) {
    return bad('"after" must list tickets, each with a reason');
  }
  if (e.gate != null && !(isObject(e.gate) && isText(e.gate.text) && typeof e.gate.met === 'boolean')) return bad('"gate" is malformed');
  if (e.hold != null && !(isObject(e.hold) && isText(e.hold.why))) return bad('"hold" has no reason');
  if (e.claim != null && !(isObject(e.claim) && typeof e.claim.at === 'number')) return bad('"claim" is malformed');
  if (e.refused != null && !(isObject(e.refused) && isText(e.refused.why))) return bad('"refused" is malformed');
  if (e.batch != null && !(Array.isArray(e.batch) && e.batch.every((b) => typeof b === 'string'))) return bad('"batch" is malformed');
  return null;
}

function shapeProblem(q) {
  if (!isObject(q)) return 'not a JSON object';
  if (q.version !== VERSION) return 'version ' + JSON.stringify(q.version) + ' is not ' + VERSION + ' (a newer concertino may have written it)';
  if (!Array.isArray(q.entries)) return '"entries" is not a list';
  if (!Number.isInteger(q.lanes) || q.lanes < 0) return '"lanes" is not a whole number';
  if (!Number.isInteger(q.rev)) return '"rev" is not a whole number';
  const seen = new Set();
  for (const e of q.entries) {
    const problem = entryProblem(e);
    if (problem) return problem;
    if (seen.has(normId(e.ticket))) return 'ticket ' + e.ticket + ' is listed twice';
    seen.add(normId(e.ticket));
  }
  return null;
}

// CON-308: a `#12` stored in the file is the ticket GH-12 on a GitHub project.
// What is not of the expected shape is left for shapeProblem to report.
function spellAsFiled(root, q) {
  if (!isObject(q) || !Array.isArray(q.entries)) return;
  const scripts = path.join(root, 'scripts', 'concertino');
  const filed = (id) => (typeof id === 'string' ? canonicalIn(scripts, id) : id);
  for (const e of q.entries.filter(isObject)) {
    e.ticket = filed(e.ticket);
    if (Array.isArray(e.after)) for (const a of e.after.filter(isObject)) a.ticket = filed(a.ticket);
    if (Array.isArray(e.batch)) e.batch = e.batch.map(filed);
  }
}

// A missing file is an empty queue. Anything else that cannot be read as a
// queue is an error, never an empty queue.
function readQueue(root) {
  const file = queuePath(root);
  const fail = (why) => { throw new QueueError('cannot read the queue file ' + file + ': ' + why); };
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    let present = true;
    try { fs.lstatSync(file); } catch (stat) { present = stat.code !== 'ENOENT'; }
    if (e.code === 'ENOENT' && !present) return emptyQueue();
    fail(e.message);
  }
  let q;
  try { q = JSON.parse(raw); } catch (e) { fail('not valid JSON (' + e.message + ')'); }
  spellAsFiled(root, q);
  const problem = shapeProblem(q);
  if (problem) fail(problem);
  return q;
}

// ---------- lock -----------------------------------------------------------
// Numbered files in queue.lock.d/; the holder owns the highest number. A lock
// file appears complete (written aside, then linked), release adds `<n>.done`,
// and the highest number is never removed, so numbers only rise. A killed
// holder leaves a file whose pid is dead: the next writer takes number n+1.

function numbers(dir) {
  return fs.readdirSync(dir).filter((f) => /^[0-9]+$/.test(f)).map(Number);
}

const highest = (dir) => numbers(dir).reduce((a, b) => Math.max(a, b), 0);

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function held(dir, n, now) {
  if (fs.existsSync(path.join(dir, n + '.done'))) return false;
  let lock;
  try { lock = JSON.parse(fs.readFileSync(path.join(dir, String(n)), 'utf8')); } catch (e) { return false; }
  return !!lock && pidAlive(lock.pid) && now - lock.t < LOCK_STALE_MS;
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const unlinkQuiet = (p) => { try { fs.unlinkSync(p); } catch (e) { /* already gone */ } };

function acquire(root, waitMs) {
  const dir = lockDir(root);
  fs.mkdirSync(dir, { recursive: true });
  const deadline = Date.now() + waitMs;
  let pause = 5;
  for (;;) {
    const top = highest(dir);
    if (top && held(dir, top, Date.now())) {
      if (Date.now() > deadline) throw new QueueError('the queue is locked by another writer (' + path.join(dir, String(top)) + '); try again');
      sleep(pause + Math.floor(Math.random() * pause));
      pause = Math.min(pause * 2, 100);
      continue;
    }
    const mine = top + 1;
    const tmp = path.join(dir, process.pid + '.' + Math.random().toString(36).slice(2) + '.tmp');
    fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, t: Date.now() }));
    try {
      fs.linkSync(tmp, path.join(dir, String(mine)));
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      throw e;
    } finally {
      unlinkQuiet(tmp);
    }
    if (highest(dir) > mine) {
      unlinkQuiet(path.join(dir, String(mine)));
      continue;
    }
    for (const f of fs.readdirSync(dir)) {
      const m = /^([0-9]+)(\.done)?$/.exec(f);
      const dead = /^([0-9]+)\..*\.tmp$/.exec(f);
      if ((m && Number(m[1]) < mine) || (dead && !pidAlive(Number(dead[1])))) unlinkQuiet(path.join(dir, f));
    }
    return {
      owned: () => highest(dir) === mine,
      release: () => { try { fs.writeFileSync(path.join(dir, mine + '.done'), ''); } catch (e) { /* the pid check covers it */ } },
    };
  }
}

// ---------- write ------------------------------------------------------------

function writeAtomic(root, queue, lock) {
  const file = queuePath(root);
  const dir = path.dirname(file);
  // Left behind by writers that were killed; only the lock holder writes these.
  for (const f of fs.readdirSync(dir)) {
    if (/^queue\.json\..*\.tmp$/.test(f)) unlinkQuiet(path.join(dir, f));
  }
  const tmp = file + '.' + process.pid + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(queue, null, 2) + '\n');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (!lock.owned()) {
    unlinkQuiet(tmp);
    throw new QueueError('lost the queue lock; nothing was written');
  }
  fs.renameSync(tmp, file);
}

// Lock, re-read, apply `fn(queue)`, write and log. `fn` changes the queue in
// place and returns the log records ({action, ticket, why}); none means nothing
// is written. A throw from `fn` writes nothing.
function mutate(root, meta, fn, opts = {}) {
  const lock = acquire(root, opts.waitMs != null ? opts.waitMs : LOCK_WAIT_MS);
  try {
    const queue = readQueue(root);
    const records = fn(queue);
    if (!records.length) return queue;
    const t = Date.now();
    queue.rev += 1;
    queue.updated_at = t;
    writeAtomic(root, queue, lock);
    fs.appendFileSync(logPath(root), records.map((r) => JSON.stringify({
      t, rev: queue.rev, by: meta.by, session: meta.session, action: r.action, ticket: r.ticket || null, why: r.why || null,
    }) + '\n').join(''));
    return queue;
  } finally {
    lock.release();
  }
}

module.exports = { QueueError, ID_RE, normId, emptyQueue, readQueue, mutate, acquire, queuePath, logPath, lockDir, LOCK_STALE_MS };
