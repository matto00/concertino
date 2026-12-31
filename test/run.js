#!/usr/bin/env node
'use strict';

// CON-362: `npm test`. Runs every *.test.js and *.test.sh under test/, several
// at a time, one process per file.
//
//   node test/run.js [--list] [--shard i/n] [--root <dir>] [file...]
//
// `--shard i/n` runs part i of n: every file is in exactly one part, the same
// one each time. CI runs the parts as separate jobs (.github/workflows/pr-ci.yml).
//
// Files are chosen by these arguments only, never by an environment variable:
// run-gate.sh reuses a stored pass keyed on the committed tree and the command,
// so an environment filter could turn a partial run into a reused full pass.
//   TEST_JOBS         how many files at a time (default: see jobCount)
//   TEST_TIMEOUT_SEC  time limit per file
//
// Each file gets a temp folder of its own as TMPDIR, removed when it has ended.
//
// hooks/fleet-pane/*.test.ts is outside test/ and runs only under
// `claude plugin test`.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

// Files `npm test` does not run, each with its reason.
const LEFT_OUT = {};

// Files that run one at a time after all the others, each with its reason.
const ALONE = {
  'test/scripts/await-sentinel.test.sh':
    'its mutation proof rewrites core/scripts/await-sentinel.sh in the checkout, which other files read',
  'test/scripts/squash-branch.test.sh':
    'its mutation proofs rewrite core/scripts/squash-branch.sh (and put backups beside it), which other files read',
  'test/scripts/watchdog.test.sh':
    'one check expects the process to be gone as soon as watchdog.sh has printed its TRIP line, which it does '
    + 'before it exits: under the load of other files the check can come first',
};

// Rough seconds of the slow files on a CI runner, so that they start first and
// the shards come out even. Only order and balance depend on this: a missing or
// stale entry never changes which files run.
const HINTS = {
  'test/scripts/merge-stack.test.sh': 300,
  'test/scripts/stack-review-reservations.test.sh': 295,
  'test/scripts/stack-review-conditions.test.sh': 275,
  'test/scripts/stack-review-landing.test.sh': 270,
  'test/scripts/stack-rule.test.sh': 230,
  'test/scripts/stack-review-races.test.sh': 200,
  'test/scripts/start-servers-freshness.test.sh': 115,
  'test/scripts/stack.test.sh': 100,
  'test/scripts/cleanup.test.sh': 80,
  'test/scripts/gate-reuse.test.sh': 65,
  'test/scripts/merge-pr.test.sh': 65,
  'test/scripts/check-merge-readiness.test.sh': 55,
  'test/scripts/escalation-kill-window.test.sh': 55,
  'test/scripts/watchdog.test.sh': 55,
  'test/scripts/escalation-loop.test.sh': 50,
  'test/scripts/emit-event.test.sh': 45,
  'test/scripts/check-gate-verdicts.test.sh': 30,
  'test/scripts/check-pr-mergeable.test.sh': 30,
  'test/scripts/phase4-teardown-guard.test.sh': 25,
  'test/answer-targets.test.js': 20,
  'test/scripts/start-servers.test.sh': 20,
};
// Seconds assumed for a file without a hint.
const OTHER_SEC = 3;

const TIMEOUT_SEC = 1200;
const GRACE_SEC = 15;
const MAX_JOBS = 4;
const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

class UsageError extends Error {}

function positiveInteger(env, name, fallback) {
  const value = env[name];
  if (value === undefined) return fallback;
  if (!/^[1-9][0-9]*$/.test(value)) throw new UsageError(`${name} must be a positive integer, got '${value}'`);
  return Number(value);
}

// os.availableParallelism() and nproc both honour CPU affinity (taskset);
// os.cpus() does not.
function availableCores() {
  if (typeof os.availableParallelism === 'function') {
    return { cores: os.availableParallelism(), source: 'os.availableParallelism' };
  }
  try {
    const cores = Number(execFileSync('nproc', { encoding: 'utf8' }).trim());
    if (cores >= 1) return { cores, source: 'nproc' };
  } catch (e) { /* no nproc: fall through */ }
  return { cores: os.cpus().length, source: 'os.cpus' };
}

