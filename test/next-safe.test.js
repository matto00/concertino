'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { decide } = require('../lib/next/decide');
const { gather, passSha } = require('../lib/next/facts');
const { emitCommand, SHAPES } = require('../lib/next/safe');
const { mkTmpDir } = require('./support/tmp');

// CON-331: a run's log is untrusted. Its values reach no shell and no git call
// unless they have the strict shape of their field.

const HOSTILE = ['x"; id', "x'y", '$(id)', '`id`', 'a\nb', '-x', '--output=/tmp/x'];
const SHA = 'a'.repeat(40);

const state = (events, over) => Object.assign({
  ticket: 'CON-1',
  events: events.map((e, i) => Object.assign({ t: i }, e)),
  gates: { design: 'ok', evaluator: 'missing', final: 'missing' },
  covered: { evaluator: false, final: false },
  changedSince: () => false,
  hasReport: () => true,
  tree: { dirty: false, hasCode: true },
  limits: { evaluator: 1, final: 2 },
  secondReview: false,
  head: SHA,
  worktree: '/w/x',
  branch: 'b',
  models: {},
  problem: null,
}, over);

const waiting = (fields) => [{ kind: 'run.start' }, Object.assign({ kind: 'agent.spawn', agent: 'executor' }, fields)];
const resumed = (id) => [{ kind: 'run.start' }, { kind: 'agent.resume', agent: 'executor', agent_id: id }];
const granted = (id) => [
  { kind: 'run.start' },
  { kind: 'verdict', role: 'evaluator', verdict: 'FAIL', head_sha: SHA, ref: '/r/e.md' },
  { kind: 'escalation.raised', role: 'orchestrator', escalation_id: id, options: 'extend-evaluator-gate,halt' },
  { kind: 'escalation.answered', escalation_id: id, answer: 'extend-evaluator-gate', answer_source: 'human' },
];

// Every string the action holds, whatever the nesting.
const strings = (v) => (typeof v === 'string' ? [v]
  : (v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []));

function refused(action, value, field) {
  assert.strictEqual(action.action, 'raise', field);
  assert.ok(action.why.includes(field), action.why);
  assert.ok(!strings(action).some((s) => s.includes(value)), 'the value is carried: ' + field);
  assert.match(action.id, SHAPES.action_id);
}

test('safe commands: plain values give a command and its argument list', () => {
  const wait = decide(state(resumed('agent-1')));
  assert.strictEqual(wait.action, 'wait');
  assert.strictEqual(wait.inputs.if_it_returned_unrecorded,
    'scripts/concertino/emit-event.sh agent.return ticket=CON-1 role=orchestrator agent=executor outcome=finished agent_id=agent-1');
  const run = decide(state(granted('CON-1-1-ab')));
  assert.strictEqual(run.action, 'run');
  assert.strictEqual(run.inputs.argv[1], 'budget.grant');
  assert.strictEqual(run.inputs.command, run.inputs.argv.join(' '));
});

test('safe commands: hostile agent and escalation ids end in raise', () => {
  for (const value of HOSTILE) {
    refused(decide(state(resumed(value))), value, 'agent_id');
    refused(decide(state(granted(value))), value, 'escalation_id');
    assert.deepStrictEqual(emitCommand('agent.return', { ticket: value }), { unsafe: 'ticket' });
  }
});

test('safe commands: a hostile gate, branch, worktree or report path ends in raise', () => {
  for (const value of HOSTILE) {
    refused(decide(state(waiting({ gate: value }))), value, 'gate');
    // An apostrophe is harmless inside double quotes, so a path may hold one.
    if (value === "x'y") continue;
    refused(decide(state([{ kind: 'run.start' }], { branch: value })), value, 'branch');
    refused(decide(state([{ kind: 'run.start' }], { worktree: value })), value, 'worktree');
    const fail = [{ kind: 'run.start' }, { kind: 'verdict', role: 'evaluator', verdict: 'FAIL', head_sha: SHA, ref: value }];
    refused(decide(state(fail, { limits: { evaluator: 3, final: 2 } })), value, 'report');
  }
});

// ---------- the real facts, on a made-up project ----------------------------

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function repository(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@example.com');
  git(dir, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', 'a.txt');
  git(dir, 'commit', '-q', '-m', 'first');
  return dir;
}

function project() {
  const base = fs.realpathSync(mkTmpDir('next-safe-'));
  const root = repository(path.join(base, 'project'));
  const worktree = path.join(base, 'worktree');
  git(root, 'worktree', 'add', '-q', '-b', 'work', worktree);
  return { base, root, worktree };
}

function log(root, events) {
  const run = path.join(root, '.concertino', 'runs', 'CON-1');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'events.jsonl'), events.map((e, i) => JSON.stringify(Object.assign({ t: i + 1 }, e))).join('\n') + '\n');
}

