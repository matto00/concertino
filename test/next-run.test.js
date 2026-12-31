'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { gather } = require('../lib/next/facts');
const { decide } = require('../lib/next/decide');
const { check } = require('../lib/next/done');
const { mkTmpDir } = require('./support/tmp');

// CON-331: `next` and `done` on a made-up repository and run log, through git,
// the real gate scripts and the command line.

const CLI = path.join(__dirname, '..', 'bin', 'concertino');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// A project with one run: a worktree with one commit of code over origin/main.
function project() {
  const base = fs.realpathSync(mkTmpDir('next-run-'));
  const root = path.join(base, 'project');
  fs.mkdirSync(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  git(root, 'add', 'a.txt');
  git(root, 'commit', '-q', '-m', 'first');
  git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const worktree = path.join(base, 'worktree');
  git(root, 'worktree', 'add', '-q', '-b', 'work', worktree);
  const runs = path.join(root, '.concertino', 'runs', 'CON-1');
  fs.mkdirSync(runs, { recursive: true });
  fs.writeFileSync(path.join(runs, 'report.md'), 'stand-in\n');
  // The project's rendered budgets; the other scripts are the package's own.
  const scripts = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(scripts, { recursive: true });
  const speed = { budgets: { executionCycles: 3, skepticFinalRounds: 2 }, secondFinalGateSkeptic: false, models: {} };
  fs.writeFileSync(path.join(scripts, 'resolve-speed.sh'), '#!/bin/sh\necho \'' + JSON.stringify(speed) + '\'\n', { mode: 0o755 });
  const p = { base, root, worktree, runs, report: path.join(runs, 'report.md'), events: [] };
  record(p, { kind: 'run.start', worktree, branch: 'work', speed: 'default', harness: 'claude-code' });
  record(p, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', head_sha: head(p), ref: p.report, clean: true });
  return p;
}

const head = (p) => git(p.worktree, 'rev-parse', 'HEAD');

function record(p, ...events) {
  for (const e of events) p.events.push(Object.assign({ t: (p.events.length + 1) * 1000000 }, e));
  fs.writeFileSync(path.join(p.runs, 'events.jsonl'), p.events.map((e) => JSON.stringify(e)).join('\n') + '\n');
}

function commit(p, name) {
  fs.writeFileSync(path.join(p.worktree, name), name + '\n');
  git(p.worktree, 'add', name);
  git(p.worktree, 'commit', '-q', '-m', name);
}

const ran = (p, agent) => record(p,
  Object.assign({ kind: 'agent.spawn', agent, agent_id: agent + '-1' }, agent === 'skeptic' ? { gate: 'final' } : {}),
  { kind: 'agent.return', role: 'orchestrator', agent, agent_id: agent + '-1', outcome: 'finished' });
const review = (p, role, verdict, over) => record(p, Object.assign(
  { kind: 'verdict', role, verdict, head_sha: head(p), ref: p.report, clean: true }, role === 'skeptic' ? { gate: 'final' } : {}, over));

const next = (p) => decide(gather(p.root, 'CON-1'));
const done = (p, id) => check(gather(p.root, 'CON-1'), id);

test('a run from the first executor to finished, each step checked by done', () => {
  const p = project();
  const build = next(p);
  assert.deepStrictEqual([build.action, build.role], ['spawn', 'executor'], build.why);
  assert.strictEqual(done(p, build.id).done, false);
  ran(p, 'executor');
  assert.ok(done(p, build.id).missing.includes('a new commit'));
  commit(p, 'b.txt');
  assert.strictEqual(done(p, build.id).done, true, done(p, build.id).missing.join(', '));

  const evaluate = next(p);
  assert.deepStrictEqual([evaluate.action, evaluate.role], ['spawn', 'evaluator'], evaluate.why);
  ran(p, 'evaluator');
  assert.strictEqual(done(p, evaluate.id).done, false);
  review(p, 'evaluator', 'PASS');
  assert.strictEqual(done(p, evaluate.id).done, true, done(p, evaluate.id).missing.join(', '));

  const confirm = next(p);
  assert.deepStrictEqual([confirm.action, confirm.role, confirm.gate], ['spawn', 'skeptic', 'final'], confirm.why);
  ran(p, 'skeptic');
  review(p, 'skeptic', 'CONFIRM');
  assert.strictEqual(done(p, confirm.id).done, true);
  const end = next(p);
  assert.strictEqual(end.action, 'finished', end.why);
  assert.strictEqual(done(p, end.id).done, true);
});

test('the same record gives the same answer, and nothing is written', () => {
  const p = project();
  commit(p, 'b.txt');
  const before = [git(p.worktree, 'status', '--porcelain'), head(p), fs.readdirSync(p.runs).join()];
  assert.deepStrictEqual(next(p), next(p));
  assert.deepStrictEqual([git(p.worktree, 'status', '--porcelain'), head(p), fs.readdirSync(p.runs).join()], before);
});

test('a pass on older code is stale: the evaluator runs again', () => {
  const p = project();
  commit(p, 'b.txt');
  ran(p, 'executor');
  ran(p, 'evaluator');
  review(p, 'evaluator', 'PASS');
  assert.strictEqual(next(p).role, 'skeptic');
  commit(p, 'c.txt');
  const action = next(p);
  assert.deepStrictEqual([action.action, action.role], ['resume', 'evaluator'], action.why);
});

test('a missing worktree and a gate script that did not run are problems', () => {
  const p = project();
  commit(p, 'b.txt');
  ran(p, 'evaluator');
  review(p, 'evaluator', 'PASS');
  const scripts = path.join(p.root, 'scripts', 'concertino');
  fs.writeFileSync(path.join(scripts, 'check-gate-verdicts.sh'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
  const broken = next(p);
  assert.deepStrictEqual([broken.action, broken.why], ['raise', 'check-gate-verdicts.sh did not run']);
  fs.rmSync(p.worktree, { recursive: true, force: true });
  assert.match(next(p).why, /worktree is missing/);
});

const cli = (p, ...args) => spawnSync(process.execPath, [CLI, ...args, '--out=' + p.root], { encoding: 'utf8' });

test('command: next prints the action, done says what is missing, with their exit statuses', () => {
  const p = project();
  const first = cli(p, 'next', 'con-1', '--json');
  assert.strictEqual(first.status, 0, first.stderr);
  const action = JSON.parse(first.stdout);
  assert.strictEqual(action.role, 'executor');
  assert.match(cli(p, 'next', 'CON-1').stdout, /CON-1: spawn executor evaluator\n {2}why /);

  const missing = cli(p, 'done', 'CON-1', action.id, '--json');
  assert.strictEqual(missing.status, 3, missing.stderr);
  assert.strictEqual(JSON.parse(missing.stdout).done, false);
  commit(p, 'b.txt');
  ran(p, 'executor');
  const after = cli(p, 'done', 'CON-1', action.id);
  assert.strictEqual(after.status, 0, after.stdout + after.stderr);
  assert.strictEqual(after.stdout, 'CON-1: done\n');
});

test('command: a part not covered exits 3, a usage error 1', () => {
  const p = project();
  const none = cli(p, 'next', 'CON-2');
  assert.strictEqual(none.status, 3, none.stderr);
  assert.match(none.stdout, /setup is not covered/);
  for (const args of [['next'], ['next', 'CON-1', '--all'], ['done', 'CON-1']]) {
    const bad = cli(p, ...args);
    assert.strictEqual(bad.status, 1, args.join(' '));
    assert.match(bad.stderr, /usage: concertino|unknown option/);
  }
  assert.match(cli(p, 'next', '--help').stdout, /concertino next/);
  assert.match(cli(p, 'done', '-h').stdout, /concertino done/);
});