// At most MAX_JOBS; outside CI never every core of the machine.
function jobCount(env, available = availableCores(), machineCores = os.cpus().length) {
  const byHand = positiveInteger(env, 'TEST_JOBS', null);
  if (byHand !== null) return { jobs: byHand, why: 'TEST_JOBS' };
  let jobs = Math.min(available.cores, MAX_JOBS);
  if (!env.CI && jobs >= machineCores) jobs -= 1;
  return { jobs: Math.max(jobs, 1), why: `${available.cores} cores from ${available.source}` };
}

function findTests(dir, root) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findTests(full, root));
    else if (/\.test\.(js|sh)$/.test(entry.name)) found.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return found.sort();
}

function parseShard(value) {
  const match = /^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(value || '');
  if (!match || Number(match[1]) > Number(match[2])) {
    throw new UsageError(`--shard needs i/n with 1 <= i <= n, got '${value || ''}'`);
  }
  return { index: Number(match[1]), count: Number(match[2]) };
}

const weight = (file) => HINTS[file] || OTHER_SEC;

// Heaviest first, each file to the lightest part so far (the first of equals).
function shardOf(sorted, { index, count }) {
  const loads = new Array(count).fill(0);
  return sorted.filter((file) => {
    const to = loads.indexOf(Math.min(...loads));
    loads[to] += weight(file);
    return to === index - 1;
  });
}

// The files to run, in start order: { pool, alone }.
function selectFiles(root, names, leftOut, alone, shard) {
  const testDir = path.join(root, 'test');
  const all = fs.existsSync(testDir) ? findTests(testDir, root) : [];
  for (const [list, entries] of [['LEFT_OUT', leftOut], ['ALONE', alone]]) {
    for (const file of Object.keys(entries)) {
      if (!all.includes(file)) throw new UsageError(`${list} names a file that does not exist: ${file}`);
    }
  }
  let chosen;
  if (names.length) {
    chosen = [...new Set(names.map((name) => {
      const file = path.relative(root, path.resolve(name)).split(path.sep).join('/');
      if (!all.includes(file)) throw new UsageError(`no such test file: ${name}`);
      return file;
    }))];
  } else {
    chosen = all.filter((file) => !(file in leftOut));
  }
  if (!chosen.length) throw new UsageError(`no test file found under ${testDir}`);
  chosen.sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1));
  if (shard) {
    chosen = shardOf(chosen, shard);
    if (!chosen.length) throw new UsageError(`shard ${shard.index}/${shard.count} has no test file`);
  }
  return { pool: chosen.filter((f) => !(f in alone)), alone: chosen.filter((f) => f in alone) };
}

function groupAlive(pid) {
  try { process.kill(-pid, 0); return true; } catch (e) { return false; }
}

function signalGroup(pid, signal) {
  try { process.kill(-pid, signal); } catch (e) { /* already gone */ }
}

// SIGTERM first, so that the tests' EXIT traps run: they restore files, stop
// servers and remove scratch directories. SIGKILL only after the grace period.
function stopGroup(pid, graceSec) {
  return new Promise((resolve) => {
    signalGroup(pid, 'SIGTERM');
    const deadline = Date.now() + graceSec * 1000;
    const poll = setInterval(() => {
      if (groupAlive(pid)) {
        if (Date.now() < deadline) return;
        signalGroup(pid, 'SIGKILL');
      }
      clearInterval(poll);
      resolve();
    }, 50);
  });
}

// A test may leave a folder without write permission. Only real directories are
// changed: chmod follows a symlink, which could lead out of the tree.
function makeWritable(dir) {
  try {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory()) return;
    fs.chmodSync(dir, (stat.mode & 0o7777) | 0o700);
    for (const name of fs.readdirSync(dir)) makeWritable(path.join(dir, name));
  } catch (e) { /* the removal that follows says what is left */ }
}

