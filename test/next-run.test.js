'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { gather } = require('../lib/next/facts');
const { decide } = require('../lib/next/decide');
const { check } = require('../lib/next/done');
const { reader: planningReader } = require('../lib/next/planning');
const { worktreeTree } = require('../core/scripts/lib/verdict-findings.cjs');
const { mkTmpDir } = require('./support/tmp');

// CON-331: `next` and `done` on a made-up repository and run log, through git,
// the real gate scripts and the command line.

const CLI = path.join(__dirname, '..', 'bin', 'concertino');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// A project with one run: a worktree with one commit of code over origin/main.
function project(second) {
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
  const speed = { budgets: { executionCycles: 3, skepticFinalRounds: 2, debugAttempts: 2 }, secondFinalGateSkeptic: !!second, models: {} };
  fs.writeFileSync(path.join(scripts, 'resolve-speed.sh'), '#!/bin/sh\necho \'' + JSON.stringify(speed) + '\'\n', { mode: 0o755 });
  // Where change folders are (CON-352): without it no record edit is recognised.
  fs.writeFileSync(path.join(root, 'concertino.config.json'), '{"specProvider":{"kind":"openspec"}}\n');
  const p = { base, root, worktree, runs, report: path.join(runs, 'report.md'), events: [] };
  record(p, { kind: 'run.start', worktree, branch: 'work', speed: 'default', harness: 'claude-code', dev_port: 5001, backend_port: 8001 });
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

const ran = (p, agent, outcome) => record(p,
  Object.assign({ kind: 'agent.spawn', agent, agent_id: agent + '-1' }, agent === 'skeptic' ? { gate: 'final' } : {}),
  { kind: 'agent.return', role: 'orchestrator', agent, agent_id: agent + '-1', outcome: outcome || 'finished' });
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

// ---------- CON-341: planning documents, the list and uncommitted work --------

const CHANGE = 'openspec/changes/x';

function write(p, name, text) {
  const file = path.join(p.worktree, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text === undefined ? name + '\n' : text);
}

// The change folder as planning leaves it: untracked.
function planned(p) {
  write(p, CHANGE + '/ticket.md', '# CON-1: a change\n');
  write(p, CHANGE + '/design.md');
  write(p, CHANGE + '/tasks.md', '## Tasks\n\n- [ ] one\n');
}

// A verdict as the emitter writes it: with the tree of the whole worktree.
const judged = (p, role, verdict, over) => review(p, role, verdict,
  Object.assign({ tree: worktreeTree(p.worktree), findings: [] }, over));
const LIST = { findings: [{ class: 'record', files: [CHANGE + '/design.md'] }] };
const what = (a) => [a.action, a.role, a.gate].filter(Boolean).join(' ');

// Code, then both reviews; `over` goes on the confirmation.
function confirmed(p, over) {
  planned(p);
  ran(p, 'executor');
  commit(p, 'b.txt');
  ran(p, 'evaluator');
  judged(p, 'evaluator', 'PASS');
  ran(p, 'skeptic');
  judged(p, 'skeptic', 'CONFIRM', over);
}

test('untracked planning files that did not change are no change, and nothing is written', () => {
  const p = project();
  confirmed(p, LIST);
  const action = next(p);
  assert.strictEqual(what(action), 'resume executor final', action.why);
  assert.deepStrictEqual(action.inputs.fix_before_merge, [p.report]);
  assert.strictEqual(done(p, action.id).done, false);
  // The record edit, the orchestrator's constraint bullet and the move to committed.
  write(p, CHANGE + '/design.md', 'corrected\n');
  write(p, CHANGE + '/tasks.md', '## Tasks\n\n- [ ] one\n\n## Standing Constraints\n\n- [C1] binding\n');
  write(p, CHANGE + '/skeptic-final-1.md');
  write(p, CHANGE + '/workflow-state.md');
  git(p.worktree, 'add', 'openspec');
  git(p.worktree, 'commit', '-q', '-m', 'notes');
  ran(p, 'executor');
  const index = fs.statSync(path.join(p.root, '.git', 'worktrees', 'worktree', 'index')).mtimeMs;
  assert.strictEqual(done(p, action.id).done, true, done(p, action.id).missing.join(', '));
  const end = next(p);
  assert.strictEqual(end.action, 'finished', end.why);
  assert.strictEqual(fs.statSync(path.join(p.root, '.git', 'worktrees', 'worktree', 'index')).mtimeMs, index);
});

test('after the list, a stray uncommitted edit or deletion of a planning file is a review', () => {
  for (const change of [
    (p) => write(p, CHANGE + '/ticket.md', '# CON-1: another goal\n'),
    (p) => fs.rmSync(path.join(p.worktree, CHANGE, 'ticket.md')),
    (p) => write(p, 'openspec/specs/cap/spec.md'),
  ]) {
    const p = project();
    confirmed(p, LIST);
    change(p);
    ran(p, 'executor');
    const action = next(p);
    assert.match(what(action), /evaluator|executor/, action.why);
    assert.ok(!action.inputs.fix_before_merge);
  }
});

test('an uncommitted spec delta or a file outside the change folders keeps a reviewer away', () => {
  for (const name of [CHANGE + '/specs/cap/spec.md', 'openspec/config.yaml', 'new.txt']) {
    const p = project();
    planned(p);
    ran(p, 'executor');
    commit(p, 'b.txt');
    assert.strictEqual(what(next(p)), 'spawn evaluator evaluator');
    write(p, name);
    const action = next(p);
    assert.strictEqual(what(action), 'resume executor evaluator', name + ': ' + action.why);
  }
});

test('a tree that cannot be read is reviewed once, then raised; with no list it is finished', () => {
  const gone = { tree: '1'.repeat(40) };
  const p = project();
  confirmed(p, Object.assign({}, gone, LIST));
  ran(p, 'executor');
  assert.strictEqual(what(next(p)), 'resume evaluator evaluator');
  ran(p, 'evaluator');
  judged(p, 'evaluator', 'PASS');
  ran(p, 'skeptic');
  judged(p, 'skeptic', 'CONFIRM', Object.assign({}, gone, LIST));
  ran(p, 'executor');
  const action = next(p);
  assert.strictEqual(action.action, 'raise', action.why);
  assert.match(action.why, /cannot be told/);

  const bare = project();
  confirmed(bare, { tree: undefined });
  assert.strictEqual(next(bare).action, 'finished', next(bare).why);
});

test('at slow speed a list on the first confirmation only is still checked', () => {
  const p = project(true);
  confirmed(p, LIST);
  assert.strictEqual(what(next(p)), 'spawn skeptic final');
  ran(p, 'skeptic');
  judged(p, 'skeptic', 'CONFIRM');
  assert.strictEqual(what(next(p)), 'resume executor final');
  write(p, CHANGE + '/ticket.md', '# CON-1: another goal\n');
  ran(p, 'executor');
  assert.strictEqual(what(next(p)), 'resume evaluator evaluator');
});

test('a change folder archived since the confirmation gets no list step and no check while no executor has returned', () => {
  const p = project();
  confirmed(p, LIST);
  const to = 'openspec/changes/archive/2026-01-01-x';
  fs.mkdirSync(path.join(p.worktree, 'openspec/changes/archive'), { recursive: true });
  fs.renameSync(path.join(p.worktree, CHANGE), path.join(p.worktree, to));
  const action = next(p);
  assert.strictEqual(action.action, 'finished', action.why);
});

const ARCHIVED = 'openspec/changes/archive/2026-01-01-x';

const DELTA = CHANGE + '/specs/cap/spec.md';
const REQUIREMENT = '### Requirement: A\nIt SHALL.\n\n#### Scenario: B\n- **WHEN** c\n- **THEN** d\n';

// As `openspec archive` leaves it for a new capability, committed.
function archive(p) {
  fs.mkdirSync(path.join(p.worktree, 'openspec/changes/archive'), { recursive: true });
  fs.renameSync(path.join(p.worktree, CHANGE), path.join(p.worktree, ARCHIVED));
  write(p, 'openspec/specs/cap/spec.md', '# cap Specification\n\n## Purpose\n'
    + 'TBD - created by archiving change x. Update Purpose after archive.\n\n## Requirements\n' + REQUIREMENT);
  git(p.worktree, 'add', '-A', 'openspec');
  git(p.worktree, 'commit', '-q', '-m', 'archive');
}

// Confirmed with a list over a committed config and spec delta, then one
// executor run.
function applied(edit, outcome) {
  const p = project();
  write(p, 'openspec/config.yaml');
  write(p, DELTA, '## ADDED Requirements\n\n' + REQUIREMENT);
  git(p.worktree, 'add', 'openspec');
  git(p.worktree, 'commit', '-q', '-m', 'config and delta');
  confirmed(p, LIST);
  edit(p);
  ran(p, 'executor', outcome);
  return p;
}

test('after the list, a link to an allowed file in place of a planning file is a review', () => {
  const p = applied((q) => {
    fs.rmSync(path.join(q.worktree, 'openspec/config.yaml'));
    fs.symlinkSync('changes/x/design.md', path.join(q.worktree, 'openspec/config.yaml'));
    git(q.worktree, 'commit', '-q', '-m', 'link', 'openspec/config.yaml');
  });
  assert.strictEqual(what(next(p)), 'resume evaluator evaluator', next(p).why);
});

test('after the list, a ticket edited in the run that archives the change is a review', () => {
  const p = applied((q) => {
    write(q, CHANGE + '/ticket.md', '# CON-1: another goal\n');
    archive(q);
  });
  assert.strictEqual(what(next(p)), 'resume evaluator evaluator', next(p).why);
});

for (const outcome of ['error', 'empty']) {
  test('after the list, an edit and archive by a run that returned ' + outcome + ' is still checked', () => {
    const p = applied((q) => {
      write(q, CHANGE + '/ticket.md', '# CON-1: another goal\n');
      archive(q);
    }, outcome);
    assert.strictEqual(what(next(p)), 'resume executor final', next(p).why);
    ran(p, 'executor');
    assert.strictEqual(what(next(p)), 'resume evaluator evaluator', next(p).why);
  });
}

test('after the list, a move to the archive is finished, with an allowed edit too', () => {
  for (const edit of [() => {}, (q) => write(q, CHANGE + '/design.md', 'corrected\n')]) {
    const p = applied((q) => { edit(q); archive(q); });
    assert.strictEqual(next(p).action, 'finished', next(p).why);
  }
});

test('the orchestrator archiving and merging the specs after finished stays finished', () => {
  const p = applied((q) => write(q, CHANGE + '/design.md', 'corrected\n'));
  assert.strictEqual(next(p).action, 'finished', next(p).why);
  archive(p);
  assert.strictEqual(next(p).action, 'finished', next(p).why);
});

test('the auditor\'s report in the archived folder does not send the change back', () => {
  const p = applied((q) => write(q, CHANGE + '/design.md', 'corrected\n'));
  archive(p);
  record(p, { kind: 'pr' });
  ran(p, 'auditor');
  write(p, ARCHIVED + '/auditor-report.md');
  review(p, 'auditor', 'PASS');
  assert.strictEqual(next(p).part, 'delivery', next(p).why);
});

test('refusals fixed only in uncommitted documents are each a round, until the budget is asked about', () => {
  const p = project();
  planned(p);
  ran(p, 'executor');
  commit(p, 'b.txt');
  ran(p, 'evaluator');
  judged(p, 'evaluator', 'PASS');
  for (const round of [1, 2]) {
    ran(p, 'skeptic');
    judged(p, 'skeptic', 'REFUTE', { round });
    const action = next(p);
    if (round === 2) {
      assert.strictEqual(what(action), 'raise final', action.why);
      break;
    }
    assert.strictEqual(what(action), 'resume executor final', action.why);
    write(p, CHANGE + '/design.md', 'fix ' + round + '\n');
    ran(p, 'executor');
    assert.strictEqual(done(p, action.id).done, true, done(p, action.id).missing.join(', '));
    assert.strictEqual(what(next(p)), 'spawn skeptic final', next(p).why);
  }
});

// A fresh session builds its state from disk: at each step ask twice, carry the
// action out, and check it.
// CON-352: what .gitmodules says to ignore is still uncommitted work.
test('a submodule moved under ignore = all is uncommitted work', () => {
  const p = project();
  git(p.worktree, 'config', 'protocol.file.allow', 'always');
  write(p, '.gitmodules', '[submodule "zub"]\n\tpath = zub\n\turl = ./zub\n\tignore = all\n');
  git(p.worktree, 'add', '.gitmodules');
  git(p.worktree, 'update-index', '--add', '--cacheinfo', '160000,' + head(p) + ',zub');
  git(p.worktree, 'commit', '-q', '-m', 'submodule');
  const zub = path.join(p.worktree, 'zub');
  fs.mkdirSync(zub);
  git(zub, 'init', '-q');
  git(zub, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'moved');
  assert.strictEqual(gather(p.root, 'CON-1').tree.dirty, true);
});

// Removes the loose object of the planning file `name` as the verdict's tree holds it.
function loseBlob(p, name, tree) {
  const oid = git(p.worktree, 'ls-tree', '-r', tree, '--', name).split(/\s+/)[2];
  fs.rmSync(path.join(p.root, '.git', 'objects', oid.slice(0, 2), oid.slice(2)));
}
const treeOf = (p) => p.events.filter((e) => e.kind === 'verdict' && e.role === 'skeptic' && e.gate === 'final')[0].tree;
const TASKS = CHANGE + '/tasks.md';

test('at slow, a confirmation of documents rewritten since is not kept when git cannot read the old one', () => {
  const p = project(true);
  confirmed(p);
  write(p, CHANGE + '/design.md', 'rewritten\n');
  write(p, TASKS, '## Tasks\n\n- [ ] another\n');
  ran(p, 'executor');
  ran(p, 'skeptic');
  const second = path.join(p.runs, 'second.md');
  fs.writeFileSync(second, 'another review\n');
  judged(p, 'skeptic', 'CONFIRM', { ref: second });
  assert.strictEqual(what(next(p)), 'spawn skeptic final', 'control: ' + next(p).why);
  loseBlob(p, TASKS, treeOf(p));
  const action = next(p);
  assert.strictEqual(what(action), 'spawn skeptic final', action.why);
});

// `tasks.md` is a file a record finding may name, so listing it as changed
// would not be enough here.
test('after a list, a task list git cannot read is a review, not a finished run', () => {
  const p = project();
  confirmed(p, LIST);
  write(p, TASKS, '## Tasks\n\n- [ ] another\n');
  ran(p, 'executor');
  loseBlob(p, TASKS, treeOf(p));
  const action = next(p);
  assert.strictEqual(what(action), 'resume evaluator evaluator', action.why);
});

// A document that cannot be read answers false, which every caller reads as
// changed or untold; trees that cannot be listed answer null.
test('planning documents git cannot read are not called unchanged', () => {
  const dir = fs.realpathSync(mkTmpDir('next-planning-'));
  const name = 'openspec/changes/x/tasks.md';
  const git = (failing) => (args) => {
    if (args[0] === 'ls-tree') return { status: 0, stdout: '100644 blob ' + args[4].slice(0, 40) + '\t' + name + '\0' };
    return failing ? { status: 128, stdout: '' } : { status: 0, stdout: args[2] + '\n' };
  };
  const [one, two] = ['a'.repeat(40), 'b'.repeat(40)];
  assert.deepStrictEqual(planningReader(dir, git(false)).planningChanges(one, two), [name], 'control');
  assert.strictEqual(planningReader(dir, git(true)).planningChanges(one, two), false);
  const unlisted = () => ({ status: 128, stdout: '' });
  assert.strictEqual(planningReader(dir, unlisted).planningChanges(one, two), null);
});

test('stopped at every kind of action, a fresh session gets the same one and continues the run', () => {
  const p = project();
  planned(p);
  const seen = [];
  const step = (carry) => {
    const action = next(p);
    assert.deepStrictEqual(next(p), action);
    assert.strictEqual(done(p, action.id).done, action.action === 'finished', action.why);
    seen.push(action.action);
    carry(action);
    assert.strictEqual(done(p, action.id).done, true, action.why + ': ' + done(p, action.id).missing.join(', '));
  };
  step(() => { ran(p, 'executor'); commit(p, 'b.txt'); });
  step(() => { ran(p, 'evaluator'); judged(p, 'evaluator', 'BLOCKER'); });
  step((a) => record(p, { kind: 'escalation.raised', role: 'orchestrator', escalation_id: 'CON-1-1-ab', options: a.inputs.options.join(',') }));
  step(() => record(p, { kind: 'escalation.answered', escalation_id: 'CON-1-1-ab', answer: 'retry-review', answer_source: 'human' }));
  step(() => { ran(p, 'evaluator'); judged(p, 'evaluator', 'PASS'); });
  step(() => { ran(p, 'skeptic'); judged(p, 'skeptic', 'CONFIRM', LIST); });
  step(() => { write(p, CHANGE + '/design.md', 'corrected\n'); ran(p, 'executor'); });
  step(() => {});
  assert.deepStrictEqual(seen, ['spawn', 'spawn', 'raise', 'wait', 'resume', 'spawn', 'resume', 'finished']);
});

// The command an answer names, run as the orchestrator runs it.
function emit(p, argv) {
  const script = path.join(__dirname, '..', 'core', 'scripts', path.basename(argv[0]));
  const r = spawnSync('bash', [script, ...argv.slice(1)], { cwd: p.worktree, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  p.events = fs.readFileSync(path.join(p.runs, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// An orchestrator is mostly stopped while an agent is out; a spent budget is the
// one step that runs a command.
test('stopped while an agent is out, and at a grant, a fresh session continues the run', () => {
  const p = project();
  planned(p);
  ran(p, 'executor');
  commit(p, 'b.txt');
  const seen = [];
  const step = (carry) => {
    const action = next(p);
    assert.deepStrictEqual(next(p), action);
    assert.strictEqual(done(p, action.id).done, false, action.why);
    seen.push([action.action, action.role, action.inputs.for].filter(Boolean).join(' '));
    carry(action);
    assert.strictEqual(done(p, action.id).done, true, action.why + ': ' + done(p, action.id).missing.join(', '));
  };
  assert.strictEqual(what(next(p)), 'spawn evaluator evaluator');
  record(p, { kind: 'agent.spawn', agent: 'evaluator', agent_id: 'evaluator-1' });
  step((a) => emit(p, a.inputs.if_it_returned_unrecorded_argv));
  step(() => { ran(p, 'evaluator'); judged(p, 'evaluator', 'PASS'); });
  step(() => { ran(p, 'skeptic'); judged(p, 'skeptic', 'REFUTE', { round: 1 }); });
  step(() => { ran(p, 'executor'); commit(p, 'c.txt'); });
  step(() => { ran(p, 'evaluator'); judged(p, 'evaluator', 'PASS'); });
  step(() => { ran(p, 'skeptic'); judged(p, 'skeptic', 'REFUTE', { round: 2 }); });
  step((a) => record(p, { kind: 'escalation.raised', role: 'orchestrator', escalation_id: 'CON-1-1-ab', options: a.inputs.options.join(',') }));
  step(() => record(p, { kind: 'escalation.answered', escalation_id: 'CON-1-1-ab', answer: 'extend-final-gate', answer_source: 'human' }));
  step((a) => emit(p, a.inputs.argv));
  assert.deepStrictEqual(seen, ['wait evaluator agent', 'resume evaluator', 'spawn skeptic', 'resume executor',
    'resume evaluator', 'spawn skeptic', 'raise', 'wait answer', 'run']);
  assert.strictEqual(what(next(p)), 'resume executor final', next(p).why);
});

test('no answer names a worktree that was not proven to be the run\'s', () => {
  const p = project();
  const other = path.join(p.base, 'elsewhere');
  fs.mkdirSync(other);
  record(p, { kind: 'run.start', worktree: other, branch: 'work', speed: 'default' },
    { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: p.report, clean: true });
  const action = next(p);
  assert.strictEqual(action.action, 'raise', action.why);
  assert.ok(!JSON.stringify(action).includes('elsewhere'), JSON.stringify(action));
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
  confirmed(p);
  record(p, { kind: 'pr' });
  const none = cli(p, 'next', 'CON-1');
  assert.strictEqual(none.status, 3, none.stderr);
  assert.match(none.stdout, /delivery is not covered/);
  for (const args of [['next'], ['next', 'CON-1', '--all'], ['done', 'CON-1']]) {
    const bad = cli(p, ...args);
    assert.strictEqual(bad.status, 1, args.join(' '));
    assert.match(bad.stderr, /usage: concertino|unknown option/);
  }
  assert.match(cli(p, 'next', '--help').stdout, /concertino next/);
  assert.match(cli(p, 'done', '-h').stdout, /concertino done/);
});
