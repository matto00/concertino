'use strict';

// `concertino queue` (CON-333): the project's one queue of planned tickets.
// It decides order only: it starts no lane, clears no gate and runs nothing
// found in the queue file. Flags take space-separated values and `--after`
// repeats, so argv is parsed here by hand (like `answer`).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { resolveOut, dim } = require('./shared');
const { printUsage } = require('./help');
const { resolveRoot, readConfig, projectName, readTicketDoc } = require('./fleet');
const { checkOne, providerKind, FORMAT_AT } = require('./ticket');
const file = require('../queue/file');
const { filedId } = require('./filed-id');
const state = require('../queue/state');

const { normId, ID_RE, QueueError } = file;
const CHECK_TIMEOUT_MS = 30000;
const EXIT_NOTHING = 3;

// How each flag takes its value: one, repeated, none, or optional.
const COMMON = { '--out': 'value', '--config': 'value' };
const ENTRY_FLAGS = {
  '--why': 'value', '--title': 'value', '--after': 'many', '--gate': 'value', '--hold': 'value',
  '--hold-for': 'value', '--batch': 'value', '--by': 'value',
};
const FLAGS = {
  show: { '--json': 'none' },
  add: Object.assign({ '--at': 'value', '--before': 'value' }, ENTRY_FLAGS),
  set: Object.assign({ '--gate-met': 'none', '--no-gate': 'none', '--no-hold': 'none', '--no-after': 'optional', '--no-batch': 'none' }, ENTRY_FLAGS),
  move: { '--at': 'value', '--before': 'value', '--by': 'value' },
  drop: { '--why': 'value', '--by': 'value' },
  next: { '--session': 'value', '--json': 'none' },
  plan: { '--lanes': 'value', '--note': 'value', '--by': 'value' },
};
const TAKES_TICKET = ['add', 'set', 'move', 'drop'];

function parseArgv(argv) {
  const rest = argv.slice();
  const sub = FLAGS[rest[0]] && rest[0] !== 'show' ? rest.shift() : 'show';
  const allowed = Object.assign({}, COMMON, FLAGS[sub]);
  const known = new Set(Object.values(FLAGS).concat(COMMON).flatMap(Object.keys));
  const opts = {};
  const words = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith('--')) { words.push(token); continue; }
    const eq = token.indexOf('=');
    const flag = eq < 0 ? token : token.slice(0, eq);
    const kind = allowed[flag];
    if (!kind) throw new QueueError('unknown option "' + flag + '" for queue ' + sub);
    let value = eq < 0 ? undefined : token.slice(eq + 1);
    if (kind === 'none') {
      if (value !== undefined) throw new QueueError(flag + ' takes no value');
      value = true;
    } else if (value === undefined) {
      const next = rest[i + 1];
      if (next !== undefined && !known.has(next.split('=')[0])) { value = next; i++; }
      else if (kind === 'optional') value = true;
      else throw new QueueError(flag + ' needs a value');
    }
    if (kind === 'many') (opts[flag] = opts[flag] || []).push(value);
    else if (flag in opts) throw new QueueError(flag + ' is given twice');
    else opts[flag] = value;
  }
  const wanted = TAKES_TICKET.includes(sub) ? 1 : 0;
  if (words.length !== wanted) {
    throw new QueueError(wanted && !words.length ? 'queue ' + sub + ' needs a ticket id' : 'unexpected argument "' + words[wanted] + '"');
  }
  outOfThisCall = opts['--out'];
  return { sub, opts, ticket: words.length ? ticketId(words[0]) : null };
}

// CON-308: whose project an id is spelled for; set by parseArgv.
let outOfThisCall;

function ticketId(value) {
  const id = filedId(outOfThisCall, String(value).trim());
  if (!ID_RE.test(id)) throw new QueueError('"' + value + '" is not a ticket id');
  return normId(id);
}

function text(value, what) {
  const t = String(value == null ? '' : value).trim();
  if (!t) throw new QueueError(what + ' must not be empty');
  return t;
}

function wholeNumber(value, flag, min) {
  if (!/^[0-9]+$/.test(value) || Number(value) < min) throw new QueueError(flag + ' needs a whole number of at least ' + min);
  return Number(value);
}

// `ID:why`
function parseAfter(value) {
  const colon = value.indexOf(':');
  if (colon < 0) throw new QueueError('--after needs a reason: --after <ID>:"why"');
  return { ticket: ticketId(value.slice(0, colon)), why: text(value.slice(colon + 1), 'the reason of --after') };
}

