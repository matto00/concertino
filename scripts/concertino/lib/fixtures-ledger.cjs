// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/fixtures-ledger.cjs (the next sync overwrites local edits)
'use strict';
// The per-run fixture ledger (CON-157). `fixtures.sh` is the entry point;
// `lib/ui/retention.js` shares `hasLiveClaim`, so there is one definition of
// which items a run still owns.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { canonicalIn } = require('./ticket-id.cjs');

const LEDGER = 'fixtures.tsv';
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;
const KIND_RE = /^[A-Za-z0-9_.-]+$/;
const BAD_FIELD_RE = /[\t\r\n\0]/;
const OPS = ['created', 'modified', 'removed', 'released'];
const DEFAULT_TIMEOUT_SEC = 60;

const keyOf = (kind, id) => kind + '\t' + id;
const validId = (id) => typeof id === 'string' && id.length > 0 && !BAD_FIELD_RE.test(id);
const ledgerPath = (root, ticket) => path.join(root, '.concertino', 'runs', ticket, LEDGER);

// { records, bad }: `bad` holds the lines that are not a record. A missing
// file is an empty ledger; any other read failure throws.
function readLedger(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { records: [], bad: [] };
    throw e;
  }
  const records = [];
  const bad = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const f = line.split('\t');
    if (f.length !== 6 || !OPS.includes(f[0]) || !KIND_RE.test(f[1]) || !validId(f[2])) {
      bad.push(line);
      continue;
    }
    records.push({ op: f[0], kind: f[1], id: f[2], role: f[3], ts: f[4], note: f[5] });
  }
  return { records, bad };
}

// Map of (kind,id) -> what this ledger says about it. `state` is the latest
// created|removed|released record: the claim is live while it is `created`.
function summarise(records) {
  const items = new Map();
  records.forEach((r, i) => {
    const k = keyOf(r.kind, r.id);
    let it = items.get(k);
    if (!it) {
      it = { kind: r.kind, id: r.id, state: null, everCreated: false, modified: null, at: i, reason: '' };
      items.set(k, it);
    }
    if (r.op === 'modified') {
      it.modified = r;
      return;
    }
    it.state = r.op;
    if (r.op === 'created') { it.everCreated = true; it.at = i; }
    if (r.op === 'released') it.reason = r.note;
  });
  return items;
}

// True when the run directory's ledger still claims an item, or cannot be
// read well enough to say that it does not.
function hasLiveClaim(root, ticket) {
  try {
    const { records, bad } = readLedger(ledgerPath(root, ticket));
    if (bad.length) return true;
    return Array.from(summarise(records).values()).some((it) => it.state === 'created');
  } catch {
    return true;
  }
}

// Ticket ids of other runs holding a live claim on the item. A ledger that
// cannot be read, or a damaged line that names the id, counts as a claim.
function otherClaims(root, ticket, kind, id) {
  const runs = path.join(root, '.concertino', 'runs');
  let dirs;
  try {
    dirs = fs.readdirSync(runs);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    return ['(cannot list ' + runs + ')'];
  }
  const out = [];
  for (const dir of dirs) {
    if (dir === ticket) continue;
    try {
      const { records, bad } = readLedger(path.join(runs, dir, LEDGER));
      const it = summarise(records).get(keyOf(kind, id));
      if ((it && it.state === 'created') || bad.some((line) => line.includes(id))) out.push(dir);
    } catch (e) {
      if (e.code !== 'ENOTDIR') out.push(dir + ' (unreadable ledger)');
    }
  }
  return out;
}

function append(root, ticket, op, kind, id, note) {
  const file = ledgerPath(root, ticket);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const role = String(process.env.CONCERTINO_ROLE || 'unknown').replace(/[\t\r\n\0]/g, ' ');
  fs.appendFileSync(file, [op, kind, id, role, new Date().toISOString(), note].join('\t') + '\n');
}

