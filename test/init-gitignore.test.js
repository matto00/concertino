'use strict';
// CON-233: `init` ignores Concertino working state in the consuming project,
// and `doctor` reports a project that does not. Scratch directories only.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');
const { ensureGitignore } = require('../lib/cli/gitignore');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'concertino');

// A minimal environment: no user-level git excludes, no run state leaking in.
const HOME = mkTmpDir('con233-home-');
const ENV = {
  PATH: process.env.PATH,
  HOME,
  XDG_CONFIG_HOME: path.join(HOME, '.config'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  CLAUDECODE: '1',
  // CON-335: doctor reads this fixture, never the real Claude Code config.
  CLAUDE_CONFIG_DIR: require('./support/claude-config').writeClaudeConfig(HOME),
};

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@t.test', '-c', 'user.name=t', ...args], { cwd, env: ENV, encoding: 'utf8' });
const ignored = (cwd, p) => {
  const r = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', p], { cwd, env: ENV });
  assert.ok(r.status === 0 || r.status === 1, 'check-ignore failed for ' + p);
  return r.status === 0;
};
const read = (dir) => fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');

function scratch(gitignore, { repo = true } = {}) {
  const dir = mkTmpDir('con233-');
  if (repo) git(dir, 'init', '-q', '-b', 'main');
  if (gitignore !== undefined) fs.writeFileSync(path.join(dir, '.gitignore'), gitignore);
  return dir;
}

function cli(dir, ...args) {
  return spawnSync(process.execPath, [BIN, ...args, '--out=' + dir], { cwd: dir, env: ENV, encoding: 'utf8' });
}

function writeConfig(dir) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
  delete cfg.$schema;
  cfg.worktree.envFiles = [];
  cfg.worktree.hooks = [];
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg, null, 2) + '\n');
}

function init(dir) {
  const r = cli(dir, 'init', '--yes', '--no-spec-setup');
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  return r.stdout;
}

const CONFIG_DERIVED = [
  'concertino.config.json',
  'scripts/concertino/.concertino.env',
  'scripts/concertino/speeds.json',
  'scripts/concertino/gates.json',
  'scripts/concertino/follow-up-policy.json',
  'scripts/concertino/.instrumentation-manifest.json',
];
const STATE = ['.concertino/cache/x.json', '.concertino/runs/T-1/events.jsonl', '.concertino/worktrees/a/b'];

test('fresh project: ignores working state and config-derived files, no rendered file', () => {
  const dir = scratch();
  assert.match(init(dir), /added.*to \.gitignore/);
  for (const p of [...STATE, ...CONFIG_DERIVED]) assert.ok(ignored(dir, p), p + ' should be ignored');
  for (const p of [
    '.concertino/roles/executor.md',
    'scripts/concertino/emit-event.sh',
    'scripts/concertino/lib/assert.cjs',
    '.claude/agents/concertino-executor.md',
    '.claude/commands/concertino-deliver.md',
    '.claude/settings.json',
  ]) assert.ok(!ignored(dir, p), p + ' should not be ignored');
});

test('a re-run leaves .gitignore byte-identical', () => {
  const dir = scratch('node_modules/\n');
  init(dir);
  const first = fs.readFileSync(path.join(dir, '.gitignore'));
  assert.match(init(dir), /\.gitignore needs no additions/);
  assert.ok(first.equals(fs.readFileSync(path.join(dir, '.gitignore'))));
});

test('a line removed from the block stays removed', () => {
  const dir = scratch();
  ensureGitignore(dir);
  fs.writeFileSync(path.join(dir, '.gitignore'), read(dir).replace('/concertino.config.json\n', ''));
  const edited = read(dir);
  assert.deepStrictEqual(ensureGitignore(dir), []);
  assert.strictEqual(read(dir), edited);
});

test('covered patterns are not duplicated and existing bytes are kept', () => {
  const before = 'node_modules/\n.concertino/\nconcertino.config.json';
  const dir = scratch(before);
  const added = ensureGitignore(dir);
  assert.deepStrictEqual(added, CONFIG_DERIVED.slice(1).map((p) => '/' + p));
  assert.ok(read(dir).startsWith(before + '\n\n# >>> concertino >>>\n'));
});

test('a fully covering file gains nothing', () => {
  const before = '/.concertino/*\n/concertino.config.json\nscripts/\n';
  const dir = scratch(before);
  assert.deepStrictEqual(ensureGitignore(dir), []);
  assert.strictEqual(read(dir), before);
});

test('a pattern re-included by name is not added', () => {
  const dir = scratch('!concertino.config.json\n!.concertino/**\n');
  const added = ensureGitignore(dir);
  assert.deepStrictEqual(added, CONFIG_DERIVED.slice(1).map((p) => '/' + p));
  assert.ok(!ignored(dir, 'concertino.config.json'));
});

test('CRLF files get a CRLF block', () => {
  const dir = scratch('node_modules/\r\n.concertino/\r\n');
  const added = ensureGitignore(dir);
  assert.ok(!added.includes('/.concertino/*'));
  assert.ok(!/(^|[^\r])\n/.test(read(dir)), 'every newline is CRLF');
  assert.ok(ignored(dir, 'concertino.config.json'));
});