const byOf = (opts) => {
  const by = opts['--by'] || 'driver';
  if (by !== 'owner' && by !== 'driver') throw new QueueError('--by is "owner" or "driver"');
  return by;
};
const sessionOf = (opts) => opts['--session'] || process.env.CLAUDE_CODE_SESSION_ID || 'pid-' + process.ppid;

const find = (queue, id) => queue.entries.find((e) => normId(e.ticket) === id);

function mustFind(queue, id) {
  const entry = find(queue, id);
  if (!entry) throw new QueueError(id + ' is not in the queue');
  return entry;
}

// The fields `add` and `set` share.
function applyFields(entry, opts) {
  if (opts['--why'] !== undefined) entry.why = text(opts['--why'], '--why');
  if (opts['--title'] !== undefined) entry.title = text(opts['--title'], '--title');
  if (opts['--no-after'] !== undefined) {
    const only = opts['--no-after'] === true ? null : ticketId(opts['--no-after']);
    entry.after = only ? (entry.after || []).filter((a) => normId(a.ticket) !== only) : [];
  }
  for (const value of opts['--after'] || []) {
    const wait = parseAfter(value);
    entry.after = (entry.after || []).filter((a) => normId(a.ticket) !== wait.ticket).concat(wait);
  }
  if (opts['--no-gate']) entry.gate = null;
  if (opts['--gate'] !== undefined) entry.gate = { text: text(opts['--gate'], '--gate'), met: false };
  if (opts['--gate-met']) {
    if (!entry.gate) throw new QueueError(entry.ticket + ' has no gate to mark as met');
    entry.gate = Object.assign({}, entry.gate, { met: true });
  }
  if (opts['--no-hold']) { entry.hold = null; delete entry.refused; }
  if (opts['--hold'] !== undefined) entry.hold = { for: null, why: text(opts['--hold'], 'the reason of --hold') };
  if (opts['--hold-for'] !== undefined) {
    if (!entry.hold) throw new QueueError('--hold-for needs a hold: add --hold "why"');
    entry.hold = Object.assign({}, entry.hold, { for: text(opts['--hold-for'], '--hold-for') });
  }
  if (opts['--no-batch']) entry.batch = null;
  if (opts['--batch'] !== undefined) {
    const batch = opts['--batch'].split(',').map((s) => s.trim()).filter(Boolean);
    if (!batch.length) throw new QueueError('--batch names no ticket');
    entry.batch = batch.map(ticketId);
  }
  if (opts['--by'] !== undefined) entry.by = byOf(opts);
}

// A ticket must not wait, directly or through other entries, for itself.
function assertNoLoop(queue, entry) {
  const start = normId(entry.ticket);
  const seen = new Set();
  const todo = (entry.after || []).map((a) => normId(a.ticket));
  while (todo.length) {
    const id = todo.pop();
    if (id === start) throw new QueueError('that would make ' + start + ' wait for itself');
    if (seen.has(id)) continue;
    seen.add(id);
    const next = find(queue, id);
    if (next) todo.push(...(next.after || []).map((a) => normId(a.ticket)));
  }
}

// Puts `entry` (not in the file) where --at N / --before ID say, both counted
// over the planned entries as `queue` numbers them; without either, at the end.
function place(queue, ctx, entry, opts) {
  const at = opts['--at'];
  const before = opts['--before'];
  if (at !== undefined && before !== undefined) throw new QueueError('give --at or --before, not both');
  let index = queue.entries.length;
  if (at !== undefined) {
    const n = wholeNumber(at, '--at', 1);
    const planned = state.view(queue, ctx).entries.filter((e) => e.position != null);
    if (n <= planned.length) index = queue.entries.indexOf(find(queue, normId(planned[n - 1].ticket)));
  } else if (before !== undefined) {
    index = queue.entries.indexOf(mustFind(queue, ticketId(before)));
  }
  queue.entries.splice(index, 0, entry);
}

// Run on every write: drop dead claims and entries that landed over a day ago.
function tidy(queue, ctx) {
  const records = [];
  queue.entries = queue.entries.filter((entry) => {
    if (entry.claim && !state.activeClaim(entry, ctx)) entry.claim = null;
    const landed = ctx.landed(entry.ticket);
    if (!landed || ctx.now - landed.at < state.LANDED_SHOWN_MS) return true;
    records.push({ action: 'remove-landed', ticket: entry.ticket, why: landed.by });
    return false;
  });
  return records;
}

