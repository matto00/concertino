// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/gate-records.cjs (the next sync overwrites local edits)
'use strict';
// CON-264: the judgement behind run-gate.sh. A gate result is identified by the
// code it ran on (the key); a stored pass is reused only when nothing this file
// can see could have changed it. When unsure, the gate is run.
//
// The record is the gate.result event itself. lib/config.js also loads this file
// for the gateReuse checks. Node 16, no dependencies.
//
// Used by run-gate.sh:
//   plan   <list> <ticket> <gate> <fresh 0|1> <state-file> <command>   exit 10 = reused
//   record <list> <ticket> <gate> <rc> <ms> <output> <state-file> <first_error> <interrupted 0|1> <spot 0|1> <command>
//   spot   <list> <ticket> <state-file>                      exit 10 = skipped, 11 = nothing recorded
//   status <list> <ticket>

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const KEY_VERSION = 'v1';
const REUSED_EXIT = 10;
const SKIPPED_EXIT = 10;
const NONE_EXIT = 11;
const DEFAULT_MAX_AGE_HOURS = 24;
const MAX_COMMAND_BYTES = 1200;
const TAIL_LINES = 20;
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;
const SECRET_NAME = /TOKEN|SECRET|PASSW|CREDENTIAL|KEY/i;

// ---------- config rules (shared with lib/config.js) -----------------------

function isSecretName(name) {
  return SECRET_NAME.test(name);
}

function envEntryError(entry) {
  if (typeof entry !== 'string' || !/^([A-Za-z_][A-Za-z0-9_]*\*?|\*)$/.test(entry)) {
    return 'must be a variable name, optionally ending in *';
  }
  if (isSecretName(entry)) return 'names a variable the gate script never reads (TOKEN, SECRET, PASSW, CREDENTIAL, KEY)';
  return null;
}

function ignorePathError(entry) {
  if (typeof entry !== 'string' || entry === '') return 'must be a folder inside the repository';
  if (/^([/~]|[A-Za-z]:)/.test(entry)) return 'must be a relative path';
  if (/[*?[\]\\:<>]/.test(entry)) return 'must be a plain folder, without glob or pathspec characters';
  const parts = entry.replace(/\/$/, '').split('/');
  if (parts.includes('..')) return 'must not contain ..';
  if (parts.some((p) => p === '' || p === '.')) return 'must be a folder below the repository root, not the whole of it';
  return null;
}

// The fixed part of changeDir before its first <placeholder>, in whole folders.
function defaultIgnorePaths(changeDir) {
  const text = String(changeDir || '').replace(/^\.\//, '');
  const at = text.indexOf('<');
  const fixed = at === -1 ? text.replace(/\/+$/, '') : text.slice(0, Math.max(0, text.lastIndexOf('/', at)));
  return ignorePathError(fixed) ? [] : [fixed];
}

// Whole path segments: `a/b` covers `a/b/x`, never `a/b-x`.
function isIgnored(file, ignores) {
  return ignores.some((dir) => file.startsWith(dir.replace(/\/+$/, '') + '/'));
}

// ---------- git and the key ------------------------------------------------

function gitEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  env.GIT_OPTIONAL_LOCKS = '0';
  return env;
}

