#!/usr/bin/env node
'use strict';

// CON-362: `npm test`. Runs every *.test.js and *.test.sh under test/, several
// at a time, one process per file.
//
//   node test/run.js [--list] [--root <dir>] [file...]
//
// Files are chosen by these arguments only, never by an environment variable:
// run-gate.sh reuses a stored pass keyed on the committed tree and the command,
// so an environment filter could turn a partial run into a reused full pass.
//   TEST_JOBS         how many files at a time (default: see jobCount)
//   TEST_TIMEOUT_SEC  time limit per file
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
};

// Rough seconds of the slow files, so that they start first. Only the order
// depends on this: a missing or stale entry changes nothing else.
const HINTS = {
  'test/scripts/merge-stack.test.sh': 200,
  'test/scripts/stack-review-reservations.test.sh': 190,
  'test/scripts/stack-review-conditions.test.sh': 180,
  'test/scripts/stack-review-landing.test.sh': 180,
  'test/scripts/stack-rule.test.sh': 160,
  'test/scripts/stack-review-races.test.sh': 140,
  'test/scripts/start-servers-freshness.test.sh': 110,
  'test/scripts/stack.test.sh': 75,
  'test/scripts/cleanup.test.sh': 60,
  'test/scripts/watchdog.test.sh': 55,
  'test/scripts/escalation-loop.test.sh': 50,
};

const TIMEOUT_SEC = 900;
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

// The files to run, in start order: { pool, alone }.
function selectFiles(root, names, leftOut, alone) {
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
  const hint = (file) => HINTS[file] || 0;
  chosen.sort((a, b) => hint(b) - hint(a) || (a < b ? -1 : 1));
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
} = {}) {
  const env = { ...process.env };
  // Inside `node --test`, Node 22 sets this, and an inner `node --test` that
  // inherits it skips its file and exits 0.
  delete env.NODE_TEST_CONTEXT;

  let files; let count; let timeoutSec; let list = false;
  try {
    const names = [];
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--list') list = true;
      else if (argv[i] === '--root') {
        if (!argv[i + 1]) throw new UsageError('--root needs a directory');
        root = path.resolve(argv[++i]);
        // The two lists name this repository's files.
        leftOut = {};
        alone = {};
      } else if (argv[i].startsWith('-')) throw new UsageError(`unknown option: ${argv[i]}`);
      else names.push(argv[i]);
    }
    files = selectFiles(root, names, leftOut, alone);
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
  console.log(`test runner: ${total} files, ${count.jobs} at a time (${count.why}), `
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
        const outFile = path.join(outDir, `${++number}.log`);
        let result;
        let job = null;
        try {
          job = startJob(file, { root, outFile, env, timeoutSec, graceSec });
          running.add(job);
          result = { file, ...await job.done };
        } catch (e) {
          result = { file, failure: `could not be run: ${e.message}`, seconds: 0, output: Buffer.alloc(0) };
        }
        running.delete(job);
        results.push(result);
        report(result);
      }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
  };

  const started = Date.now();
  try {
    await drain([...files.pool], count.jobs);
    await drain([...files.alone], 1);
  } finally {
    for (const [signal, handler] of handlers) process.removeListener(signal, handler);
    process.stdout.removeListener('error', onPipe);
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  const failed = results.filter((r) => r.failure);
  console.log(`\ntest runner: ${results.length - failed.length} of ${total} files passed, `
    + `${failed.length} failed, ${notRun.length} not run, in ${seconds((Date.now() - started) / 1000)}`);
  for (const r of failed) console.log(`  FAILED ${r.file}: ${r.failure} (${seconds(r.seconds)})`);
  for (const file of notRun) console.log(`  NOT RUN ${file}`);
  if (stoppedBy) process.exitCode = SIGNALS[stoppedBy];
  else if (failed.length || notRun.length) process.exitCode = 1;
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