// One locked change. `fn(queue, ctx)` returns its log records.
function change(env, by, session, fn) {
  return file.mutate(env.root, { by, session }, (queue) => {
    const ctx = state.buildContext(env.root, queue, { baseBranch: env.baseBranch, forceGit: true });
    const records = fn(queue, ctx);
    return records.length ? records.concat(tidy(queue, ctx)) : records;
  });
}

const COMMANDS = {
  add(env, { ticket, opts }) {
    const by = byOf(opts);
    const why = text(opts['--why'], '--why');
    change(env, by, sessionOf(opts), (queue, ctx) => {
      if (find(queue, ticket)) throw new QueueError(ticket + ' is already queued; change it with queue set');
      if (ctx.mergeError) throw new QueueError(ctx.mergeError);
      const landed = ctx.landed(ticket);
      if (landed) throw new QueueError(ticket + ' is already merged: ' + landed.by);
      const run = ctx.runs.get(ticket);
      if (run && run.live) throw new QueueError(ticket + ' has a run that is not finished; ' + state.DEAD_HINT);
      const entry = { ticket, title: null, why, after: [], gate: null, hold: null, batch: null, claim: null, by, added_at: ctx.now };
      const title = readTicketDoc(env.root, ticket).title;
      if (title) entry.title = title;
      applyFields(entry, opts);
      place(queue, ctx, entry, opts);
      assertNoLoop(queue, entry);
      return [{ action: 'add', ticket, why }];
    });
    console.log('queued ' + ticket);
  },

  set(env, { ticket, opts }) {
    const by = byOf(opts);
    const changed = Object.keys(opts).filter((f) => !(f in COMMON));
    if (!changed.length) throw new QueueError('queue set needs something to change');
    change(env, by, sessionOf(opts), (queue) => {
      const entry = mustFind(queue, ticket);
      applyFields(entry, opts);
      assertNoLoop(queue, entry);
      return [{ action: 'set', ticket, why: changed.join(' ') }];
    });
    console.log('changed ' + ticket);
  },

  move(env, { ticket, opts }) {
    if (opts['--at'] === undefined && opts['--before'] === undefined) throw new QueueError('queue move needs --at N or --before <ID>');
    change(env, byOf(opts), sessionOf(opts), (queue, ctx) => {
      const entry = mustFind(queue, ticket);
      if (opts['--before'] !== undefined && ticketId(opts['--before']) === ticket) throw new QueueError('cannot move ' + ticket + ' before itself');
      queue.entries.splice(queue.entries.indexOf(entry), 1);
      place(queue, ctx, entry, opts);
      return [{ action: 'move', ticket, why: opts['--at'] !== undefined ? 'to ' + opts['--at'] : 'before ' + ticketId(opts['--before']) }];
    });
    console.log('moved ' + ticket);
  },

  drop(env, { ticket, opts }) {
    const why = text(opts['--why'], '--why');
    change(env, byOf(opts), sessionOf(opts), (queue) => {
      queue.entries.splice(queue.entries.indexOf(mustFind(queue, ticket)), 1);
      return [{ action: 'drop', ticket, why }];
    });
    console.log('dropped ' + ticket);
  },

  plan(env, { opts }) {
    const lanes = opts['--lanes'] === undefined ? null : wholeNumber(opts['--lanes'], '--lanes', 0);
    const note = opts['--note'];
    if (lanes === null && note === undefined) throw new QueueError('queue plan needs --lanes N or --note "..."');
    change(env, byOf(opts), sessionOf(opts), (queue) => {
      if (lanes !== null) queue.lanes = lanes;
      if (note !== undefined) queue.note = note.trim();
      return [{ action: 'plan', why: (lanes !== null ? 'lanes ' + lanes + ' ' : '') + (note !== undefined ? 'note ' + note : '') }];
    });
    console.log('plan changed');
  },

  next: cmdNext,
  show: cmdShow,
};

// ---------- next -----------------------------------------------------------------

