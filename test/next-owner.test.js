'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { gather } = require('../lib/next/facts');
const { decide } = require('../lib/next/decide');
const { mkTmpDir } = require('./support/tmp');
const { answerForm } = require('./support/verified-answer');

// CON-339: what `next` does with the owner's answer to a refused gate, on a
// made-up repository, run log and transcript, through git and the gate scripts.

const CONFIG = fs.realpathSync(mkTmpDir('next-owner-claude-'));
process.env.CLAUDE_CONFIG_DIR = CONFIG;

const EVALUATOR = ['proceed-past-evaluation', 'extend-evaluator-gate', 'halt'];
const FINAL = ['proceed-to-delivery', 'extend-final-gate', 'halt'];
const SPLIT = ['proceed-to-delivery', 'rework-after-split', 'halt'];
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function project(secondReview) {
  const base = fs.realpathSync(mkTmpDir('next-owner-'));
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
  const scripts = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(scripts, { recursive: true });
  const speed = { budgets: { executionCycles: 1, skepticFinalRounds: 1 }, secondFinalGateSkeptic: !!secondReview, models: {} };
  fs.writeFileSync(path.join(scripts, 'resolve-speed.sh'), '#!/bin/sh\necho \'' + JSON.stringify(speed) + '\'\n', { mode: 0o755 });
  const p = { root, worktree, log: path.join(runs, 'events.jsonl'), report: path.join(runs, 'report.md') };
  record(p, { kind: 'run.start', worktree, branch: 'work', speed: 'default', harness: 'claude-code' });
  record(p, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', head_sha: head(p), ref: p.report, clean: true });
  commit(p, 'b.txt');
  return p;
}

const head = (p) => git(p.worktree, 'rev-parse', 'HEAD');
const events = (p) => (fs.existsSync(p.log) ? fs.readFileSync(p.log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

function record(p, ...list) {
  let n = events(p).length;
  for (const e of list) fs.appendFileSync(p.log, JSON.stringify(Object.assign({ t: (++n) * 1000000 }, e)) + '\n');
}

function commit(p, name) {
  fs.mkdirSync(path.dirname(path.join(p.worktree, name)), { recursive: true });
  fs.writeFileSync(path.join(p.worktree, name), name + '\n');
  git(p.worktree, 'add', name);
  git(p.worktree, 'commit', '-q', '-m', name);
}

const ran = (p, agent) => record(p,
  Object.assign({ kind: 'agent.spawn', agent, agent_id: agent + '-1' }, agent === 'skeptic' ? { gate: 'final' } : {}),
  { kind: 'agent.return', role: 'orchestrator', agent, agent_id: agent + '-1', outcome: 'finished' });
const review = (p, role, verdict) => record(p, Object.assign(
  { kind: 'verdict', role, verdict, head_sha: head(p), ref: p.report, clean: true }, role === 'skeptic' ? { gate: 'final' } : {}));
// The executor ran, then the evaluator said `verdict`.
function evaluated(p, verdict) {
  ran(p, 'executor');
  ran(p, 'evaluator');
  review(p, 'evaluator', verdict);
}
function reviewed(p, verdict) {
  ran(p, 'skeptic');
  review(p, 'skeptic', verdict);
}

// The owner's verified answer, and the log entry closed as the role closes it.
function owner(p, options, over) {
  const made = answerForm(p.root, 'CON-1', Object.assign({ options, choose: options[0], config: CONFIG }, over));
  record(p, { kind: 'escalation.answered', escalation_id: made.id, answer: options[0], answer_source: 'human' });
  return made;
}

// The same question answered without a form.
function typed(p, options) {
  const id = 'CON-1-' + Date.now() + '-ab';
  record(p, { kind: 'escalation.raised', role: 'orchestrator', escalation_id: id, options: options.join(',') },
    { kind: 'escalation.answered', escalation_id: id, answer: options[0], answer_source: 'human' });
}

const next = (p) => decide(gather(p.root, 'CON-1'));
const is = (p, expected, why) => {
  const got = next(p);
  assert.strictEqual([got.action, got.role, got.gate].filter(Boolean).join(' '), expected, got.why);
  if (why) assert.match(got.why, why);
  return got;
};

test('a spent evaluator budget asks with the option that passes', () => {
  const p = project();
  evaluated(p, 'FAIL');
  assert.deepStrictEqual(is(p, 'raise evaluator').inputs.options, EVALUATOR);
  typed(p, EVALUATOR);
  is(p, 'raise evaluator');
});

test('a verified evaluator override goes on to the final review, not back to the executor', () => {
  const p = project();
  evaluated(p, 'FAIL');
  owner(p, EVALUATOR);
  is(p, 'spawn skeptic final');
  // Nor after an executor that changed nothing.
  ran(p, 'executor');
  is(p, 'spawn skeptic final');
  reviewed(p, 'CONFIRM');
  is(p, 'finished');
});

test('an evaluator override that no longer covers HEAD asks for the evaluator again', () => {
  for (const change of [(p) => commit(p, 'c.txt'), (p) => commit(p, 'openspec/specs/x/spec.md')]) {
    const p = project();
    evaluated(p, 'FAIL');
    owner(p, EVALUATOR);
    change(p);
    is(p, 'resume evaluator evaluator');
  }
});

test('a verified final override finishes the run; a typed answer does not', () => {
  const p = project();
  evaluated(p, 'PASS');
  reviewed(p, 'REFUTE');
  typed(p, FINAL);
  is(p, 'raise final');
  owner(p, FINAL);
  is(p, 'finished');
});

test('a final override that does not cover HEAD asks for the review again, and only that', () => {
  // Code changed after the answer.
  const changed = project();
  evaluated(changed, 'PASS');
  reviewed(changed, 'REFUTE');
  owner(changed, FINAL);
  commit(changed, 'c.txt');
  is(changed, 'resume evaluator evaluator');
  // Reviewed material outside the code changed: the gate script calls it stale.
  const spec = project();
  evaluated(spec, 'PASS');
  reviewed(spec, 'REFUTE');
  owner(spec, FINAL);
  commit(spec, 'openspec/specs/x/spec.md');
  const action = next(spec);
  assert.notStrictEqual(action.action, 'finished', action.why);
  assert.ok(['evaluator', 'skeptic'].includes(action.role), action.why);
  // The answer was about other code than HEAD.
  const other = project();
  evaluated(other, 'PASS');
  reviewed(other, 'REFUTE');
  owner(other, FINAL, { head: git(other.root, 'rev-parse', 'HEAD') });
  is(other, 'spawn skeptic final', /does not cover HEAD/);
  // The new review's refusal is asked about again, and that answer counts.
  reviewed(other, 'REFUTE');
  is(other, 'raise final');
  owner(other, FINAL);
  is(other, 'finished');
});

test('a gate the project\'s script did not compare is never taken as covered', () => {
  for (const [name, options, role] of [['evaluator', EVALUATOR, 'FAIL'], ['final', FINAL, 'REFUTE']]) {
    const p = project();
    // The project's own copy of the scripts, whose policy words the options
    // differently: it judges the gate refused where this package clears it.
    const scripts = path.join(p.root, 'scripts', 'concertino');
    const stub = fs.readFileSync(path.join(scripts, 'resolve-speed.sh'), 'utf8');
    fs.cpSync(path.join(__dirname, '..', 'core', 'scripts'), scripts, { recursive: true });
    fs.writeFileSync(path.join(scripts, 'resolve-speed.sh'), stub);
    const file = path.join(scripts, 'lib', 'answer-policy.json');
    const policy = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const token of Object.values(policy.gatePassing)) token.description = 'Other words.';
    fs.writeFileSync(file, JSON.stringify(policy));
    if (name === 'evaluator') evaluated(p, role);
    else {
      evaluated(p, 'PASS');
      reviewed(p, role);
    }
    owner(p, options);
    const got = next(p);
    assert.strictEqual(got.action, 'raise', got.action + ' ' + got.why);
    assert.match(got.why, /concertino sync/);
  }
});

// A split the owner has let through, to start from.
function letThrough() {
  const p = project(true);
  evaluated(p, 'PASS');
  reviewed(p, 'REFUTE');
  reviewed(p, 'CONFIRM');
  return p;
}

test('a newer question about the split outlives an older answer to it', () => {
  for (const later of ['rework-after-split', null]) {
    const p = letThrough();
    owner(p, SPLIT);
    is(p, 'finished');
    const id = 'CON-1-' + Date.now() + '-cd';
    record(p, { kind: 'escalation.raised', role: 'orchestrator', escalation_id: id, options: SPLIT.join(',') });
    if (later) record(p, { kind: 'escalation.answered', escalation_id: id, answer: later, answer_source: 'human' });
    // Something happened since, so the open question no longer holds the run.
    record(p, { kind: 'agent.spawn', agent: 'executor', agent_id: 'executor-1' },
      { kind: 'agent.return', role: 'orchestrator', agent: 'executor', agent_id: 'executor-1', outcome: 'finished' });
    const got = next(p);
    assert.notStrictEqual(got.action, 'finished', String(later) + ': ' + got.why);
  }
});

test('an answer to another ticket\'s question, copied into this log, settles nothing', () => {
  const p = letThrough();
  const made = answerForm(p.root, 'CON-2', { options: SPLIT, choose: SPLIT[0], head: head(p), config: CONFIG });
  const other = fs.readFileSync(path.join(p.root, '.concertino', 'runs', 'CON-2', 'events.jsonl'), 'utf8').trim();
  record(p, JSON.parse(other),
    { kind: 'escalation.answered', escalation_id: made.id, answer: SPLIT[0], answer_source: 'human' });
  is(p, 'raise final', /disagree/);
});

test('a split review is let through only by a verified answer', () => {
  const p = project(true);
  evaluated(p, 'PASS');
  reviewed(p, 'REFUTE');
  reviewed(p, 'CONFIRM');
  is(p, 'raise final', /disagree/);
  typed(p, SPLIT);
  is(p, 'raise final', /disagree/);
  owner(p, SPLIT, { head: git(p.root, 'rev-parse', 'HEAD') });
  is(p, 'raise final', /disagree/);
  owner(p, SPLIT);
  is(p, 'finished');
});