test('a root-anchored roles line says nothing about .concertino/roles', () => {
  const dir = scratch('/roles/\n');
  assert.ok(ensureGitignore(dir).includes('!/.concertino/roles/'));
  assert.ok(!ignored(dir, '.concertino/roles/executor.md'));
});

test('an ignored roles directory stays ignored', () => {
  for (const line of [
    '.concertino/roles/', '/.concertino/roles',
    'roles', 'roles/', '**/roles', '**/roles/', '*/roles/', '**/.concertino/roles/',
  ]) {
    const dir = scratch(line + '\n');
    const added = ensureGitignore(dir);
    assert.ok(added.includes('/.concertino/*'));
    assert.ok(!added.includes('!/.concertino/roles/'));
    assert.ok(ignored(dir, '.concertino/roles/executor.md'), line);
  }
});

test('an earlier roles re-include still holds after the block', () => {
  const dir = scratch('!.concertino/roles/\n');
  ensureGitignore(dir);
  assert.ok(!ignored(dir, '.concertino/roles/executor.md'));
});

test('a re-included parent directory does not count as covering', () => {
  const dir = scratch('/scripts/*\n!/scripts/concertino/\n');
  ensureGitignore(dir);
  for (const p of CONFIG_DERIVED) assert.ok(ignored(dir, p), p);
  assert.ok(!ignored(dir, 'scripts/concertino/emit-event.sh'));
});

test('the documented setup (b) block only lacks the config line', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'config-reference.md'), 'utf8');
  const block = doc.match(/^```gitignore\n([\s\S]*?)^```$/m)[1];
  const dir = scratch(block);
  assert.deepStrictEqual(ensureGitignore(dir), ['/concertino.config.json']);
  assert.ok(!ignored(dir, '.concertino/roles/executor.md'));
});

test("this repository's own .gitignore gains nothing", () => {
  const own = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  const dir = scratch(own);
  assert.deepStrictEqual(ensureGitignore(dir), []);
  assert.strictEqual(read(dir), own);
});

test('works before `git init`, creating the file', () => {
  const dir = scratch(undefined, { repo: false });
  init(dir);
  assert.match(read(dir), /^# >>> concertino >>>\n/);
});

test('an unusable .gitignore warns and init continues', () => {
  const dir = scratch();
  fs.mkdirSync(path.join(dir, '.gitignore'));
  assert.match(init(dir), /could not update \.gitignore/);
  assert.ok(fs.existsSync(path.join(dir, 'scripts', 'concertino', '.concertino.env')));
});

test('doctor warns on exposed working state, with an unchanged exit status', () => {
  const dir = scratch();
  writeConfig(dir);
  const exposed = cli(dir, 'doctor');
  assert.match(exposed.stdout, /git does not ignore \.concertino\/cache\/, \.concertino\/runs\/, \.concertino\/worktrees\//);

  ensureGitignore(dir);
  const covered = cli(dir, 'doctor');
  assert.match(covered.stdout, /working state is ignored/);
  assert.doesNotMatch(covered.stdout, /git does not ignore/);
  assert.strictEqual(exposed.status, covered.status);
});

test('doctor names only the exposed directories', () => {
  const dir = scratch('.concertino/cache/\n');
  const r = cli(dir, 'doctor');
  assert.match(r.stdout, /git does not ignore \.concertino\/runs\/, \.concertino\/worktrees\/, \.concertino\/queue\.json, \.concertino\/queue-log\.jsonl /);
});

test('doctor says nothing outside a git repository', () => {
  const dir = scratch(undefined, { repo: false });
  const r = cli(dir, 'doctor');
  assert.match(r.stdout, /concertino doctor/);
  assert.doesNotMatch(r.stdout, /Working state|git does not ignore|working state is ignored/);
});

test('a committed render still sets up lanes, with the ignored files copied in', () => {
  const dir = scratch();
  writeConfig(dir);
  init(dir);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'render');
  const tracked = git(dir, 'ls-files').split('\n');
  assert.ok(tracked.includes('scripts/concertino/setup-worktree.sh'));
  assert.ok(!tracked.includes('concertino.config.json'));
  assert.ok(!tracked.some((p) => p.startsWith('.concertino/')));

  const r = spawnSync(path.join(dir, 'scripts', 'concertino', 'setup-worktree.sh'), ['TEST-1', 'feat/test-1'], { cwd: dir, env: ENV, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);

  const wt = path.join(dir, '.concertino', 'worktrees', 'feat', 'test-1');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'concertino', '.instrumentation-manifest.json'), 'utf8'));
  const copied = manifest.rendered.filter((p) => !tracked.includes(p));
  assert.ok(copied.some((p) => p.startsWith('.concertino/laws/')), 'some rendered files are ignored');
  for (const p of copied) assert.ok(fs.existsSync(path.join(wt, p)), p + ' missing from the worktree');
  // Existence only: these are config-derived files.
  for (const p of ['scripts/concertino/.concertino.env', 'scripts/concertino/speeds.json', 'scripts/concertino/gates.json']) {
    assert.ok(fs.existsSync(path.join(wt, p)), p + ' missing from the worktree');
  }
  assert.strictEqual(git(wt, 'status', '--porcelain'), '');
});