function gitOut(cwd, args) {
  const env = {};
  for (const k of Object.keys(process.env)) if (!k.startsWith('GIT_')) env[k] = process.env[k];
  try {
    return execFileSync('git', ['-C', cwd].concat(args), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

// Where the project's commands run (see the header of fixtures.sh).
function commandDir(root, ticket) {
  const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const given = process.env.CONCERTINO_WORKTREE_PATH;
  if (given && isDir(given)) return given;
  const trees = [];
  for (const block of gitOut(root, ['worktree', 'list', '--porcelain']).split('\n\n')) {
    const dir = /^worktree (.*)$/m.exec(block);
    const branch = /^branch refs\/heads\/(.*)$/m.exec(block);
    if (!dir || !isDir(dir[1])) continue;
    const names = [path.basename(dir[1])];
    if (branch) names.push(path.basename(branch[1]));
    if (names.some((n) => n.toUpperCase() === ticket)) trees.push(dir[1]);
  }
  const here = gitOut(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  if (here && trees.includes(here)) return here;
  return trees[0] || root;
}

// Runs one project command with closed stdin and a bounded timeout. Ids reach
// it through the environment only. stdout goes to a file, so a process the
// command leaves behind cannot hold this script open.
function runCommand(cmd, ctx, extraEnv) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'concertino-fixtures-'));
  const outFile = path.join(tmp, 'out');
  const fd = fs.openSync(outFile, 'w');
  const env = Object.assign({}, process.env, { CONCERTINO_TICKET_ID: ctx.ticket }, extraEnv);
  return new Promise((resolve) => {
    let timedOut = false;
    const child = spawn('bash', ['-c', cmd], {
      cwd: ctx.cwd, env, detached: true, stdio: ['ignore', fd, 'inherit'],
    });
    const killGroup = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, ctx.timeoutSec * 1000);
    const onSignal = () => { killGroup(); process.exit(1); };
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    const done = (status, error) => {
      clearTimeout(timer);
      process.removeListener('SIGINT', onSignal);
      process.removeListener('SIGTERM', onSignal);
      fs.closeSync(fd);
      const out = fs.readFileSync(outFile, 'utf8');
      fs.rmSync(tmp, { recursive: true, force: true });
      let why = '';
      if (error) why = error.message;
      else if (timedOut) why = 'timed out after ' + ctx.timeoutSec + 's';
      else if (status !== 0) why = 'exit status ' + status;
      resolve({ ok: why === '', why, out });
    };
    child.on('error', (e) => done(null, e));
    child.on('exit', (status, signal) => done(status === null ? signal : status));
  });
}

// { answer: 'present'|'absent' } or { error }. Nothing else is an answer: an
// exit-status contract would read a broken command as "absent" and pass.
async function exists(ctx, it) {
  const r = await runCommand(ctx.cmd.exists, ctx, { CONCERTINO_FIXTURE_KIND: it.kind, CONCERTINO_FIXTURE_ID: it.id });
  if (!r.ok) return { error: 'exists failed: ' + r.why };
  const answer = r.out.replace(/\n+$/, '');
  if (answer !== 'present' && answer !== 'absent') {
    return { error: 'exists printed ' + JSON.stringify(answer.slice(0, 80)) + ', not present or absent' };
  }
  return { answer };
}

function context(root, ticket) {
  const env = process.env;
  let exempt = [];
  let configError = '';
  if (env.CONCERTINO_DEVDATA_EXEMPT) {
    try {
      exempt = JSON.parse(env.CONCERTINO_DEVDATA_EXEMPT);
      if (!Array.isArray(exempt) || !exempt.every((e) => e && KIND_RE.test(e.kind || '') && e.reason)) throw new Error('bad entry');
    } catch {
      exempt = [];
      configError = 'CONCERTINO_DEVDATA_EXEMPT is not a list of {kind, reason}';
    }
  }
  const timeoutSec = Number(env.CONCERTINO_DEVDATA_TIMEOUT) > 0 ? Number(env.CONCERTINO_DEVDATA_TIMEOUT) : DEFAULT_TIMEOUT_SEC;
  return {
    root,
    ticket,
    timeoutSec,
    configError,
    cwd: commandDir(root, ticket),
    exempt: new Map(exempt.map((e) => [e.kind, e.reason])),
    cmd: {
      delete: env.CONCERTINO_DEVDATA_DELETE || '',
      exists: env.CONCERTINO_DEVDATA_EXISTS || '',
      probe: env.CONCERTINO_DEVDATA_PROBE || '',
    },
  };
}

