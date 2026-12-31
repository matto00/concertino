'use strict';

// What each queued ticket is doing, worked out on every read from the run logs
// and the base branch (CON-333). Reads only: nothing here writes a file.

const { spawnSync } = require('child_process');
const store = require('../ui/store');
const { reduce } = require('../ui/reducer');
const { computeRunEnd } = require('../ui/run-terminal');
const { escalationOf, readTicketDoc } = require('../cli/fleet');
const { normId, readQueue } = require('./file');

const CLAIM_MS = 15 * 60 * 1000;
const SILENT_MS = 12 * 60 * 60 * 1000;
const LANDED_SHOWN_MS = 24 * 60 * 60 * 1000;
const QUESTION_MAX = 200;

const DEAD_HINT = 'if the run is dead, mark it ended with status abandoned-stale (fleet-driver skill, section 8)';

// ---------- merged: which tickets a base-branch subject names ---------------

const TOKEN = '[A-Za-z][A-Za-z0-9_]*-[0-9]+(?![A-Za-z0-9_-])';
const SEPARATOR = '(?:\\s*(?:[,/+&]|\\band\\b)\\s*|\\s+)';
const LIST = TOKEN + '(?:' + SEPARATOR + TOKEN + ')*';

const tokensOf = (list) => list.match(new RegExp(TOKEN, 'g')).map(normId);
const wholeList = (text) => (new RegExp('^\\s*' + LIST + '\\s*$').test(text) ? tokensOf(text) : []);