const start = (worktree) => ({ kind: 'run.start', worktree, branch: 'work', speed: 'default', harness: 'claude-code' });

// A repository whose config runs a command when `git status` looks at it.
function foreign(dir) {
  repository(dir);
  const mark = dir + '.ran';
  const hook = dir + '.sh';
  fs.writeFileSync(hook, '#!/bin/sh\ntouch ' + mark + '\n', { mode: 0o755 });
  git(dir, 'config', 'core.fsmonitor', hook);
  return mark;
}

const NOT_OURS = /not a worktree of this project/;

test('worktree: a path outside the project, another repository and a link that leads out are refused', () => {
  const p = project();
  const other = path.join(p.base, 'other');
  const mark = foreign(other);
  const plainDirectory = path.join(p.base, 'plain');
  fs.mkdirSync(plainDirectory);
  const link = path.join(p.base, 'link');
  fs.symlinkSync(other, link);
  for (const worktree of [plainDirectory, other, link]) {
    log(p.root, [start(worktree)]);
    const found = gather(p.root, 'CON-1');
    assert.match(found.problem, NOT_OURS, worktree);
    assert.strictEqual(found.head, '');
  }
  assert.ok(!fs.existsSync(mark), 'git ran in the foreign repository');
});

test('worktree: a listed path that now holds another repository is refused', () => {
  const p = project();
  fs.rmSync(p.worktree, { recursive: true, force: true });
  const mark = foreign(p.worktree);
  log(p.root, [start(p.worktree)]);
  assert.match(gather(p.root, 'CON-1').problem, NOT_OURS);
  assert.ok(!fs.existsSync(mark), 'git ran in the replaced worktree');
});

test('worktree: one that is gone is a problem, and our own is read', () => {
  const p = project();
  log(p.root, [start(p.worktree)]);
  const found = gather(p.root, 'CON-1');
  assert.ok(!NOT_OURS.test(String(found.problem)), String(found.problem));
  assert.strictEqual(found.worktree, p.worktree);
  fs.rmSync(p.worktree, { recursive: true, force: true });
  assert.match(gather(p.root, 'CON-1').problem, /worktree is missing/);
});

test('commit: a verdict commit that is not a commit id is a problem and reaches no git call', () => {
  const p = project();
  for (const value of ['HEAD', '--output=' + path.join(p.base, 'out'), '$(id)', '`id`', 'a\nb', 'x"y']) {
    log(p.root, [start(p.worktree), { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: value, ref: '/r/e.md' }]);
    const found = gather(p.root, 'CON-1');
    assert.match(found.problem, /names no commit id/, value);
    assert.strictEqual(found.changedSince(value), null);
  }
  assert.ok(!fs.existsSync(path.join(p.base, 'out')));
});

// The gate script drops a repeated emit before it takes the latest verdict, so
// the last line of the log is not the verdict it reads `head_sha` from.
test('commit: a repeated verdict does not hide one that names no commit id', () => {
  const p = project();
  for (const [role, extra] of [['evaluator', {}], ['skeptic', { gate: 'final' }]]) {
    const value = role === 'evaluator' ? 'PASS' : 'CONFIRM';
    const first = Object.assign({ kind: 'verdict', role, verdict: value, head_sha: SHA, ref: '/r/1.md', t: 1000 }, extra);
    const second = Object.assign({}, first, { head_sha: 'HEAD', ref: '/r/2.md', t: 2000 });
    log(p.root, [start(p.worktree), first, second, Object.assign({}, first, { t: 3000 })]);
    assert.match(String(gather(p.root, 'CON-1').problem), /names no commit id/, role);
  }
});

test('commit: a verdict from before this run is not held against it', () => {
  const p = project();
  const old = { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: 'HEAD', ref: '/r/e.md' };
  log(p.root, [old, start(p.worktree)]);
  assert.ok(!/names no commit id/.test(String(gather(p.root, 'CON-1').problem)));
});

test('commit: the covering verdict is taken as the gate script takes it, without repeats', () => {
  const first = { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: 'a'.repeat(40), ref: '/r/1.md', t: 1000 };
  const second = Object.assign({}, first, { head_sha: 'b'.repeat(40), ref: '/r/2.md', t: 2000 });
  assert.strictEqual(passSha([first, second, Object.assign({}, first, { t: 3000 })], 'evaluator'), second.head_sha);
});

