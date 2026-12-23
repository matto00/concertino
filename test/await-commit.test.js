'use strict';
// CON-225: Delivery's commit wait. Real git repos with real hooks. Nothing is
// killed: every launched commit is awaited before its test ends.
//
// SAFETY: nothing here touches this repo's own .claude/, .codex/ or .opencode/.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const REPO = path.resolve(__dirname, '..');
const SCRIPT = path.join(REPO, 'core', 'scripts', 'await-commit.sh');

// A git hook exports GIT_DIR and friends, which would aim these at the real repo.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
Object.assign(ENV, {
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
});

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' }).trim();
}

// A repo with one commit, a staged change, and optionally a pre-commit hook.
function repo(hook) {
  const dir = mkTmpDir('await-commit-repo-');
  git(dir, 'init', '-q');
  git(dir, 'config', 'core.hooksPath', '.git/hooks');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'base');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', 'a.txt');
  if (hook) {
    const file = path.join(dir, '.git', 'hooks', 'pre-commit');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\n${hook}\n`, { mode: 0o755 });
  }
  return dir;
}

function run(args, env) {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    env: { ...ENV, TMPDIR: mkTmpDir('await-commit-state-'), ...env }, encoding: 'utf8',
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

function start(dir) {
  const r = run(['start', dir]);
  assert.strictEqual(r.status, 0, r.out);
  return /^READY state=(.+)$/m.exec(r.out)[1];
}

const wait = (state, seconds, env) => run(['wait', state, String(seconds)], env);

// The launch line of the orchestrator's Delivery text. Resolves when it ends.
function launch(dir, state, command = 'git commit -q -m change') {
  const child = spawn('bash', ['-c', `${command} > '${state}/log' 2>&1; echo $? > '${state}/status'`],
    { cwd: dir, env: ENV, stdio: 'ignore' });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', resolve);
  });
}

test('a hook slower than one wait call: PENDING, then READY once HEAD moved', async () => {
  const dir = repo('sleep 4');
  const state = start(dir);
  const done = launch(dir, state);
  const first = wait(state, 1);
  assert.strictEqual(first.status, 3, first.out);
  assert.match(first.out, /^PENDING /);
  await done;
  const second = wait(state, 30);
  assert.strictEqual(second.status, 0, second.out);
  assert.match(second.out, /^READY HEAD moved /);
});

test('a failing hook: FAIL naming the exit status and showing the hook output', async () => {
  const dir = repo('echo lint-says-no; exit 1');
  const before = git(dir, 'rev-parse', 'HEAD');
  const state = start(dir);
  await launch(dir, state);
  const r = wait(state, 30);
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /^FAIL the commit command exited with status 1$/m);
  assert.match(r.out, /lint-says-no/);
  assert.strictEqual(git(dir, 'rev-parse', 'HEAD'), before);
});

test('status 0 with HEAD unmoved: FAIL, whatever sentinels exist', async () => {
  const dir = repo();
  const state = start(dir);
  assert.ok(fs.existsSync(path.join(dir, '.git', 'COMMIT_EDITMSG')));
  await launch(dir, state, 'true');
  const r = wait(state, 30);
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /HEAD did not move/);
});

test('non-zero status with HEAD moved: FAIL', async () => {
  const dir = repo();
  const state = start(dir);
  await launch(dir, state, 'git commit -q -m change && false');
  const r = wait(state, 30);
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /exited with status 1/);
});

test('HEAD moved mid-command with no status yet: PENDING', () => {
  const dir = repo();
  git(dir, 'commit', '-q', '-m', 'change');
  const state = start(dir);
  // squash-branch.sh resets to the merge-base before it commits.
  git(dir, 'reset', '-q', '--soft', 'HEAD~1');
  const r = wait(state, 0);
  assert.strictEqual(r.status, 3, r.out);
});

test('an earlier attempt\'s status is not reused', async () => {
  const dir = repo();
  const earlier = start(dir);
  await launch(dir, earlier);
  assert.strictEqual(wait(earlier, 30).status, 0);
  const next = start(dir);
  assert.notStrictEqual(next, earlier);
  const r = wait(next, 0);
  assert.strictEqual(r.status, 3, r.out);
});

test('no status past the total bound: FAIL as blocked, for a missing or an empty file', () => {
  const state = start(repo());
  const env = { AWAIT_COMMIT_MAX_TOTAL_SEC: '0' };
  for (const prepare of [() => {}, () => fs.writeFileSync(path.join(state, 'status'), '')]) {
    prepare();
    const r = wait(state, 30, env);
    assert.strictEqual(r.status, 1, r.out);
    assert.match(r.out, /blocked: no exit status/);
  }
});

test('one wait call does not outlast the total bound', () => {
  const state = start(repo());
  const began = Date.now();
  const r = wait(state, 600, { AWAIT_COMMIT_MAX_TOTAL_SEC: '2' });
  assert.strictEqual(r.status, 1, r.out);
  assert.ok(Date.now() - began < 30000, `took ${Date.now() - began}ms`);
});

test('a status that exists is judged after the total bound', async () => {
  const dir = repo();
  const state = start(dir);
  await launch(dir, state);
  const r = wait(state, 30, { AWAIT_COMMIT_MAX_TOTAL_SEC: '0' });
  assert.strictEqual(r.status, 0, r.out);
});

test('usage errors, unreadable state and a junk status exit 2', () => {
  const state = start(repo());
  fs.writeFileSync(path.join(state, 'status'), 'oops\n');
  for (const args of [
    [], ['wait', state], ['wait', state, 'soon'], ['wait', path.join(state, 'absent'), '1'],
    ['start', path.join(state, 'absent')], ['wait', state, '1'],
  ]) {
    const r = run(args);
    assert.strictEqual(r.status, 2, `${args.join(' ')}: ${r.out}`);
    assert.match(r.out, /^FAIL /);
  }
});

test('every harness renders the Delivery commit wait and its two rules', () => {
  const out = mkTmpDir('await-commit-sync-');
  const config = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  config.harnesses = ['claude-code', 'codex', 'opencode'];
  const file = path.join(out, 'concertino.config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  execFileSync(process.execPath, [path.join(REPO, 'bin', 'concertino'), 'sync', `--out=${out}`, `--config=${file}`],
    { env: ENV, stdio: 'pipe' });

  const docs = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (full.endsWith('.md') && full.includes('orchestrator')) docs.push(full);
    }
  })(out);
  const rendered = docs
    .map((f) => ({ f: path.relative(out, f), text: fs.readFileSync(f, 'utf8').replace(/\s+/g, ' ') }))
    .filter((d) => d.text.includes('## Phase 3: Delivery'));
  for (const root of ['.claude/', '.codex/', '.opencode/']) {
    assert.ok(rendered.some((d) => d.f.startsWith(root)), `no orchestrator doc under ${root}: ${docs.join(' ')}`);
  }
  for (const { f, text } of rendered) {
    for (const wanted of [
      'scripts/concertino/await-commit.sh start "$WORKTREE_PATH"',
      'scripts/concertino/await-commit.sh wait <STATE_DIR> 540',
      '<commit command> > <STATE_DIR>/log 2>&1; echo $? > <STATE_DIR>/status',
      'Ending your turn while a commit or a CI poll is outstanding is a stall',
      'Never run a Delivery commit again as a recovery',
      'For Delivery commits this overrides the "Long commands" bullet that allows running a killed or result-less command again',
    ]) {
      assert.ok(text.includes(wanted), `${f} lacks: ${wanted}`);
    }
  }
  assert.ok(fs.existsSync(path.join(out, 'scripts', 'concertino', 'await-commit.sh')));
});