// Naming is positional, never a mention anywhere: a leading id list (after an
// optional `word(scope):` prefix), an id-list scope, a trailing parenthesised
// id list, or the last segment of a merged ref.
function namedTickets(subject) {
  if (/^revert\b/i.test(subject)) return [];
  const merge = /^Merge pull request #[0-9]+ from (\S+)/.exec(subject) || /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(subject);
  if (merge) return wholeList(merge[1].split('/').pop());
  const names = [];
  let rest = subject;
  const prefix = /^[A-Za-z]+(?:\(([^)]*)\))?!?:\s*/.exec(rest);
  if (prefix) {
    if (prefix[1]) names.push(...wholeList(prefix[1]));
    rest = rest.slice(prefix[0].length);
  }
  const leading = new RegExp('^' + LIST).exec(rest);
  if (leading) names.push(...tokensOf(leading[0]));
  const trailing = /\(([^()]*)\)\s*$/.exec(rest.replace(/(?:\s*\(#[0-9]+\))+\s*$/, ''));
  if (trailing) names.push(...wholeList(trailing[1]));
  return [...new Set(names)];
}

// { named: Map<ID, newest commit time in ms> } or { error }.
function readMerged(root, baseBranch) {
  const env = Object.assign({}, process.env);
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  const git = (args) => spawnSync('git', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const refs = ['refs/remotes/origin/' + baseBranch, 'refs/heads/' + baseBranch]
    .filter((ref) => git(['rev-parse', '--verify', '-q', ref + '^{commit}']).status === 0);
  const fail = (why) => ({ named: new Map(), error: 'cannot tell which tickets are merged: ' + why });
  if (!refs.length) return fail('no ' + baseBranch + ' branch found in ' + root + ', locally or on origin');
  const log = git(['log', '--format=%ct%x09%s', ...refs, '--']);
  if (log.status !== 0) return fail('git log failed');
  const named = new Map();
  for (const line of log.stdout.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const at = Number(line.slice(0, tab)) * 1000;
    for (const id of namedTickets(line.slice(tab + 1))) {
      if (!(named.get(id) >= at)) named.set(id, at);
    }
  }
  return { named, error: null };
}

// ---------- runs --------------------------------------------------------------

// Every run directory of a ticket, whatever its letter case, as one run.
function mergeRunDirs(eventsByTicket) {
  const byId = new Map();
  for (const [dir, parsed] of eventsByTicket) {
    const id = normId(dir);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(...parsed.events);
  }
  for (const events of byId.values()) events.sort((a, b) => a.t - b.t);
  return byId;
}

function runInfo(id, events, now) {
  const end = computeRunEnd(events);
  let lastStartT = null;
  for (const ev of events) if (ev.kind === 'run.start') lastStartT = ev.t;
  // A hand "mark done" dismisses the run; it never means merged.
  const dismissed = events.some((ev) => ev.kind === 'run.override' && ev.status === 'done' && ev.t >= (lastStartT || 0));
  const info = {
    id,
    lastStartT,
    dismissed,
    complete: end.complete,
    endStatus: end.endStatus,
    endedAt: end.endedAt,
    lastT: events.length ? events[events.length - 1].t : null,
    live: false,
  };
  if (end.complete || dismissed) return info;
  if (lastStartT == null && !events.some((ev) => ev.kind === 'escalation.raised')) return info;
  const [run] = reduce(new Map([[id, { events: events.filter((ev) => ev.kind !== 'run.override'), malformed: 0 }]]), [], now);
  if (lastStartT == null && !run.escalation) return info;
  return Object.assign(info, {
    live: true,
    status: run.status === 'needs-you' ? 'needs-you' : 'running',
    escalation: escalationOf(run.escalation),
    verdict: run.lastVerdict,
    phase: run.phase,
  });
}

// `forceGit` is for writers, which must know what is merged even when the
// queue is empty; a reader skips git when it has nothing to ask about.
function buildContext(root, queue, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const runs = new Map();
  for (const [id, events] of mergeRunDirs(opts.eventsByTicket || store.readAll(root))) {
    runs.set(id, runInfo(id, events, now));
  }
  const needGit = opts.forceGit || queue.entries.length > 0 || [...runs.values()].some((r) => r.live);
  const merged = needGit ? readMerged(root, opts.baseBranch || 'main') : { named: new Map(), error: null };

  // { at, by } when the ticket is merged, else null.
  function landed(ticket) {
    const id = normId(ticket);
    const run = runs.get(id);
    const delivered = run && run.complete && run.endStatus === 'delivered' ? run.endedAt : null;
    const commit = merged.named.has(id) ? merged.named.get(id) : null;
    if (delivered == null && commit == null) return null;
    // A run started after the newest naming commit is a re-run.
    if (run && run.live && run.lastStartT != null && commit != null && run.lastStartT > commit) return null;
    return {
      at: Math.max(delivered || 0, commit || 0),
      by: delivered != null ? 'its run was delivered' : 'a commit on ' + (opts.baseBranch || 'main') + ' names it',
    };
  }

  return { root, now, runs, landed, mergeError: merged.error };
}

// ---------- states -------------------------------------------------------------

// The entry's claim while it still counts: not spent by a run.start, not lapsed.
function activeClaim(entry, ctx) {
  const claim = entry.claim;
  if (!claim || ctx.now - claim.at >= CLAIM_MS) return null;
  const run = ctx.runs.get(normId(entry.ticket));
  return run && run.lastStartT != null && run.lastStartT >= claim.at ? null : claim;
}

function ago(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 60) return m + 'm';
  return m < 48 * 60 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd';
}

// A silence is over 12 hours, so hours or days: "14 h", "3 d".
const silence = (ms) => (ms < 48 * 60 * 60 * 1000 ? Math.floor(ms / 3600000) + ' h' : Math.floor(ms / 86400000) + ' d');

// Local "14:05", with the date when it was not today.
function clock(at, now) {
  const d = new Date(at);
  const two = (n) => String(n).padStart(2, '0');
  const time = two(d.getHours()) + ':' + two(d.getMinutes());
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + time;
}

function liveState(run, ctx) {
  const silent = ctx.now - run.lastT > SILENT_MS;
  let why;
  if (run.status === 'needs-you') {
    why = run.escalation
      ? String(run.escalation.question || 'an open question').slice(0, QUESTION_MAX)
      : 'its last verdict is BLOCKER (' + ((run.verdict && run.verdict.role) || 'unknown role') + ')';
  } else {
    why = (run.phase ? run.phase + ', ' : '') + 'last event ' + ago(ctx.now - run.lastT) + ' ago';
  }
  if (silent) why += '; no activity for ' + silence(ctx.now - run.lastT) + ', not counted as a busy lane; ' + DEAD_HINT;
  return { state: run.status, state_why: why, counts: !silent };
}

function waitsOf(entry, ctx) {
  const waits = (entry.after || []).filter((a) => !ctx.landed(a.ticket)).map((a) => 'after ' + a.ticket + ': ' + a.why);
  if (entry.gate && !entry.gate.met) waits.push('gate not met: ' + entry.gate.text);
  return waits;
}

function evaluate(entry, ctx) {
  const landed = ctx.landed(entry.ticket);
  if (landed) return { state: 'landed', state_why: landed.by, landedAt: landed.at, counts: false };
  const run = ctx.runs.get(normId(entry.ticket));
  if (run && run.live) return liveState(run, ctx);
  const claim = activeClaim(entry, ctx);
  if (claim) {
    return { state: 'running', state_why: 'claimed by ' + claim.session + ' ' + ago(ctx.now - claim.at) + ' ago, no run yet', counts: true };
  }
  if (entry.hold) {
    return { state: 'held', state_why: (entry.hold.for ? 'for ' + entry.hold.for : 'on hold') + ': ' + entry.hold.why, counts: false };
  }
  if (entry.refused) {
    // What `next` saw at that time, not a status: `next` asks again.
    return { state: 'held', state_why: 'refused at ' + clock(entry.refused.at, ctx.now) + ': ' + entry.refused.why, counts: false };
  }
  const waits = waitsOf(entry, ctx);
  if (waits.length) return { state: 'waiting', state_why: waits.join('; '), counts: false };
  let why = entry.why;
  if (run && run.dismissed) why += '; last run dismissed by hand';
  else if (run && run.complete) why += '; last run ended ' + run.endStatus;
  return { state: 'ready', state_why: why, counts: false };
}

const isLive = (state) => state === 'running' || state === 'needs-you';

// The queue as readers see it: live tickets, then the planned entries numbered
// in file order, then entries that landed in the last day.
function view(queue, ctx) {
  const live = [];
  const planned = [];
  const landed = [];
  let busy = 0;
  const queued = new Set();
  for (const entry of queue.entries) {
    queued.add(normId(entry.ticket));
    const { counts, landedAt, ...state } = evaluate(entry, ctx);
    const row = Object.assign({}, entry, { queued: true, position: null }, state);
    if (row.claim && !activeClaim(entry, ctx)) row.claim = null;
    // Filled in for readers only: the queue file keeps what was written.
    if (!row.title) {
      const title = readTicketDoc(ctx.root, entry.ticket).title;
      if (title) row.title = title;
    }
    if (state.state === 'landed') {
      if (ctx.now - landedAt < LANDED_SHOWN_MS) landed.push(row);
    } else if (isLive(state.state)) {
      live.push(row);
      if (counts) busy++;
    } else {
      row.position = planned.length + 1;
      planned.push(row);
    }
  }
  for (const id of [...ctx.runs.keys()].sort()) {
    const run = ctx.runs.get(id);
    if (queued.has(id) || !run.live || ctx.landed(id)) continue;
    const { counts, ...state } = liveState(run, ctx);
    const row = Object.assign({ ticket: id, queued: false, position: null }, state);
    const title = readTicketDoc(ctx.root, id).title;
    if (title) row.title = title;
    live.push(row);
    if (counts) busy++;
  }
  const out = {
    version: queue.version,
    rev: queue.rev,
    updated_at: queue.updated_at,
    lanes: queue.lanes,
    busy,
    note: queue.note || '',
    entries: [...live, ...planned, ...landed],
  };
  if (ctx.mergeError) out.merge_check_error = ctx.mergeError;
  return out;
}

const baseBranchOf = (config) => (config && config.project && config.project.baseBranch) || 'main';

// The one object behind `queue --json` and the `queue` field of `fleet --json`.
function loadView(root, opts = {}) {
  const queue = readQueue(root);
  return view(queue, buildContext(root, queue, Object.assign({ baseBranch: baseBranchOf(opts.config) }, opts)));
}

module.exports = {
  CLAIM_MS, SILENT_MS, LANDED_SHOWN_MS, DEAD_HINT,
  namedTickets, readMerged, buildContext, activeClaim, evaluate, view, loadView, baseBranchOf,
};