// `check` (destroy = false) writes nothing and deletes nothing.
async function verify(root, ticket, destroy) {
  const ctx = context(root, ticket);
  const say = (line) => process.stdout.write(line + '\n');
  const errors = [];
  if (ctx.configError) errors.push(ctx.configError);

  const { records, bad } = readLedger(ledgerPath(root, ticket));
  for (const line of bad) errors.push('unreadable ledger line: ' + JSON.stringify(line.slice(0, 120)));
  const items = Array.from(summarise(records).values());

  const count = { created: 0, removed: 0, absent: 0, remaining: 0, exempt: 0, modified: 0, unrecorded: 0 };
  let pending = [];
  for (const it of items) {
    if (it.state === 'released') say('RELEASED ' + it.kind + ' ' + it.id + ': ' + it.reason);
    if (!it.everCreated) {
      count.modified += 1;
      const m = it.modified;
      say('MODIFIED ' + it.kind + ' ' + it.id + ' (' + m.role + (m.note ? ': ' + m.note : '') + ') not reverted');
      continue;
    }
    if (it.state === 'released') continue;
    count.created += 1;
    if (it.state === 'removed') count.absent += 1;
    else if (ctx.exempt.has(it.kind)) {
      count.exempt += 1;
      say('EXEMPT ' + it.kind + ' ' + it.id + ': ' + ctx.exempt.get(it.kind));
    } else pending.push(it);
  }
  pending.sort((a, b) => b.at - a.at); // newest first

  const why = new Map();
  if (pending.length && !(ctx.cmd.delete && ctx.cmd.exists)) {
    errors.push('recorded items remain but devData.delete and devData.exists are not configured (run `concertino sync` after adding them)');
    for (const it of pending) why.set(it, 'no project command to remove or look it up');
  } else {
    const deleted = new Set(); // items `delete` ran for in this invocation
    let progress = true;
    while (progress && pending.length) {
      progress = false;
      const left = [];
      for (const it of pending) {
        let seen = await exists(ctx, it);
        let note = '';
        if (seen.answer === 'present') {
          const claims = otherClaims(root, ticket, it.kind, it.id);
          if (claims.length) {
            note = 'also claimed by ' + claims.join(', ') + '; not deleted (decide whose it is, then `release` the other claim)';
          } else if (destroy) {
            const r = await runCommand(ctx.cmd.delete, ctx, { CONCERTINO_FIXTURE_KIND: it.kind, CONCERTINO_FIXTURE_ID: it.id });
            deleted.add(it);
            process.stderr.write(r.out);
            if (!r.ok) note = 'delete: ' + r.why + '; ';
            if (!r.ok) process.stderr.write('fixtures.sh: delete of ' + it.kind + ' ' + it.id + ' failed: ' + r.why + '\n');
            seen = await exists(ctx, it); // this answer alone decides
            note += seen.answer === 'present' ? 'still present after delete' : '';
          } else {
            note = 'still present';
          }
        }
        if (seen.answer === 'absent') {
          if (destroy) append(root, ticket, 'removed', it.kind, it.id, '');
          count[deleted.has(it) ? 'removed' : 'absent'] += 1;
          progress = destroy;
          why.delete(it);
          continue;
        }
        why.set(it, seen.error || note);
        left.push(it);
      }
      pending = left;
    }
  }
  count.remaining = pending.length;
  for (const it of pending) say('REMAINING ' + it.kind + ' ' + it.id + ': ' + why.get(it));

  if (ctx.cmd.probe) {
    const r = await runCommand(ctx.cmd.probe, ctx, {});
    if (!r.ok) errors.push('probe failed: ' + r.why);
    const byKey = new Map(items.map((it) => [keyOf(it.kind, it.id), it]));
    const seenKeys = new Set();
    for (const line of r.ok ? r.out.split('\n') : []) {
      if (line === '') continue;
      const f = line.split('\t');
      if (f.length !== 2 || !KIND_RE.test(f[0]) || !validId(f[1])) {
        errors.push('probe printed a line that is not kind<TAB>id: ' + JSON.stringify(line.slice(0, 120)));
        continue;
      }
      const k = keyOf(f[0], f[1]);
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      const it = byKey.get(k);
      // Claimed by this run, or released by a person: already reported above.
      if (it && (it.state === 'created' && why.has(it) || it.state === 'released')) continue;
      if (it && it.state === 'created' && !destroy) continue;
      if (ctx.exempt.has(f[0])) {
        if (!it) say('EXEMPT ' + f[0] + ' ' + f[1] + ': ' + ctx.exempt.get(f[0]));
        continue;
      }
      count.unrecorded += 1;
      say('UNRECORDED ' + f[0] + ' ' + f[1] + ': returned by probe, not claimed by this run; not deleted');
    }
  }

  for (const e of errors) say('ERROR ' + e);
  let result = 'pass';
  if (errors.length || count.remaining || count.unrecorded) result = 'fail';
  else if (!ctx.cmd.probe && !items.some((it) => it.everCreated)) result = 'none';
  say('RESULT fixtures=' + result + ' ' + Object.keys(count).map((k) => k + '=' + count[k]).join(' '));
  return result === 'fail' ? 1 : 0;
}