// The project's parked follow-up check (CON-295), when it has a policy. Only
// exit 0 passes; anything else, a timeout included, is a refusal.
function dispatchCheck(root, ticket) {
  const dir = path.join(root, 'scripts', 'concertino');
  if (!fs.existsSync(path.join(dir, 'follow-up-policy.json'))) return null;
  const script = path.join(dir, 'follow-up-policy.cjs');
  if (!fs.existsSync(script)) return 'the project has a follow-up policy but ' + script + ' is missing';
  const r = spawnSync(process.execPath, [script, 'dispatch', ticket], { cwd: root, encoding: 'utf8', timeout: CHECK_TIMEOUT_MS });
  if (r.status === 0) return null;
  if (r.error && r.error.code === 'ETIMEDOUT') return 'the dispatch check timed out after ' + CHECK_TIMEOUT_MS / 1000 + ' s';
  const said = (String(r.stderr || '').trim() || String(r.stdout || '').trim()).split('\n')[0];
  return (said || 'the dispatch check failed').slice(0, 300);
}

const hasPolicy = (root) => fs.existsSync(path.join(root, 'scripts', 'concertino', 'follow-up-policy.json'));

// CON-336: `next` hands out only a ticket that passes `ticket check`. Local
// tickets are not supported by the check, so they are claimed without it.
const checksReadiness = (config) => !['local', 'manual'].includes(providerKind(config));

const REFUSED_MAX = 300;

// The reason recorded on an entry. Missing parts come first and are never cut.
function notReady(id, { answer, missing }) {
  let why = 'not ready: ' + answer.reasons.slice(0, missing).join('; ');
  let shown = missing;
  for (const reason of answer.reasons.slice(missing)) {
    const longer = why + (shown ? '; ' : '') + reason;
    if (shown && longer.length > REFUSED_MAX) break;
    why = longer;
    shown++;
  }
  const left = answer.reasons.length - shown;
  return left ? why + '; and ' + left + ' more (concertino ticket check ' + id + ')' : why;
}

// Both checks of one ticket, outside the lock. `refusal` is recorded on the entry,
// `unread` is not. The readiness read comes first: the follow-up policy check
// refuses what it cannot read, which would record an unreachable tracker as a
// refusal. For a ticket that was read, its refusal (parked) comes first.
async function ask(env, ticket) {
  const found = checksReadiness(env.config) ? await checkOne({ config: env.config, root: env.root, id: ticket }) : null;
  if (found && found.answer.result === 'unread') return { ticket, refusal: null, unread: found.answer.error, own: found.own };
  const refusal = hasPolicy(env.root) ? dispatchCheck(env.root, ticket) : null;
  if (refusal || !found || found.answer.result === 'ready') return { ticket, refusal };
  return { ticket, refusal: notReady(ticket, found), unready: true };
}

// One locked look. Claims the first ticket that is ready (a recorded refusal
// is looked at again) unless it still has to be checked, outside the lock.
function claimStep(env, session, checked, seen) {
  const result = {};
  change(env, 'driver', session, (queue, ctx) => {
    if (ctx.mergeError) throw new QueueError(ctx.mergeError);
    // Recorded first, so a refusal is kept even when the lanes filled meanwhile.
    if (checked && checked.refusal) {
      const entry = find(queue, checked.ticket);
      seen.add(checked.ticket);
      if (!entry) return [];
      entry.refused = { why: checked.refusal, at: ctx.now };
      return [{ action: 'refused', ticket: entry.ticket, why: checked.refusal }];
    }
    // A pass clears an old refusal, whether or not the ticket is claimed now.
    const records = [];
    // A ticket that could not be checked is left as it is and not looked at again.
    if (checked && checked.unread) seen.add(checked.ticket);
    const passed = checked && !checked.unread && find(queue, checked.ticket);
    if (passed && passed.refused) {
      delete passed.refused;
      records.push({ action: 'refusal-cleared', ticket: passed.ticket, why: 'the check passed' });
    }
    if (state.view(queue, ctx).busy >= queue.lanes) return records;
    const open = (e) => !seen.has(normId(e.ticket))
      && state.evaluate(Object.assign({}, e, { refused: null }), ctx).state === 'ready';
    const entry = passed && open(passed) ? passed : queue.entries.find(open);
    if (!entry) return records;
    const toAsk = hasPolicy(env.root) || checksReadiness(env.config);
    if (toAsk && !(checked && normId(entry.ticket) === checked.ticket)) {
      result.check = normId(entry.ticket);
      return records;
    }
    delete entry.refused;
    entry.claim = { session, at: ctx.now };
    result.claimed = entry;
    return records.concat({ action: 'claim', ticket: entry.ticket, why: entry.why });
  });
  return result;
}