test('run.start: a hostile speed is a problem', () => {
  const p = project();
  log(p.root, [Object.assign(start(p.worktree), { speed: '$(id)' })]);
  assert.match(gather(p.root, 'CON-1').problem, /unsafe value in speed/);
});

// `String()` throws on an object that carries its own `toString`, which a log
// line can.
test('crafted: an object that cannot be made a string ends in raise, not a TypeError', () => {
  const p = project();
  const bad = { toString: null, valueOf: null };
  const verdict = { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: SHA, ref: '/r/e.md' };
  const design = { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: '/r/d.md' };
  const cases = [
    [Object.assign({}, verdict, { verdict: bad })],
    [Object.assign({}, design, { verdict: bad })],
    [Object.assign({}, verdict, { head_sha: [bad] })],
    [{ kind: 'escalation.raised', options: [bad] }],
    [{ kind: 'escalation.raised', sub_questions: JSON.stringify([{ options: bad }]) }],
    [{ kind: 'agent.spawn', agent: 'executor' }, { kind: 'agent.return', role: 'script', agent: 'executor', agent_id: bad }],
    [{ kind: 'run.end', status: bad }],
  ];
  for (const events of cases) {
    log(p.root, [start(p.worktree), ...events]);
    const found = gather(p.root, 'CON-1');
    const action = decide(found);
    // A run that has ended is finished, whatever its status holds.
    const ended = events[0].kind === 'run.end';
    assert.strictEqual(action.action, ended ? 'finished' : 'raise', JSON.stringify(events) + ' ' + action.why);
    if (!ended) assert.match(action.why, /crafted object/);
  }
});

test('worktree: one on another branch than run.start names is a problem', () => {
  const p = project();
  log(p.root, [Object.assign(start(p.worktree), { branch: 'other' })]);
  assert.match(gather(p.root, 'CON-1').problem, /not on the run's branch/);
  log(p.root, [start(p.worktree)]);
  git(p.worktree, 'checkout', '-q', '--detach');
  assert.match(gather(p.root, 'CON-1').problem, /not on the run's branch/);
});

// CON-352: every link to the project can hold while git reads another folder.
test('worktree: one whose git config reads another folder is not the project\'s', () => {
  for (const where of ['linked', 'main']) {
    const p = project();
    const other = repository(path.join(p.base, 'other'));
    const worktree = where === 'main' ? p.root : p.worktree;
    const branch = git(worktree, 'symbolic-ref', '--short', 'HEAD');
    log(p.root, [Object.assign(start(worktree), { branch })]);
    assert.ok(!/not a worktree of this project/.test(String(gather(p.root, 'CON-1').problem)), where);
    git(worktree, 'config', 'extensions.worktreeConfig', 'true');
    git(worktree, 'config', '--worktree', 'core.worktree', other);
    assert.match(String(gather(p.root, 'CON-1').problem), /not a worktree of this project/, where);
  }
});

// ---------- design round 3 ---------------------------------------------------

const confirm = { kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', head_sha: SHA, ref: '/r/f.md', clean: true };

test('order: a confirmation with no passed evaluator gate goes to the evaluator', () => {
  for (const before of [[], [{ kind: 'verdict', role: 'evaluator', verdict: 'FAIL', head_sha: SHA, ref: '/r/e.md' }]]) {
    const action = decide(state([{ kind: 'run.start' }, ...before, confirm],
      { gates: { design: 'ok', evaluator: before.length ? 'fail' : 'missing', final: 'ok' } }));
    assert.strictEqual(action.role, 'evaluator', action.why);
  }
});

test('order: an answer to the final reviewer does not put it ahead of the evaluator', () => {
  const action = decide(state([
    { kind: 'run.start' },
    { kind: 'agent.spawn', agent: 'skeptic', gate: 'final' },
    { kind: 'agent.return', role: 'orchestrator', agent: 'skeptic', outcome: 'finished' },
    { kind: 'escalation.raised', role: 'skeptic', escalation_id: 'CON-1-1-ab', options: 'yes,no' },
    { kind: 'escalation.answered', escalation_id: 'CON-1-1-ab', answer: 'yes', answer_source: 'human' },
  ]));
  assert.strictEqual(action.role, 'evaluator', action.why);
  assert.deepStrictEqual(action.inputs.answers[0].values, ['yes']);
});
