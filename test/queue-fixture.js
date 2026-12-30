'use strict';

// Temporary projects for the queue tests (CON-333). Never a real checkout.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, execFileSync, spawnSync } = require('node:child_process');

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');
const HOUR = 60 * 60 * 1000;

function cleanEnv() {
  const env = Object.assign({}, process.env);
  // LINEAR_API_KEY: no test may reach the real tracker.
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'CLAUDE_CODE_SESSION_ID', 'LINEAR_API_KEY']) delete env[k];
  return env;
}

function git(root, args, at) {
  const env = cleanEnv();
  if (at != null) env.GIT_AUTHOR_DATE = env.GIT_COMMITTER_DATE = Math.floor(at / 1000) + ' +0000';
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, env, stdio: 'pipe' });
}

const commit = (root, subject, at) => git(root, ['commit', '-q', '--allow-empty', '-m', subject], at);

function project({ repo = true } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'concertino-queue-')));
  if (repo) {
    git(root, ['init', '-q']);
    git(root, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    commit(root, 'start', Date.now() - 100 * HOUR);
  }
  // CON-336: local tickets are claimed by `next` without the readiness check.
  fs.writeFileSync(path.join(root, 'concertino.config.json'), JSON.stringify({ ticketProvider: { kind: 'local' } }));
  return root;
}

// Appends events to a run log; an event without `t` gets the current time.
function events(root, ticket, ...list) {
  const dir = path.join(root, '.concertino', 'runs', ticket);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'events.jsonl'),
    list.map((e) => JSON.stringify(Object.assign({ t: Date.now(), ticket }, e)) + '\n').join(''));
}

const argvOf = (root, args) => [BIN, 'queue', ...args, '--out', root];

function queue(root, ...args) {
  const r = spawnSync(process.execPath, argvOf(root, args), { encoding: 'utf8', env: cleanEnv() });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

function queueAsync(root, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, argvOf(root, args), { encoding: 'utf8', env: cleanEnv() },
      (error, out, err) => resolve({ status: error ? error.code : 0, out, err }));
  });
}

// Runs a queue command that must succeed.
function ok(root, ...args) {
  const r = queue(root, ...args);
  if (r.status !== 0) throw new Error('queue ' + args.join(' ') + ' exited ' + r.status + ': ' + r.err + r.out);
  return r.out;
}

const show = (root) => JSON.parse(ok(root, '--json'));
const entry = (root, ticket) => show(root).entries.find((e) => e.ticket === ticket);
const queueFile = (root) => path.join(root, '.concertino', 'queue.json');
const readFile = (root) => JSON.parse(fs.readFileSync(queueFile(root), 'utf8'));
const writeFile = (root, value) => fs.writeFileSync(queueFile(root), typeof value === 'string' ? value : JSON.stringify(value));
const add = (root, ticket, ...rest) => ok(root, 'add', ticket, '--why', 'because ' + ticket, ...rest);

module.exports = {
  BIN, HOUR, git, commit, project, events, queue, queueAsync, ok, show, entry, queueFile, readFile, writeFile, add, cleanEnv,
};