async function cmdNext(env, { opts }) {
  const session = sessionOf(opts);
  // Refused or unread this time round: not asked about twice.
  const seen = new Set();
  const unread = [];
  let failed = 0;
  let unready = 0;
  let checked = null;
  let result;
  for (;;) {
    result = claimStep(env, session, checked, seen);
    if (result.claimed) break;
    if (checked && checked.refusal) { checked = null; continue; }
    if (!result.check) break;
    checked = await ask(env, result.check);
    if (checked.refusal) failed++;
    if (checked.unready) unready++;
    if (checked.unread) {
      unread.push({ ticket: checked.ticket, error: checked.unread });
      // A cause that would hit the next ticket too ends the call.
      if (!checked.own) break;
    }
  }
  const { claimed } = result;
  const notChecked = unread.map((u) => u.ticket + ': ' + clean(u.error)).join('; ');
  if (claimed) {
    if (unread.length) console.error('not checked: ' + notChecked);
    if (!checksReadiness(env.config)) console.error('note: readiness was not checked (ticket check does not support local tickets)');
    if (opts['--json']) console.log(JSON.stringify({ ticket: claimed.ticket, entry: claimed }));
    else console.log(claimed.ticket + (claimed.title ? '  ' + clean(claimed.title) : '') + '  (' + clean(claimed.why) + ')');
    return;
  }
  const now = state.loadView(env.root, { config: env.config });
  const listed = now.entries.filter((e) => e.state !== 'landed');
  let reason;
  if (unread.length) reason = 'could not check ' + notChecked;
  else if (now.busy >= now.lanes) reason = now.busy + ' of ' + now.lanes + ' lanes busy';
  else if (!listed.some((e) => e.queued)) reason = 'the queue has nothing left to start';
  else reason = 'no queued ticket is ready';
  if (failed) {
    reason += '; ' + failed + (failed === 1 ? ' entry did' : ' entries did') + ' not pass a check';
    if (unready) reason += ': bring each ticket that is not ready up to date (format: ' + FORMAT_AT + '), then run queue next again';
  }
  const reasons = listed.map((e) => ({ ticket: e.ticket, state: e.state, state_why: e.state_why }));
  const answer = Object.assign({ ticket: null, reason, entries: reasons }, unread.length ? { unread } : {});
  if (opts['--json']) console.log(JSON.stringify(answer));
  else console.log([reason].concat(reasons.map((e) => '  ' + e.ticket + '  ' + label(e.state) + ': ' + clean(e.state_why))).join('\n'));
  // "Could not be checked" never looks like "nothing is ready".
  process.exitCode = unread.length ? 1 : EXIT_NOTHING;
}

// ---------- show ------------------------------------------------------------------

// Titles, reasons and questions come from files; keep control bytes off the terminal.
const clean = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');
const label = (s) => (s === 'needs-you' ? 'needs you' : s);

function renderText(env, now) {
  const head = [env.project, now.busy + ' of ' + now.lanes + ' lanes busy'].concat(now.note ? [clean(now.note)] : []);
  const lines = [head.join(' · ')];
  if (now.merge_check_error) lines.push('warning: ' + clean(now.merge_check_error));
  lines.push('');
  if (!now.entries.length) lines.push(dim('the queue is empty'));
  for (const e of now.entries) {
    const title = clean(e.title || readTicketDoc(env.root, e.ticket).title || '');
    lines.push([
      String(e.position || '').padEnd(3),
      label(e.state).padEnd(10),
      e.ticket.padEnd(10),
      (title.length > 40 ? title.slice(0, 39) + '…' : title).padEnd(40),
      clean(e.state_why),
    ].join(' ').trimEnd());
  }
  return lines.join('\n');
}

function cmdShow(env, { opts }) {
  const now = state.loadView(env.root, { config: env.config });
  console.log(opts['--json'] ? JSON.stringify(now) : renderText(env, now));
}

async function cmdQueue(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('queue'); return; }
  const parsed = parseArgv(argv);
  const args = { out: parsed.opts['--out'], config: parsed.opts['--config'] };
  const dir = resolveOut(args);
  let isDir = false;
  try { isDir = fs.statSync(dir).isDirectory(); } catch (e) { /* reported below */ }
  if (!isDir) throw new QueueError(dir + ' is not a directory');
  const root = resolveRoot(dir);
  const config = readConfig(args, dir, root);
  const env = { root, config, baseBranch: state.baseBranchOf(config), project: projectName(config, root) };
  await COMMANDS[parsed.sub](env, parsed);
}

module.exports = { cmdQueue, parseArgv, dispatchCheck };