// `config` goes before the sub-command; `input` to stdin.
function git(cwd, args, config = [], input = undefined) {
  const r = spawnSync('git', config.concat(args), { cwd, input, env: gitEnv(), maxBuffer: 512 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error('git ' + args[0] + ' failed');
  return r.stdout;
}

const zList = (buf) => buf.toString('latin1').split('\0').filter(Boolean);

function selectedEnv(extra) {
  const wanted = (name) => name === 'CI' || name === 'NODE_OPTIONS' || name.includes('SHARD')
    || extra.some((e) => (e.endsWith('*') ? name.startsWith(e.slice(0, -1)) : name === e));
  return Object.keys(process.env).filter((n) => !isSecretName(n) && wanted(n)).sort();
}

// Whether a path git printed (latin1) is on disk; only "not found" says no.
function onDisk(root, file) {
  try {
    fs.lstatSync(Buffer.concat([Buffer.from(root + '/'), Buffer.from(file, 'latin1')]));
    return true;
  } catch (e) {
    return e.code !== 'ENOENT' && e.code !== 'ENOTDIR';
  }
}

// Those of `files` (latin1) that the worktree's sparse checkout leaves out, as
// git itself answers. None unless core.sparseCheckout is on and git can be asked.
function leftOutBySparse(root, files, config) {
  if (!files.length) return new Set();
  try {
    if (git(root, ['config', '--bool', 'core.sparseCheckout'], config).toString().trim() !== 'true') return new Set();
    const input = Buffer.from(files.map((f) => f + '\0').join(''), 'latin1');
    const kept = new Set(zList(git(root, ['sparse-checkout', 'check-rules', '-z'], config, input)));
    return new Set(files.filter((f) => !kept.has(f)));
  } catch {
    return new Set();
  }
}

// The first thing that makes the working tree differ from the committed code, as
// { what, file }, or null. `exempt` takes a path as git prints it (latin1).
// `forVerdict` (CON-352) is the measurement a verdict records: the repository's
// fsmonitor command is not run, and a skip-worktree file that is not on disk
// does not count where the sparse checkout leaves it out. Throws when git cannot
// be read.
function dirtyEntry(root, exempt, { forVerdict = false } = {}) {
  const found = (what, file) => ({ what, file: Buffer.from(file, 'latin1').toString() });
  const config = forVerdict ? ['-c', 'core.fsmonitor=false'] : [];
  const read = (args) => zList(git(root, args, config));
  // A verdict's status is read twice, and every entry of both reads counts: with
  // core.ignoreCase off, a new file that differs only in case from a tracked one
  // is listed, but an ignore negation that differs in case no longer applies.
  // The second read also compares all of a file's stat data, so git reads the
  // content again wherever any of it differs; it lists only changed content.
  const thorough = ['-c', 'core.ignoreCase=false', '-c', 'core.checkStat=default', '-c', 'core.trustctime=true'];
  const statusReads = forVerdict ? [config, config.concat(thorough)] : [config];
  for (const settings of statusReads) {
    const status = zList(git(root, ['status', '--porcelain', '-z', '--untracked-files=all', '--ignore-submodules=none'], settings));
    for (let i = 0; i < status.length; i++) {
      const paths = [status[i].slice(3)];
      if (/[RC]/.test(status[i].slice(0, 2))) paths.push(status[++i]);
      const changed = paths.find((p) => !exempt(p));
      if (changed !== undefined) return found('uncommitted or untracked changes', changed);
    }
  }
  const hidden = read(['ls-files', '-v', '-z']).map((line) => ({ tag: line[0], file: line.slice(2) }))
    .filter(({ tag, file }) => (tag === 'S' || tag !== tag.toUpperCase()) && !exempt(file));
  const absent = forVerdict ? hidden.filter(({ tag, file }) => tag === 'S' && !onDisk(root, file)).map((h) => h.file) : [];
  const leftOut = leftOutBySparse(root, absent, config);
  const first = hidden.find(({ file }) => !leftOut.has(file));
  return first ? found('a file is marked skip-worktree or assume-unchanged', first.file) : null;
}

// The reason the working tree is not the committed code, or null.
function dirtyReason(root, ignores) {
  const found = dirtyEntry(root, (p) => isIgnored(p, ignores));
  return found && found.what + ' (' + found.file + ')';
}

// { key, why, root, rel, commit }. `key` is '' when there is none, `why` says so.
function computeKey(cwd, gate, reuse) {
  const out = { key: '', why: '', root: '', rel: '', commit: '' };
  try {
    out.root = fs.realpathSync(git(cwd, ['rev-parse', '--show-toplevel']).toString().replace(/\n$/, ''));
    out.rel = path.relative(out.root, fs.realpathSync(cwd)) || '.';
    out.commit = git(out.root, ['rev-parse', 'HEAD']).toString().trim();
    const ignores = (reuse && reuse.ignorePaths) || [];
    const dirty = dirtyReason(out.root, ignores);
    if (dirty) return Object.assign(out, { why: dirty });

    const hash = crypto.createHash('sha256');
    const add = (value, encoding) => {
      const buf = Buffer.from(String(value), encoding || 'utf8');
      hash.update(buf.length + ':').update(buf);
    };
    const tree = zList(git(out.root, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']))
      .filter((e) => !isIgnored(e.slice(e.indexOf('\t') + 1), ignores));
    add(tree.length);
    for (const entry of tree) add(entry, 'latin1');
    for (const part of [gate.id, gate.command, out.rel, process.platform, process.arch, process.version]) add(part);
    const names = selectedEnv((reuse && reuse.env) || []);
    add(names.length);
    for (const name of names) { add(name); add(process.env[name]); }
    if (reuse && reuse.versionCommand) {
      const r = spawnSync('bash', ['-c', reuse.versionCommand], { cwd, timeout: 60000 });
      if (r.error || r.status !== 0) return Object.assign(out, { why: 'gateReuse.versionCommand failed' });
      add(r.stdout.toString('latin1'), 'latin1');
      add(r.stderr.toString('latin1'), 'latin1');
    }
    out.key = KEY_VERSION + ':' + hash.digest('hex');
  } catch (e) {
    out.why = e.message || 'git failed';
  }
  return out;
}

// ---------- the run and its records ----------------------------------------

function loadList(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { gates: data.gates, reuse: data.reuse && typeof data.reuse === 'object' ? data.reuse : null };
}

const findGate = (list, id) => list.gates.find((g) => g && g.id === id);

// The gate with the command the shell read, which is the one it runs.
const gateRun = (list, id, command) => Object.assign({ id }, findGate(list, id), { command });

// The ticket's run folder in the main checkout, found the way emit-event.sh does.
function runDirFor(cwd, ticket) {
  if (!TICKET_RE.test(ticket)) return null;
  try {
    const common = git(cwd, ['rev-parse', '--git-common-dir']).toString().replace(/\n$/, '');
    const main = fs.realpathSync(path.dirname(path.resolve(cwd, common)));
    return path.join(main, '.concertino', 'runs', ticket.toUpperCase());
  } catch {
    return null;
  }
}

function readEvents(runDir) {
  let text = '';
  try { text = fs.readFileSync(path.join(runDir, 'events.jsonl'), 'utf8'); } catch { return []; }
  const events = [];
  for (const line of text.split('\n')) {
    try {
      const ev = JSON.parse(line);
      if (ev && typeof ev === 'object') events.push(ev);
    } catch { /* a torn line is no record */ }
  }
  return events;
}

// `after` is everything since the run's last run.start (all of it without one).
function runContext(cwd, ticket) {
  const runDir = runDirFor(cwd, ticket);
  const events = runDir ? readEvents(runDir) : [];
  let start = -1;
  events.forEach((ev, i) => { if (ev.kind === 'run.start') start = i; });
  const speed = start === -1 || events[start].speed === undefined ? '' : String(events[start].speed);
  return { cwd, ticket, runDir, events, after: events.slice(start + 1), started: start !== -1, speed };
}

const isResult = (ev, id) => ev.kind === 'gate.result' && String(ev.gate) === id;
const isPass = (ev) => ev.status === 'pass' && String(ev.exit_code) === '0';

function failedOn(ctx, id, key) {
  return ctx.events.some((ev) => isResult(ev, id) && String(ev.key) === key
    && ev.status === 'fail' && String(ev.interrupted) !== 'true');
}

const maxAgeMs = (reuse) => ((reuse && reuse.maxAgeHours) || DEFAULT_MAX_AGE_HOURS) * 3600000;

// Recorded passes of one gate in this run, this worktree and the age limit.
function recentPasses(ctx, list, id, root) {
  const oldest = Date.now() - maxAgeMs(list.reuse);
  return ctx.after.filter((ev) => isResult(ev, id) && isPass(ev) && String(ev.interrupted) !== 'true'
    && ev.worktree === root && Number(ev.t) >= oldest);
}

const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function logProblem(ctx, record) {
  if (typeof record.log !== 'string' || !record.log) return 'the recorded pass has no log';
  try {
    if (!fs.lstatSync(record.log).isFile()) return 'the log is not a regular file';
    const dir = fs.realpathSync(path.join(ctx.runDir, 'gate-logs'));
    if (fs.realpathSync(path.dirname(record.log)) !== dir) return 'the log is not in this ticket\'s gate-logs folder';
    if (sha256File(record.log) !== record.log_sha256) return 'the log does not match its hash';
  } catch {
    return 'the log is missing or unreadable';
  }
  return null;
}

// { record } when the stored pass may be reused, else { reason }.
function lookup(ctx, list, gate, info) {
  const no = (reason) => ({ reason });
  if (!list.reuse) return no('the gate list has no reuse settings (run: concertino sync)');
  if (list.reuse.enabled !== true) return no('reuse is switched off (gateReuse.enabled)');
  if (gate.reuse === false) return no('this gate has reuse: false');
  if (!ctx.started) return no('this run has no run.start');
  if (!ctx.speed) return no('this run\'s run.start names no speed');
  if (ctx.speed === 'slow') return no('speed slow runs every gate');
  if (!info.key) return no('no key: ' + info.why);
  const same = ctx.after.filter((ev) => isResult(ev, gate.id) && isPass(ev) && String(ev.key) === info.key);
  if (failedOn(ctx, gate.id, info.key)) return no('this gate has failed on this code');
  if (!same.length) return no('no recorded pass on this code in this run');
  const here = same.filter((ev) => ev.worktree === info.root);
  if (!here.length) return no('the recorded pass is from another worktree');
  const record = here[here.length - 1];
  if (!(Number(record.t) >= Date.now() - maxAgeMs(list.reuse))) return no('the recorded pass is too old');
  const bad = logProblem(ctx, record);
  return bad ? no(bad) : { record };
}

// ---------- writing --------------------------------------------------------

function emit(kind, fields) {
  const args = [kind].concat(Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => k + '=' + v));
  const r = spawnSync(path.join(__dirname, '..', 'emit-event.sh'), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const stderr = r.stderr ? r.stderr.toString() : '';
  process.stderr.write(stderr);
  return { ok: r.status === 0, lostFields: stderr.includes('written WITHOUT its fields') };
}

function redactText(text) {
  const { redact } = require('../redact-secrets.cjs');
  return Buffer.from(redact(Buffer.from(text).toString('latin1')).text, 'latin1').toString();
}

// Cut so that the command takes at most MAX_COMMAND_BYTES in the event line.
function boundCommand(command) {
  const chars = Array.from(command);
  let used = 0;
  let n = 0;
  while (n < chars.length) {
    used += Buffer.byteLength(JSON.stringify(chars[n])) - 2;
    if (used > MAX_COMMAND_BYTES) break;
    n++;
  }
  return chars.slice(0, n).join('');
}

// The redacted log, or null when it could not be written.
function writeLog(ctx, gate, info, output, rc) {
  if (!ctx.runDir) return null;
  try {
    const { redact } = require('../redact-secrets.cjs');
    const head = ['gate: ' + gate.id, 'command: ' + gate.command, 'folder: ' + info.rel,
      'commit: ' + info.commit, 'key: ' + (info.key || 'none'), '', ''].join('\n');
    // NULs go first: the redactor treats a file holding one as binary.
    const body = output.toString('latin1').split('\0').join('');
    const tail = (body === '' || body.endsWith('\n') ? '' : '\n') + 'exit status: ' + rc + '\n';
    const masked = Buffer.from(redact(Buffer.from(head).toString('latin1') + body + tail).text, 'latin1');
    const dir = path.join(ctx.runDir, 'gate-logs');
    fs.mkdirSync(ctx.runDir, { recursive: true });
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const name = gate.id.replace(/[^A-Za-z0-9._-]/g, '_') + '-' + Date.now() + '-' + process.pid + '.log';
    const file = path.join(dir, name);
    fs.writeFileSync(file, masked, { flag: 'wx', mode: 0o600 });
    return { file, sha: sha256File(file) };
  } catch {
    return null;
  }
}

// ---------- spot check and status ------------------------------------------

// Cheap gates are usual, an expensive one is never safe. `random` is for tests.
function pick(candidates, random) {
  const weights = candidates.map((c) => 1 / (c.seconds + 1));
  let at = (random || Math.random)() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) {
    at -= weights[i];
    if (at < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

const seconds = (ms) => (Number(ms) || 0) / 1000;

function spotCandidates(ctx, list) {
  const reusable = [];
  const recorded = [];
  for (const gate of list.gates) {
    const info = computeKey(ctx.cwd, gate, list.reuse);
    const found = lookup(ctx, list, gate, info);
    if (found.record) reusable.push({ id: gate.id, reusable: true, seconds: seconds(found.record.duration_ms) });
    const passes = recentPasses(ctx, list, gate.id, info.root);
    if (passes.length) {
      recorded.push({ id: gate.id, reusable: false, seconds: seconds(passes[passes.length - 1].duration_ms) });
    }
  }
  return reusable.length ? reusable : recorded;
}

const fmt = (s) => s.toFixed(1) + ' s';
const cell = (text) => String(text).split('|').join('\\|');

function status(ctx, list) {
  const total = { runs: 0, reuses: 0, failures: 0, spent: 0, saved: 0, spots: 0, spotTime: 0 };
  const rows = [];
  for (const gate of list.gates) {
    const results = ctx.after.filter((ev) => isResult(ev, gate.id));
    const reused = ctx.after.filter((ev) => ev.kind === 'gate.reused' && String(ev.gate) === gate.id);
    const spots = results.filter((ev) => String(ev.spot_check) === 'true');
    const sum = (events, field) => events.reduce((a, ev) => a + seconds(ev[field]), 0);
    const row = {
      runs: results.length,
      reuses: reused.length,
      failures: results.filter((ev) => ev.status === 'fail').length,
      spent: sum(results, 'duration_ms'),
      saved: sum(reused, 'saved_ms'),
      spots: spots.length,
      spotTime: sum(spots, 'duration_ms'),
    };
    for (const k of Object.keys(total)) total[k] += row[k];
    const found = lookup(ctx, list, gate, computeKey(ctx.cwd, gate, list.reuse));
    rows.push('| ' + [cell(gate.id), row.runs, row.reuses, row.failures, fmt(row.spent), fmt(row.saved),
      found.record ? 'yes' : 'no: ' + cell(found.reason)].join(' | ') + ' |');
  }
  return ['| gate | runs | reused | failed | time run | time saved | reusable now |',
    '|---|---|---|---|---|---|---|']
    .concat(rows, '',
      'Total: ' + total.runs + ' runs (' + total.spots + ' spot checks), ' + total.reuses + ' reused, ' +
      total.failures + ' failed, ' + fmt(total.spent) + ' run.',
      'without reuse: ' + (total.runs + total.reuses - total.spots) + ' runs',
      'net time saved: ' + fmt(total.saved - total.spotTime))
    .join('\n') + '\n';
}

// ---------- commands -------------------------------------------------------

function plan([listFile, ticket, id, fresh, stateFile, ran]) {
  const list = loadList(listFile);
  const gate = gateRun(list, id, ran);
  const ctx = runContext(process.cwd(), ticket);
  const info = computeKey(ctx.cwd, gate, list.reuse);
  fs.writeFileSync(stateFile, info.key + '\n' + info.commit + '\n');
  if (fresh === '1') return 0;
  const found = lookup(ctx, list, gate, info);
  if (!found.record) {
    process.stderr.write('run-gate: not reused: ' + found.reason + '\n');
    return 0;
  }
  const r = found.record;
  const lines = fs.readFileSync(r.log, 'utf8').replace(/\n+$/, '').split('\n').slice(-TAIL_LINES);
  emit('gate.reused', { ticket, gate: id, key: info.key, log: r.log, saved_ms: r.duration_ms });
  process.stdout.write('REUSED ' + id + ': passed on this code ' + new Date(Number(r.t)).toISOString() + ', ' +
    seconds(r.duration_ms).toFixed(1) + ' s, commit ' + r.commit + '\nlog: ' + r.log + '\n' + lines.join('\n') + '\n');
  return REUSED_EXIT;
}

function record([listFile, ticket, id, rcText, ms, outFile, stateFile, firstError, interrupted, spot, ran]) {
  const list = loadList(listFile);
  const gate = gateRun(list, id, ran);
  const rc = Number(rcText);
  const stopped = interrupted === '1';
  let [before, commit] = ['', ''];
  try { [before, commit] = fs.readFileSync(stateFile, 'utf8').split('\n'); } catch { /* no key */ }
  let ctx = runContext(process.cwd(), ticket);
  const now = computeKey(ctx.cwd, gate, list.reuse);
  // A pass must have had the same key before and after; a failure keeps the
  // key of the code it started on, so it counts against that code.
  // A run told to stop may have exited 0 without finishing: no key.
  const key = rc === 0 && (stopped || now.key !== before) ? '' : before;
  const info = Object.assign({}, now, { key, commit: commit || now.commit });
  const log = writeLog(ctx, gate, info, fs.readFileSync(outFile), rc);
  let command = '';
  try { command = boundCommand(redactText(gate.command)); } catch { /* never store it unmasked */ }

  const core = { ticket, gate: id, status: rc === 0 ? 'pass' : 'fail', duration_ms: ms, exit_code: rc };
  const fields = Object.assign({}, core, {
    command,
    worktree: info.root,
    commit: info.commit,
    key,
    log: log ? log.file : '',
    log_sha256: log ? log.sha : '',
    first_error: firstError,
    after_failure: rc === 0 && key && failedOn(ctx, id, key) ? 'true' : '',
    interrupted: stopped ? 'true' : '',
    spot_check: spot === '1' ? 'true' : '',
  });
  let sent = emit('gate.result', fields);
  if (!sent.ok && sent.lostFields) sent = emit('gate.result', Object.assign({}, core, { key }));
  if (!sent.ok) {
    process.stderr.write('run-gate.sh: gate.result for \'' + id + '\' was not recorded; the gate\'s status is unchanged\n');
  }

  ctx = runContext(process.cwd(), ticket);
  let why = null;
  if (rc !== 0) why = 'the gate failed';
  else if (stopped) why = 'the run was told to stop';
  else if (!sent.ok) why = 'the result was not recorded';
  else if (!log) why = 'the log could not be written';
  else if (!key) why = before ? (now.why || 'the code changed while the gate ran') : (now.why || 'the code had no key');
  else why = lookup(ctx, list, gate, info).reason || null;
  process.stdout.write('run-gate: ' + (log ? 'log: ' + log.file : 'no log') +
    (why ? ' (not reusable: ' + why + ')' : ' (reusable on this code)') + '\n');
  return 0;
}

function spot([listFile, ticket, stateFile]) {
  const list = loadList(listFile);
  const ctx = runContext(process.cwd(), ticket);
  if (ctx.speed === 'slow') return SKIPPED_EXIT;
  const candidates = spotCandidates(ctx, list);
  if (!candidates.length) return NONE_EXIT;
  const chosen = pick(candidates);
  fs.writeFileSync(stateFile, (chosen.reusable ? 'reusable' : 'other') + '\n' + chosen.id);
  return 0;
}

function printStatus([listFile, ticket]) {
  process.stdout.write(status(runContext(process.cwd(), ticket), loadList(listFile)));
  return 0;
}

const COMMANDS = { plan, record, spot, status: printStatus };

if (require.main === module) {
  const [name, ...args] = process.argv.slice(2);
  process.exitCode = COMMANDS[name](args);
}

module.exports = {
  isSecretName, envEntryError, ignorePathError, defaultIgnorePaths, isIgnored, selectedEnv,
  computeKey, runContext, lookup, pick, status, boundCommand, dirtyEntry, DEFAULT_MAX_AGE_HOURS,
};