function removeFolder(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

// Null when `dir` is gone, else why it is not. Never throws. It looks for the
// folder afterwards: on Node 16, rmSync can return without an error and leave it.
function removeTree(dir, remove) {
  const attempt = () => {
    try { remove(dir); } catch (e) { return e.message; }
    return fs.existsSync(dir) ? 'it is still there' : null;
  };
  if (attempt() === null) return null;
  makeWritable(dir);
  return attempt();
}

// CON-368: the environment of one file, with `dir` as its temp folder. tmux
// would otherwise create /tmp/tmux-<uid>. A unix socket path holds about 100
// bytes, so a long temp folder leaves tmux where it was.
function fileEnv(env, dir) {
  const own = { ...env, TMPDIR: dir };
  if (Buffer.byteLength(path.join(dir, `tmux-${process.getuid()}`, 'default')) < 104) own.TMUX_TMPDIR = dir;
  return own;
}

// Starts one file. Returns { done, stop }; done resolves to
// { failure (null when it passed), leftovers, seconds, output }.
function startJob(file, { root, outFile, env, timeoutSec, graceSec }) {
  const started = Date.now();
  const command = file.endsWith('.js') ? [process.execPath, '--test', file] : ['bash', file];
  // One private file for stdout and stderr: a process left behind by the test
  // cannot hold a pipe open and stall the run.
  const fd = fs.openSync(outFile, 'w');
  let child;
  try {
    child = spawn(command[0], command.slice(1), { cwd: root, env, detached: true, stdio: ['ignore', fd, fd] });
  } finally {
    fs.closeSync(fd);
  }
  let stopping = null;
  let reason = null;
  const stop = (why) => {
    if (!stopping && child.pid) {
      reason = why;
      stopping = stopGroup(child.pid, graceSec);
    }
  };
  const timer = setTimeout(() => stop(`timed out after ${timeoutSec}s`), timeoutSec * 1000);
  const ended = new Promise((resolve) => {
    child.on('error', (e) => resolve(`could not be started: ${e.message}`));
    child.on('exit', (code, signal) => {
      if (signal) resolve(`killed by ${signal}`);
      else resolve(code === 0 ? null : `exit ${code}`);
    });
  });
  const done = ended.then(async (status) => {
    clearTimeout(timer);
    let leftovers = false;
    if (!stopping && child.pid && groupAlive(child.pid)) {
      leftovers = true;
      stopping = stopGroup(child.pid, graceSec);
    }
    await stopping;
    return {
      failure: reason || status,
      leftovers,
      seconds: (Date.now() - started) / 1000,
      output: fs.readFileSync(outFile),
    };
  });
  return { done, stop };
}

async function main(argv, {
  root = path.resolve(__dirname, '..'), leftOut = LEFT_OUT, alone = ALONE, graceSec = GRACE_SEC,
  remove = removeFolder,
} = {}) {
  const env = { ...process.env };
  // Inside `node --test`, Node 22 sets this, and an inner `node --test` that
  // inherits it skips its file and exits 0.
  delete env.NODE_TEST_CONTEXT;

  let files; let count; let timeoutSec; let list = false; let shard = null;
  try {
    const names = [];
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--list') list = true;
      else if (argv[i] === '--shard') shard = parseShard(argv[++i]);
      else if (argv[i] === '--root') {
        if (!argv[i + 1]) throw new UsageError('--root needs a directory');
        root = path.resolve(argv[++i]);
        // The two lists name this repository's files.
        leftOut = {};
        alone = {};
      } else if (argv[i].startsWith('-')) throw new UsageError(`unknown option: ${argv[i]}`);
      else names.push(argv[i]);
    }
    files = selectFiles(root, names, leftOut, alone, shard);
    count = jobCount(env);
    timeoutSec = positiveInteger(env, 'TEST_TIMEOUT_SEC', TIMEOUT_SEC);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    console.error(`test runner: ${e.message}`);
    process.exitCode = 2;
    return;
  }

  if (list) {
    for (const file of [...files.pool, ...files.alone].sort()) console.log(file);
    for (const [file, why] of Object.entries(leftOut)) console.error(`left out: ${file} (${why})`);
    return;
  }

  const total = files.pool.length + files.alone.length;
  const part = shard ? ` in shard ${shard.index}/${shard.count}` : '';
  console.log(`test runner: ${total} files${part}, ${count.jobs} at a time (${count.why}), `
    + `${files.alone.length} alone afterwards, ${timeoutSec}s limit per file`);
  for (const [file, why] of Object.entries(leftOut)) console.log(`left out: ${file} (${why})`);

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'concertino-test-run-'));
  const running = new Set();
  const results = [];
  const notRun = [];
  let stoppedBy = null;
  let number = 0;

  const onSignal = (signal) => {
    if (stoppedBy) return;
    stoppedBy = signal;
    for (const job of running) job.stop(`stopped: the runner got ${signal}`);
  };
  const handlers = Object.keys(SIGNALS).map((signal) => [signal, () => onSignal(signal)]);
  for (const [signal, handler] of handlers) process.on(signal, handler);
  // A closed pipe must not leave the detached jobs running.
  const onPipe = () => onSignal('SIGHUP');
  process.stdout.on('error', onPipe);

  const drain = async (queue, jobs) => {
    const worker = async () => {
      while (queue.length) {
        const file = queue.shift();
        if (stoppedBy) { notRun.push(file); continue; }
        const temp = path.join(outDir, `${++number}`);
        const outFile = `${temp}.log`;
        let result;
        let job = null;
        try {
          fs.mkdirSync(temp);
          job = startJob(file, { root, outFile, env: fileEnv(env, temp), timeoutSec, graceSec });
          running.add(job);
          result = { file, ...await job.done };
        } catch (e) {
          result = { file, failure: `could not be run: ${e.message}`, seconds: 0, output: Buffer.alloc(0) };
        }
        running.delete(job);
        const stuck = removeTree(temp, remove);
        if (stuck) {
          const why = `its temp folder ${temp} could not be removed: ${stuck}`;
          result.failure = result.failure ? `${result.failure}; ${why}` : why;
        }
        results.push(result);
        report(result);
      }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
  };

  const started = Date.now();
  let outDirStuck = null;
  try {
    await drain([...files.pool], count.jobs);
    await drain([...files.alone], 1);
  } finally {
    for (const [signal, handler] of handlers) process.removeListener(signal, handler);
    process.stdout.removeListener('error', onPipe);
    outDirStuck = removeTree(outDir, remove);
  }

  const failed = results.filter((r) => r.failure);
  console.log(`\ntest runner: ${results.length - failed.length} of ${total} files passed, `
    + `${failed.length} failed, ${notRun.length} not run, in ${seconds((Date.now() - started) / 1000)}`);
  for (const r of failed) console.log(`  FAILED ${r.file}: ${r.failure} (${seconds(r.seconds)})`);
  for (const file of notRun) console.log(`  NOT RUN ${file}`);
  if (outDirStuck) console.log(`  could not remove the run folder ${outDir}: ${outDirStuck}`);
  if (stoppedBy) process.exitCode = SIGNALS[stoppedBy];
  else if (failed.length || notRun.length || outDirStuck) process.exitCode = 1;
}

function seconds(n) { return `${n.toFixed(1)}s`; }

// One block per file, printed when it ends.
function report({ file, failure, leftovers, seconds: took, output }) {
  process.stdout.write(`\n=== ${file}: ${failure ? `FAILED (${failure})` : 'passed'} in ${seconds(took)}\n`);
  process.stdout.write(output);
  if (output.length && output[output.length - 1] !== 0x0a) process.stdout.write('\n');
  if (leftovers) process.stdout.write(`note: ${file} left processes running; they were stopped\n`);
}

module.exports = { main, jobCount };

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`test runner: ${e.stack || e}`);
    process.exitCode = 1;
  });
}