// Status 3 means the ticket argument names no ledger; cleanup.sh reads it.
function refuse(message, status = 2) {
  process.stderr.write('fixtures.sh: ' + message + '\n');
  process.exit(status);
}

function checkItem(kind, id) {
  if (!KIND_RE.test(kind || '')) refuse('kind must match ^[A-Za-z0-9_.-]+$ (got ' + JSON.stringify(kind || '') + ')');
  if (!validId(id)) refuse('id must be non-empty, without tabs or newlines');
}

async function main(argv) {
  const [root, verb, given, ...rest] = argv;
  // CON-308: `#12` and `GH-12` are one ledger on a GitHub project.
  const rawTicket = canonicalIn(path.resolve(__dirname, '..'), given || '');
  const usage = 'usage: fixtures.sh record|check|teardown|release <TICKET> ...';
  if (!['record', 'check', 'teardown', 'release'].includes(verb)) refuse(usage);
  if (!TICKET_RE.test(rawTicket || '')) refuse('invalid TICKET: ' + JSON.stringify(rawTicket || ''), 3);
  const ticket = rawTicket.toUpperCase(); // as emit-event.sh does

  if (verb === 'check' || verb === 'teardown') {
    if (rest.length) refuse(usage);
    return verify(root, ticket, verb === 'teardown');
  }

  const items = summarise(readLedger(ledgerPath(root, ticket)).records);
  if (verb === 'record') {
    const [op, kind, id, note = ''] = rest;
    if (rest.length < 3 || rest.length > 4) refuse('usage: fixtures.sh record <TICKET> created|modified <kind> <id> [note]');
    if (op !== 'created' && op !== 'modified') refuse('operation must be created or modified (got ' + JSON.stringify(op) + ')');
    checkItem(kind, id);
    if (BAD_FIELD_RE.test(note)) refuse('note must not contain tabs or newlines');
    const it = items.get(keyOf(kind, id));
    if (op === 'created' && it && it.modified && !it.everCreated) {
      refuse(kind + ' ' + id + ' is recorded as modified, so this run did not create it; refusing to record it as created');
    }
    append(root, ticket, op, kind, id, note);
    return 0;
  }

  const [kind, id, reason] = rest;
  if (rest.length !== 3 || !reason.trim()) refuse('usage: fixtures.sh release <TICKET> <kind> <id> <reason>');
  checkItem(kind, id);
  if (BAD_FIELD_RE.test(reason)) refuse('reason must not contain tabs or newlines');
  const it = items.get(keyOf(kind, id));
  if (!it || it.state !== 'created') refuse(ticket + ' holds no claim on ' + kind + ' ' + id);
  append(root, ticket, 'released', kind, id, reason);
  return 0;
}

module.exports = { LEDGER, hasLiveClaim };

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => {
      process.stderr.write('fixtures.sh: ' + e.message + '\n');
      process.stdout.write('RESULT fixtures=fail\n');
      process.exitCode = 1;
    }
  );
}
