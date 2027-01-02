'use strict';
// CON-343: setup and planning as `next` actions. Every `next` is a new process,
// as for a fresh orchestrator; records and verdicts go through the real scripts.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const { answerForm } = require('./support/verified-answer');
const { gather } = require('../lib/next/facts');

process.env.CLAUDE_CONFIG_DIR = mkTmpDir('con343-config-');

const ROOT = path.join(__dirname, '..');
const SCRIPTS = path.join(ROOT, 'core', 'scripts');
const CLI = path.join(ROOT, 'bin', 'concertino');
const T = 'CON-7';
const CHANGE = 'openspec/changes/x';
const BRANCH = 'feature/a-change/' + T;

const env = () => {
  const e = { ...process.env, CONCERTINO_NO_PROJECT_ENV: '1' };
  for (const name of ['CONCERTINO_ROLE', 'CONCERTINO_PROJECT', 'CLAUDE_CODE_SESSION_ID', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) {
    delete e[name];
  }
  return e;
};
const git = (cwd, ...args) => execFileSync('git',
  ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: env() }).trim();

function write(root, file, text) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text === undefined ? file + '\n' : text);
  return full;
}

// A main checkout with nothing recorded.
function project() {
  const main = fs.realpathSync(mkTmpDir('con343-'));
  git(main, 'init', '-q', '-b', 'main');
  write(main, '.gitignore', '.concertino/\nscripts/\nconcertino.config.json\n');
  write(main, 'src/a.js');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const speed = { budgets: { executionCycles: 3, skepticDesignRounds: 2, skepticFinalRounds: 2, debugAttempts: 2 }, models: {} };
  write(main, 'scripts/concertino/resolve-speed.sh', '#!/bin/sh\necho \'' + JSON.stringify(speed) + '\'\n');
  fs.chmodSync(path.join(main, 'scripts/concertino/resolve-speed.sh'), 0o755);
  write(main, 'scripts/concertino/.instrumentation-manifest.json', '{"rendered":[]}');
  write(main, 'concertino.config.json', '{"specProvider":{"kind":"openspec"}}\n');
  const run = path.join(main, '.concertino', 'runs', T);
  fs.mkdirSync(path.join(run, 'evidence'), { recursive: true });
  return { main, run, wt: path.join(main, '.concertino', 'worktrees', 'x'), n: 0 };
}

function script(w, name, args, cwd) {
  const r = spawnSync('bash', [path.join(SCRIPTS, name), ...args], { cwd: cwd || w.main, env: env(), encoding: 'utf8' });
  assert.strictEqual(r.status, 0, name + ' ' + args.join(' ') + '\n' + r.stdout + r.stderr);
  return r.stdout;
}
const emit = (w, args, cwd) => script(w, 'emit-event.sh', args, cwd);
const logFile = (w) => path.join(w.run, 'events.jsonl');
const log = (w) => (fs.existsSync(logFile(w))
  ? fs.readFileSync(logFile(w), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

function cli(w, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args, '--json', '--out', w.main], { env: env(), encoding: 'utf8' });
  assert.ok([0, 3].includes(r.status), r.stdout + r.stderr);
  return JSON.parse(r.stdout);
}
const next = (w) => cli(w, 'next', T);
const done = (w, id) => cli(w, 'done', T, id);
const what = (a) => [a.action, a.role, a.gate].filter(Boolean).join(' ');

// The action a fresh orchestrator gets: the same again, also after partial work
// that left no record, and not done.
function held(w, expected, partial) {
  const action = next(w);
  assert.strictEqual(what(action), expected, action.why);
  assert.deepStrictEqual(next(w), action, 'asked twice');
  assert.strictEqual(done(w, action.id).done, false, expected + ' is not done yet');
  if (partial) {
    partial(w);
    const again = next(w);
    assert.strictEqual(what(again), expected, 'after partial work: ' + again.why);
    assert.strictEqual(done(w, action.id).done, false, 'partial work does not do ' + expected);
  }
  return action;
}
const isDone = (w, action) => {
  const result = done(w, action.id);
  assert.deepStrictEqual(result.missing, [], what(action));
};

const premiseText = (over) => {
  const said = Object.assign({ verdict: 'no-drift', type: 'feature', branch: BRANCH }, over);
  return ['## Premise Validation', '', '**Claims checked:** a CONFIRMED', '**Already-done scope:** none',
    '**Sibling collisions:** none found', '**Verdict:** ' + said.verdict, '**Type:** ' + said.type,
    '**Branch:** ' + said.branch, '**Speed:** default', '**Agent merge:** false', ''].join('\n');
};
function persistPremise(w, over) {
  write(w.main, 'premise-validation.md', premiseText(over));
  script(w, 'persist-evidence.sh', [T, 'premise-validation.md']);
  fs.rmSync(path.join(w.main, 'premise-validation.md'));
}
const record = (w, step) => emit(w, ['evidence', `ticket=${T}`, 'role=orchestrator', 'ref=a.md', 'label=step-' + step]);

// What `setup-worktree.sh` leaves: the worktree and its run.start.
function setUp(w) {
  git(w.main, 'worktree', 'add', '-q', '-b', BRANCH, w.wt);
  emit(w, ['run.start', `ticket=${T}`, `worktree=${w.wt}`, 'branch=' + BRANCH, 'speed=default',
    'dev_port=5001', 'backend_port=8001']);
}
const setupCheck = (w) => script(w, 'assert-phase.sh', ['setup', w.wt, T]);

function planFiles(w, type) {
  write(w.wt, `${w.change || CHANGE}/ticket.md`, `# ${T}: a change\n\n## Description\nx\n`);
  write(w.wt, `${w.change || CHANGE}/workflow-state.md`, 'TICKET_TYPE: ' + (type || 'feature') + '\n');
}
function writePlan(w) {
  planFiles(w);
  write(w.wt, `${w.change || CHANGE}/design.md`);
  write(w.wt, `${w.change || CHANGE}/tasks.md`, '- [ ] one\n');
}

function spawned(w, agent, gate) {
  emit(w, ['agent.spawn', `ticket=${T}`, 'role=orchestrator', 'agent=' + agent, 'gate=' + gate, `agent_id=${agent}-${(w.n += 1)}`]);
}
const returned = (w, agent, outcome) => emit(w, ['agent.return', `ticket=${T}`, 'role=orchestrator', 'agent=' + agent,
  'outcome=' + (outcome || 'finished'), `agent_id=${agent}-${w.n}`]);

const report = (w, text) => write(w.run, `evidence/r${(w.n += 1)}.md`, text);
const verdict = (w, value, extra = [], text) => emit(w, ['verdict', `ticket=${T}`, 'role=skeptic', 'gate=design',
  'verdict=' + value, `ref=${report(w, text || 'report ' + w.n)}`, 'head_sha=' + git(w.wt, 'rev-parse', 'HEAD'), ...extra], w.wt);
const REFUTE = ['finding=behaviour:src/a.js'];

// The design review `next` named, from spawn to verdict.
function reviewed(w, value, extra, text) {
  const action = held(w, 'spawn skeptic design');
  spawned(w, 'skeptic', 'design');
  assert.strictEqual(what(held(w, 'wait skeptic design')), 'wait skeptic design');
  verdict(w, value, extra, text);
  returned(w, 'skeptic');
  isDone(w, action);
  return action;
}

function raise(w, options, context) {
  const args = ['escalation', '--raise-only', `ticket=${T}`, 'role=orchestrator', 'question=which', 'options=' + options];
  if (context) args.push('context=' + context);
  emit(w, args);
  return log(w).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
}
function answer(w, id, value) {
  fs.appendFileSync(logFile(w), JSON.stringify({
    t: Date.now(), kind: 'escalation.answered', ticket: T, escalation_id: id, answer: value, answer_source: 'human',
  }) + '\n');
}

// From an empty log to a worktree that passed the setup check.
function checked(w, over) {
  persistPremise(w, over);
  record(w, 'premise');
  setUp(w);
  setupCheck(w);
}

test('a run from an empty log to the first executor, stopped and restarted at every step', () => {
  const w = project();
  const premise = held(w, 'write premise', (p) => persistPremise(p));
  assert.strictEqual(premise.part, 'setup');
  assert.match(fs.readFileSync(premise.inputs.read, 'utf8'), /premise-validation\.md/);
  record(w, 'premise');
  isDone(w, premise);

  const worktree = held(w, 'run worktree', (p) => git(p.main, 'branch', 'unrelated'));
  assert.strictEqual(worktree.inputs.command, `scripts/concertino/setup-worktree.sh "${T}" "${BRANCH}" default`);
  setUp(w);
  isDone(w, worktree);

  const check = held(w, 'run setup-check');
  assert.strictEqual(check.part, 'setup');
  assert.strictEqual(check.inputs.command, `scripts/concertino/assert-phase.sh setup "${w.wt}" "${T}"`);
  setupCheck(w);
  isDone(w, check);

  const plan = held(w, 'write plan', writePlan);
  assert.deepStrictEqual([plan.part, plan.inputs.design_rounds, String(plan.inputs.dev_port)], ['planning', 2, '5001']);
  record(w, 'plan');
  isDone(w, plan);

  reviewed(w, 'REFUTE', REFUTE);
  const revise = held(w, 'write revise', (p) => write(p.wt, `${CHANGE}/design.md`, 'half\n'));
  assert.ok(revise.inputs.report);
  record(w, 'revise');
  isDone(w, revise);

  reviewed(w, 'CONFIRM', [`finding=record:${CHANGE}/design.md`]);
  const list = held(w, 'write record-list', (p) => write(p.wt, `${CHANGE}/design.md`, 'corrected\n'));
  record(w, 'record-list');
  isDone(w, list);

  const build = held(w, 'spawn executor evaluator');
  assert.strictEqual(build.part, undefined);
});

// A project whose plan is not where an openspec one is.
function elsewhere(config, change) {
  const w = project();
  write(w.main, 'concertino.config.json', JSON.stringify(config));
  w.change = change;
  return w;
}

for (const [name, config, change] of [
  ['spec provider none', { specProvider: { kind: 'none' } }, 'spec/changes/x'],
  ['a changeDir of its own', { specProvider: { kind: 'openspec', changeDir: 'work/plans/<CHANGE_NAME>' } }, 'work/plans/x'],
]) {
  test(name + ': the plan is found, revised, listed and built', () => {
    const w = elsewhere(config, change);
    checked(w);
    const plan = held(w, 'write plan', writePlan);
    record(w, 'plan');
    isDone(w, plan);
    reviewed(w, 'REFUTE', REFUTE);
    const revise = held(w, 'write revise');
    write(w.wt, `${change}/design.md`, 'two\n');
    record(w, 'revise');
    isDone(w, revise);
    reviewed(w, 'CONFIRM', [`finding=record:${change}/design.md`]);
    const list = held(w, 'write record-list');
    write(w.wt, `${change}/design.md`, 'corrected\n');
    record(w, 'record-list');
    isDone(w, list);
    held(w, 'spawn executor evaluator');
  });
}

// Only openspec's own folder holds no code: `spec/` and `src/` are where tests
// and source are, beside the change folders or around them.
for (const [name, config, change, code] of [
  ['spec provider none', { specProvider: { kind: 'none' } }, 'spec/changes/x', 'spec/models/a_spec.rb'],
  ['plans under src', { specProvider: { kind: 'none', changeDir: 'src/plans/<CHANGE_NAME>' } }, 'src/plans/x', 'src/b.js'],
  ['changes under src', { specProvider: { kind: 'openspec', changeDir: 'src/changes/<CHANGE_NAME>' } }, 'src/changes/x', 'src/b.js'],
]) {
  test(name + ': ' + code + ' is code, to building and to the review that read it', () => {
    const w = elsewhere(config, change);
    checked(w);
    writePlan(w);
    record(w, 'plan');
    reviewed(w, 'REFUTE', REFUTE);
    const revise = held(w, 'write revise');
    // A test edit is no revision of the plan.
    write(w.wt, code, 'first\n');
    record(w, 'revise');
    assert.match(done(w, revise.id).missing.join(), /changed planning documents/);
    fs.rmSync(path.join(w.wt, code));
    write(w.wt, `${change}/design.md`, 'two\n');
    isDone(w, revise);
    reviewed(w, 'CONFIRM');

    const build = held(w, 'spawn executor evaluator');
    spawned(w, 'executor', 'evaluator');
    write(w.wt, code, 'first\n');
    git(w.wt, 'add', code);
    git(w.wt, 'commit', '-q', '-m', 'only this');
    returned(w, 'executor');
    isDone(w, build);
    assert.strictEqual(gather(w.main, T).tree.hasCode, true);

    const evaluate = held(w, 'spawn evaluator evaluator');
    const passed = git(w.wt, 'rev-parse', 'HEAD');
    spawned(w, 'evaluator', 'evaluator');
    emit(w, ['verdict', `ticket=${T}`, 'role=evaluator', 'verdict=PASS', `ref=${report(w, 'passed')}`, 'head_sha=' + passed], w.wt);
    returned(w, 'evaluator');
    isDone(w, evaluate);
    assert.strictEqual(what(next(w)), 'spawn skeptic final', 'control: the pass covers the code');

    write(w.wt, code, 'later\n');
    git(w.wt, 'commit', '-q', '-m', 'later', code);
    assert.strictEqual(gather(w.main, T).changedSince(passed), true);
    assert.strictEqual(gather(w.main, T).covered.evaluator, false);
    assert.strictEqual(what(next(w)), 'resume evaluator evaluator', next(w).why);
  });
}

test('the configured base branch is the one code is compared with', () => {
  const w = project();
  checked(w);
  write(w.wt, 'src/b.js');
  git(w.wt, 'add', 'src/b.js');
  git(w.wt, 'commit', '-q', '-m', 'code');
  assert.strictEqual(gather(w.main, T).tree.hasCode, true, 'control: over origin/main');
  git(w.main, 'update-ref', 'refs/remotes/origin/dev', git(w.wt, 'rev-parse', 'HEAD'));
  write(w.main, 'concertino.config.json', '{"project":{"baseBranch":"dev"},"specProvider":{"kind":"openspec"}}');
  assert.strictEqual(gather(w.main, T).tree.hasCode, false);
});

test('a config that cannot be read, or names no plain planning folder, is a problem', () => {
  for (const text of ['{', '{"specProvider":{"changeDir":"<CHANGE_NAME>"}}', '{"specProvider":{"changeDir":"../x/<CHANGE_NAME>"}}']) {
    const w = project();
    checked(w);
    write(w.main, 'concertino.config.json', text);
    const action = next(w);
    assert.deepStrictEqual([action.action, action.inputs.options], ['raise', ['retry-problem', 'halt']], text + ' ' + action.why);
  }
});

// ---------- the owner's answers reach the step that applies them --------------
// Every `next` here is a new process, so each is also the fresh orchestrator of
// a run stopped after the action before.

// A question answered by the form, as the scripts leave it: raised stamped, the
// transcript and records `verify` reads, and the log's answer line.
function ruled(w, options, choose, role) {
  // `assert-phase.sh setup` looks for the marker on a drift question.
  const context = options === DRIFT ? ['context=TICKET-DRIFT-ESCALATION x'] : [];
  emit(w, ['escalation', '--raise-only', 'answer_via=form', `ticket=${T}`, 'role=' + (role || 'orchestrator'),
    'question=which', 'options=' + options, ...context]);
  const id = log(w).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
  answerForm(w.main, T, { id, options: options.split(','), choose });
  fs.appendFileSync(logFile(w), JSON.stringify({
    t: Date.now(), kind: 'escalation.answered', ticket: T, escalation_id: id,
    // `{ text }` is what the owner typed instead of choosing.
    answer: typeof choose === 'string' ? choose : choose.text, answer_source: 'owner',
  }) + '\n');
  return id;
}

// The ids a writing step is given, each of which `verify` answers for, and
// neither a value nor an id it was not given.
function given(w, expected, ids) {
  const action = next(w);
  assert.strictEqual(what(action), expected, action.why);
  assert.deepStrictEqual(action.inputs.questions, ids, expected);
  assert.strictEqual(action.inputs.answers, undefined, 'no answer value');
  for (const id of ids || []) {
    const r = spawnSync(process.execPath, [CLI, 'verify', id, '--out', w.main], { env: env(), encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(JSON.parse(r.stdout).answers.length, 1);
  }
  return action;
}

const DRIFT = 'proceed-as-written,proceed-with-restated-scope,halt';

test('a drift question the owner answers in their own words goes on, and the writing steps get its id', () => {
  const w = project();
  persistPremise(w, { verdict: 'material-drift' });
  record(w, 'premise');
  const id = ruled(w, DRIFT, { text: 'only do the CLI half, skip the docs' });
  held(w, 'run worktree');
  setUp(w);
  setupCheck(w);
  given(w, 'write plan', [id]);
});

test('no other typed drift answer goes on: a driver\'s, an empty one, one that says halt, or a batch', () => {
  const said = (answerSource, answer, extra) => {
    const w = project();
    persistPremise(w, { verdict: 'material-drift' });
    record(w, 'premise');
    const q = extra ? ['sub_questions=' + JSON.stringify([{ question: 'q', options: DRIFT.split(',') }])]
      : ['options=' + DRIFT];
    emit(w, ['escalation', '--raise-only', `ticket=${T}`, 'role=orchestrator', 'question=which', ...q]);
    const id = log(w).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
    fs.appendFileSync(logFile(w), JSON.stringify({
      t: Date.now(), kind: 'escalation.answered', ticket: T, escalation_id: id, answer_source: answerSource,
      ...(extra ? { sub_answers: JSON.stringify([answer]) } : { answer }),
    }) + '\n');
    return what(next(w));
  };
  assert.strictEqual(said('owner', 'only the CLI half'), 'run worktree');
  assert.strictEqual(said('driver', 'only the CLI half'), 'raise');
  assert.strictEqual(said('owner', '   '), 'raise');
  assert.strictEqual(said('owner', 'Halt, wrong ticket'), 'raise');
  assert.strictEqual(said('owner', 'halt'), 'finished');
  assert.strictEqual(said('owner', 'only the CLI half', true), 'raise');
});

test('a drift ruling given before run.start reaches every writing step after it', () => {
  const w = project();
  persistPremise(w, { verdict: 'material-drift' });
  record(w, 'premise');
  const id = ruled(w, DRIFT, 'proceed-with-restated-scope');
  assert.strictEqual(what(next(w)), 'run worktree');
  setUp(w);
  assert.strictEqual(what(next(w)), 'run setup-check');
  setupCheck(w);
  given(w, 'write plan', [id]);
  writePlan(w);
  given(w, 'write plan', [id]);
  record(w, 'plan');
  reviewed(w, 'REFUTE', REFUTE);
  given(w, 'write revise', [id]);
  write(w.wt, `${CHANGE}/design.md`, 'two\n');
  record(w, 'revise');
  reviewed(w, 'CONFIRM', [`finding=record:${CHANGE}/design.md`]);
  given(w, 'write record-list', [id]);
});

test('a planning escalation reaches the step after a restart, and the ones after its record', () => {
  const w = project();
  checked(w);
  given(w, 'write plan', undefined);
  writePlan(w);
  const id = ruled(w, 'add-it,do-without', 'do-without');
  given(w, 'write plan', [id]);
  record(w, 'plan');
  reviewed(w, 'REFUTE', REFUTE);
  given(w, 'write revise', [id]);
});

test('a design ticket restarted before triage has every batch\'s answers, and a follow-up\'s', () => {
  const w = project();
  checked(w, { type: 'design' });
  QUESTIONS(w);
  const first = ruled(w, 'a,b', 'a');
  given(w, 'write design-questions', [first]);
  const second = ruled(w, 'c,d', 'c');
  record(w, 'design-questions');
  given(w, 'write design-triage', [first, second]);
  const followUp = ruled(w, 'fold-in,standalone,discard', 'fold-in');
  given(w, 'write design-triage', [first, second, followUp]);
  write(w.wt, `${CHANGE}/design-triage.md`, triage(['fold-in'], 'build'));
  record(w, 'design-triage');
  given(w, 'write plan', [first, second, followUp]);
});

test('an added scope\'s follow-up answer reaches the revision of the replan', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'CONFIRM');
  emit(w, ['pr', `ticket=${T}`, 'role=orchestrator', 'url=https://example.invalid/1', 'label=x']);
  const id = ruled(w, 'fold-in,standalone,discard', 'fold-in');
  write(w.wt, `${CHANGE}/tasks.md`, '- [ ] one\n- [ ] two\n');
  record(w, 'replan');
  reviewed(w, 'REFUTE', REFUTE);
  given(w, 'write revise', [id]);
});

test('an answer of an abandoned delivery is not handed to the new one', () => {
  const w = project();
  persistPremise(w, { verdict: 'material-drift' });
  record(w, 'premise');
  ruled(w, DRIFT, 'halt');
  newDelivery(w);
  given(w, 'write premise', undefined);
});

test('the prompt has every writing step read the ids it is given', () => {
  const flat = fs.readFileSync(path.join(ROOT, 'core', 'roles', 'orchestrator.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(flat, /\| `write` \| First run `concertino verify <id>` for each of `inputs\.questions`/);
  assert.match(flat, /use the id `next` names: `inputs\.escalation_id` of a `wait`, or `inputs\.questions` of a `write`/);
  for (const name of ['plan', 'design-questions', 'design-triage']) {
    const text = fs.readFileSync(path.join(ROOT, 'lib', 'next', 'procedures', name + '.md'), 'utf8');
    assert.ok(text.includes('`inputs.questions`'), name);
  }
});

// A sub-agent's own answer goes back to that sub-agent, until it has taken it.
const has = (action, id) => (action.inputs.answers || []).some((a) => a.escalation_id === id)
  || action.inputs.escalation_id === id;

test('a design reviewer\'s answered question is handed on until a verdict follows', () => {
  for (const returnsEscalation of [false, true]) {
    const w = project();
    checked(w);
    writePlan(w);
    record(w, 'plan');
    spawned(w, 'skeptic', 'design');
    if (returnsEscalation) verdict(w, 'ESCALATION');
    returned(w, 'skeptic');
    const id = ruled(w, 'a,b', 'a', 'skeptic');
    for (let i = 0; i < 2; i++) {
      const action = next(w);
      assert.strictEqual(what(action), 'spawn skeptic design', action.why);
      assert.ok(has(action, id), 'spawn ' + i);
      spawned(w, 'skeptic', 'design');
      returned(w, 'skeptic');
    }
  }
});

test('in a replan an executor\'s answered question is handed on through its failed runs', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'CONFIRM');
  record(w, 'replan');
  reviewed(w, 'CONFIRM');
  spawned(w, 'executor', 'evaluator');
  returned(w, 'executor', 'error');
  const id = ruled(w, 'a,b', 'a', 'executor');
  for (let i = 0; i < 2; i++) {
    const action = next(w);
    assert.strictEqual(what(action).split(' ')[1], 'executor', action.why);
    assert.ok(has(action, id), 'run ' + i);
    spawned(w, 'executor', 'evaluator');
    returned(w, 'executor', 'error');
  }
});

// A writing step may ask and then record: the answer still counts.
function ended(w) {
  const action = next(w);
  assert.deepStrictEqual([action.action, action.inputs.status], ['finished', 'halted'], action.why);
  isDone(w, action);
}

test('a halt given during a writing step holds after the step is recorded', () => {
  const premise = project();
  persistPremise(premise);
  answer(premise, raise(premise, 'retry-step,halt'), 'halt');
  record(premise, 'premise');
  ended(premise);

  const plan = project();
  checked(plan);
  writePlan(plan);
  answer(plan, raise(plan, 'a,halt'), 'halt');
  record(plan, 'plan');
  ended(plan);

  const questions = project();
  checked(questions, { type: 'design' });
  QUESTIONS(questions);
  answer(questions, raise(questions, 'a,halt'), 'halt');
  record(questions, 'design-questions');
  ended(questions);
});

// A refused plan whose revise step asked and then recorded.
function askedWhileRevising(ask) {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'REFUTE', REFUTE);
  ask(w);
  write(w.wt, `${CHANGE}/design.md`, 'two\n');
  record(w, 'revise');
  return w;
}
const GATE = 'proceed-to-execution,extend-design-gate,halt';

test('a gate answer given while revising holds after the step is recorded', () => {
  ended(askedWhileRevising((w) => answer(w, raise(w, GATE), 'halt')));

  const extended = askedWhileRevising((w) => answer(w, raise(w, GATE), 'extend-design-gate'));
  const grant = held(extended, 'run design');
  script(extended, 'emit-event.sh', grant.inputs.argv.slice(1));
  isDone(extended, grant);
  assert.strictEqual(what(next(extended)), 'spawn skeptic design');

  // The owner's form answer, and the log line that closes the question.
  const passed = askedWhileRevising((w) => answer(w, answerForm(w.main, T, {
    options: GATE.split(','), choose: 'proceed-to-execution', head: git(w.wt, 'rev-parse', 'HEAD'),
  }).id, 'proceed-to-execution'));
  assert.strictEqual(what(next(passed)), 'spawn executor evaluator', next(passed).why);
});

test('no record, no progress: a record with nothing behind it names the step again, three times at most', () => {
  const w = project();
  record(w, 'premise');
  record(w, 'premise');
  assert.strictEqual(what(next(w)), 'write premise');
  record(w, 'premise');
  const stuck = held(w, 'raise');
  assert.deepStrictEqual(stuck.inputs.options, ['retry-step', 'halt']);
  const id = raise(w, 'retry-step,halt');
  isDone(w, stuck);
  held(w, 'wait');
  answer(w, id, 'retry-step');
  assert.strictEqual(what(next(w)), 'write premise');
  record(w, 'premise');
  assert.strictEqual(what(next(w)), 'raise', 'a new failure asks again');
});

test('an unusable premise record is never read into a command', () => {
  for (const branch of ['feature/x/CON-8', 'feature/$(id)/CON-7', 'feature/x/../CON-7', '-x/CON-7', 'a b/CON-7']) {
    const w = project();
    persistPremise(w, { branch });
    record(w, 'premise');
    assert.strictEqual(what(next(w)), 'write premise', branch);
  }
});

test('material drift asks first; only an answer to go on gives a worktree, and halt ends the run', () => {
  const w = project();
  persistPremise(w, { verdict: 'material-drift' });
  record(w, 'premise');
  const drift = held(w, 'raise');
  assert.strictEqual(drift.inputs.context_kind, 'ticket-drift');
  assert.deepStrictEqual(drift.inputs.options, ['proceed-as-written', 'proceed-with-restated-scope', 'halt']);
  const options = 'proceed-as-written,proceed-with-restated-scope,halt';
  const bare = project();
  persistPremise(bare, { verdict: 'material-drift' });
  record(bare, 'premise');
  const unmarked = next(bare);
  raise(bare, options);
  assert.match(done(bare, unmarked.id).missing.join(), /TICKET-DRIFT-ESCALATION/);
  const id = raise(w, options, 'TICKET-DRIFT-ESCALATION x');
  isDone(w, drift);
  const waiting = held(w, 'wait');
  answer(w, id, 'proceed-as-written');
  isDone(w, waiting);
  assert.strictEqual(what(next(w)), 'run worktree');

  const halted = project();
  persistPremise(halted, { verdict: 'material-drift' });
  record(halted, 'premise');
  answer(halted, raise(halted, options, 'TICKET-DRIFT-ESCALATION x'), 'halt');
  const end = next(halted);
  assert.deepStrictEqual([end.action, end.inputs.status], ['finished', 'halted'], end.why);
  isDone(halted, end);
});

test('a failed setup check asks, and retry-step runs it again', () => {
  const w = project();
  persistPremise(w);
  record(w, 'premise');
  setUp(w);
  const fail = () => emit(w, ['gate.result', `ticket=${T}`, 'gate=phase:setup', 'status=fail']);
  fail();
  held(w, 'raise');
  answer(w, raise(w, 'retry-step,halt'), 'retry-step');
  assert.strictEqual(what(next(w)), 'run setup-check');
  fail();
  assert.strictEqual(what(next(w)), 'raise');
});

test('rounds used up: the owner is asked, an extension is granted by a run, and only then revised', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'REFUTE', REFUTE);
  write(w.wt, `${CHANGE}/design.md`, 'two\n');
  record(w, 'revise');
  reviewed(w, 'REFUTE', REFUTE);
  const spent = held(w, 'raise design');
  assert.deepStrictEqual(spent.inputs.options, ['proceed-to-execution', 'extend-design-gate', 'halt']);
  const id = raise(w, 'proceed-to-execution,extend-design-gate,halt');
  held(w, 'wait');
  // An answer that is not the owner's form answer never passes the gate.
  answer(w, id, 'proceed-to-execution');
  assert.strictEqual(what(next(w)), 'raise design');
  answer(w, raise(w, 'proceed-to-execution,extend-design-gate,halt'), 'extend-design-gate');
  const grant = held(w, 'run design');
  script(w, 'emit-event.sh', grant.inputs.argv.slice(1));
  isDone(w, grant);
  assert.strictEqual(what(next(w)), 'write revise');
});

test('a reviewer with no verdict, or one that does not count, is run again three times at most', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  for (let i = 0; i < 2; i++) {
    spawned(w, 'skeptic', 'design');
    returned(w, 'skeptic');
    assert.strictEqual(what(next(w)), 'spawn skeptic design');
  }
  write(w.wt, 'stray.txt');
  spawned(w, 'skeptic', 'design');
  verdict(w, 'CONFIRM');
  returned(w, 'skeptic');
  const stuck = held(w, 'raise design');
  assert.deepStrictEqual(stuck.inputs.options, ['retry-review', 'halt']);
});

test('a carried refusal adds the fixes and builds, with no other review and no question', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  const small = ['finding=behaviour:src/a.js', 'fix=return early'];
  const text = (n) => ['## Skeptic Report', '', '### Prior change requests', '- skeptic-design-1.md #1: RESOLVED — done',
    '', '### Criterion drift', 'unchanged', '', '### Verdict: REFUTE', '', '### Change Requests', '',
    '1. [behaviour] thing ' + n, '', '### Non-blocking notes', '- a note', ''].join('\n');
  reviewed(w, 'REFUTE', small, text(1));
  write(w.wt, `${CHANGE}/design.md`, 'two\n');
  record(w, 'revise');
  reviewed(w, 'REFUTE', small, text(2));
  assert.strictEqual(log(w).filter((e) => e.kind === 'verdict').pop().carried, true);
  const fix = held(w, 'write fix-tasks', (p) => write(p.wt, `${CHANGE}/tasks.md`, '- [ ] one\n- [ ] F1\n'));
  record(w, 'fix-tasks');
  isDone(w, fix);
  held(w, 'spawn executor evaluator');
});

test('a code edit while the list is applied goes to the owner; a change the list may not make is reviewed', () => {
  const confirmed = () => {
    const w = project();
    checked(w);
    writePlan(w);
    record(w, 'plan');
    reviewed(w, 'CONFIRM', [`finding=record:${CHANGE}/design.md`]);
    return w;
  };
  const code = confirmed();
  write(code.wt, 'src/a.js', 'edited\n');
  record(code, 'record-list');
  const asked = held(code, 'raise');
  assert.deepStrictEqual(asked.inputs.options, ['retry-step', 'halt']);

  const ticket = confirmed();
  write(ticket.wt, `${CHANGE}/ticket.md`, `# ${T}: another goal\n`);
  record(ticket, 'record-list');
  assert.strictEqual(what(next(ticket)), 'spawn skeptic design');
});

const QUESTIONS = (w) => {
  planFiles(w, 'design');
  write(w.wt, `${CHANGE}/ticket.md`, `# ${T}: a change\n\n## Open questions\n- a\n- b\n- c\n- d\n- e\n`);
};

// A design ticket up to its triage, with questions in two batches, stopped between.
function designTicket() {
  const w = project();
  checked(w, { type: 'design' });
  const questions = held(w, 'write design-questions', QUESTIONS);
  const first = raise(w, 'a,b');
  held(w, 'wait');
  answer(w, first, 'a');
  assert.strictEqual(what(next(w)), 'write design-questions', 'stopped between two batches');
  const second = raise(w, 'c,d');
  record(w, 'design-questions');
  isDone(w, questions);
  held(w, 'wait');
  answer(w, second, 'c');
  return w;
}

const triage = (lines, outcome) => lines.map((l) => '- q: a -> ' + l).join('\n') + '\nOutcome: ' + outcome + '\n';

test('a design ticket with nothing to build is finished, with no reviewer or executor', () => {
  const w = designTicket();
  const sorted = held(w, 'write design-triage', (p) => write(p.wt, `${CHANGE}/design-triage.md`,
    triage(['discard', 'standalone CON-9'], 'no-code')));
  // A record that does not agree with itself is not usable.
  for (const bad of [triage(['fold-in'], 'no-code'), triage(['discard'], 'build'), triage(['standalone'], 'no-code'), 'Outcome: no-code\n']) {
    write(w.wt, `${CHANGE}/design-triage.md`, bad);
    record(w, 'design-triage');
    assert.notStrictEqual(what(next(w)), 'finished', bad);
  }
  answer(w, raise(w, 'retry-step,halt'), 'retry-step');
  write(w.wt, `${CHANGE}/design-triage.md`, triage(['discard', 'standalone CON-9'], 'no-code'));
  record(w, 'design-triage');
  isDone(w, sorted);
  const action = next(w);
  assert.deepStrictEqual([action.action, action.inputs.next_part, action.inputs.status],
    ['finished', 'cleanup (not covered)', undefined], action.why);
  assert.deepStrictEqual(next(w), action);
  isDone(w, action);
});

test('a design ticket with a fold-in plans that scope, then builds', () => {
  const w = designTicket();
  const sorted = held(w, 'write design-triage');
  write(w.wt, `${CHANGE}/design-triage.md`, triage(['fold-in', 'discard'], 'build'));
  record(w, 'design-triage');
  isDone(w, sorted);
  const plan = held(w, 'write plan');
  assert.match(plan.inputs.triage, /design-triage\.md$/);
  write(w.wt, `${CHANGE}/design.md`);
  record(w, 'plan');
  isDone(w, plan);
  reviewed(w, 'CONFIRM');
  held(w, 'spawn executor evaluator');
});

test('a replan with a pull request open is reviewed again before anything else', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'CONFIRM');
  emit(w, ['pr', `ticket=${T}`, 'role=orchestrator', 'url=https://example.invalid/1', 'label=x']);
  record(w, 'replan');
  reviewed(w, 'CONFIRM');
  assert.strictEqual(what(next(w)).split(' ')[1], 'executor');
});

test('every step has a procedure of 200 words or fewer', () => {
  const dir = path.join(ROOT, 'lib', 'next', 'procedures');
  const steps = ['premise', 'plan', 'revise', 'fix-tasks', 'record-list', 'design-questions', 'design-triage'];
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), steps.map((s) => s + '.md').sort());
  for (const step of steps) {
    const text = fs.readFileSync(path.join(dir, step + '.md'), 'utf8');
    const words = text.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 200, step + ' has ' + words + ' words');
    assert.ok(text.includes('label=step-' + step + '`'), step + ' records its step');
  }
});

test('the premise procedure sets In Progress after the fetch and the dispatch check', () => {
  const text = fs.readFileSync(path.join(ROOT, 'lib', 'next', 'procedures', 'premise.md'), 'utf8');
  assert.match(text, /After the fetch, and after the follow-up dispatch check where "This project" has one, set the ticket to \*In Progress\*/);
});

test('the premise record is written apart and copied, persisted and removed in one call', () => {
  const text = fs.readFileSync(path.join(ROOT, 'lib', 'next', 'procedures', 'premise.md'), 'utf8');
  assert.match(text, /write a new file in a `mktemp -d` folder/);
  assert.match(text, /in one shell call, `cp "<that file>" premise-validation\.md; scripts\/concertino\/persist-evidence\.sh "<TICKET>" premise-validation\.md; rm -f premise-validation\.md`/);
  assert.doesNotMatch(text, /write `premise-validation\.md`/);
});

// ---------- a new delivery ----------------------------------------------------

const newDelivery = (w) => emit(w, ['evidence', `ticket=${T}`, 'role=orchestrator', 'ref=new-delivery', 'label=new-delivery']);

test('a halt in setup holds across a restart, and a new delivery starts over', () => {
  const w = project();
  persistPremise(w, { verdict: 'material-drift' });
  record(w, 'premise');
  answer(w, raise(w, 'proceed-as-written,proceed-with-restated-scope,halt', 'TICKET-DRIFT-ESCALATION x'), 'halt');
  ended(w);
  // The ticket is fixed and the premise recorded again: still halted.
  persistPremise(w);
  record(w, 'premise');
  ended(w);
  newDelivery(w);
  const premise = held(w, 'write premise');
  record(w, 'premise');
  isDone(w, premise);
  assert.strictEqual(what(next(w)), 'run worktree');
});

test('a halt in building holds across a restart, and a new delivery passes no gate by itself', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'CONFIRM');
  spawned(w, 'executor', 'evaluator');
  returned(w, 'executor');
  answer(w, raise(w, 'retry-executor,halt'), 'halt');
  ended(w);
  ended(w);
  newDelivery(w);
  const premise = held(w, 'write premise');
  record(w, 'premise');
  isDone(w, premise);
  const worktree = held(w, 'run worktree');
  emit(w, ['run.start', `ticket=${T}`, `worktree=${w.wt}`, 'branch=' + BRANCH, 'speed=default',
    'dev_port=5001', 'backend_port=8001']);
  isDone(w, worktree);
  const check = held(w, 'run setup-check');
  setupCheck(w);
  isDone(w, check);
  const plan = held(w, 'write plan');
  record(w, 'plan');
  isDone(w, plan);
  // The earlier confirmation is of the earlier run.
  reviewed(w, 'CONFIRM');
  held(w, 'spawn executor evaluator');
});

test('a new delivery of a halted run whose worktree is gone is set up, not raised as a problem', () => {
  const w = project();
  checked(w);
  answer(w, raise(w, 'a,halt'), 'halt');
  git(w.main, 'worktree', 'remove', '--force', w.wt);
  newDelivery(w);
  assert.strictEqual(what(next(w)), 'write premise', next(w).why);
});

test('a delivered ticket is finished as delivered, and set up again only as a new delivery', () => {
  const w = project();
  checked(w);
  writePlan(w);
  record(w, 'plan');
  reviewed(w, 'CONFIRM');
  emit(w, ['run.end', `ticket=${T}`, 'role=script', 'status=delivered']);
  git(w.main, 'worktree', 'remove', '--force', w.wt);
  const over = next(w);
  assert.deepStrictEqual([over.action, over.inputs.status], ['finished', 'delivered'], over.why);
  assert.deepStrictEqual(next(w), over);
  newDelivery(w);
  assert.strictEqual(what(held(w, 'write premise')), 'write premise');
});

test('the premise procedure says where the run\'s speed comes from', () => {
  const text = fs.readFileSync(path.join(ROOT, 'lib', 'next', 'procedures', 'premise.md'), 'utf8');
  assert.match(text, /Speed: the `SPEED` input, else `default`\./);
});

const template = fs.readFileSync(path.join(ROOT, 'core', 'roles', 'orchestrator.md'), 'utf8');

test('the prompt keeps every value the deleted sections carried', () => {
  for (const placeholder of ['{{block:followUpDispatch}}', '{{block:ticketProvider}}', '{{block:siblingScope}}',
    '{{block:branchNaming}}', '{{var:project.baseBranch}}', '{{var:agentMerge.enabled}}', '{{block:docsOrchestrator}}',
    '{{block:specScaffold}}', '{{block:specArtifacts}}', '{{var:budgets.skepticDesignRounds}}']) {
    assert.ok(template.includes(placeholder), placeholder);
  }
});

test('the rendered prompt persists planning artifacts and names no deleted step', () => {
  const configLib = require('../lib/config');
  const renderLib = require('../lib/cli/render');
  const rendered = renderLib.renderBody(template, configLib.withDefaults({
    harnesses: ['claude-code'], project: { name: 'fixture', baseBranch: 'main' },
    ticketProvider: { kind: 'linear', idExample: 'ABC-1' }, specProvider: { kind: 'openspec' },
    worktree: { ports: { frontendBase: 5173, backendBase: 8080 } }, gates: [{ name: 'test', when: 'always', command: 'true' }],
  }));
  const loop = rendered.slice(rendered.indexOf('## The loop'), rendered.indexOf('## A verdict counts only'));
  assert.ok(loop.includes('scripts/concertino/persist-evidence.sh "$TICKET_ID" "<path to the artifact>"'));
  assert.ok(loop.includes('scripts/concertino/emit-event.sh evidence \\\n  ticket=$TICKET_ID role=orchestrator ref=<persisted path>'));
  const flat = loop.replace(/\s+/g, ' ');
  for (const said of ['Before each design skeptic spawn', 'after `fix-tasks` or `record-list`', 'on a `no-code` finish']) {
    assert.ok(flat.includes(said), said);
  }
  assert.doesNotMatch(rendered, /Phase 1|Design-ticket Planning|Setup step|## Setup|Building and review|\{\{/);
  for (const said of ['**A new delivery.**', '(not `RESUME`, warm or cold, and not Address-Failure)',
    'ref=new-delivery label=new-delivery', 'Never record it at any other time']) {
    assert.ok(flat.includes(said), said);
  }
});

// ---------- made-up states ----------------------------------------------------

const { decide } = require('../lib/next/decide');
const { gateStatus } = require('../lib/next/facts');
const { inferOwner } = require('../lib/next/replay');

const dir = fs.realpathSync(mkTmpDir('con343-states-'));
const HEAD = 'a'.repeat(40);
const made = (name) => write(dir, name, name);
const evidence = (step) => ({ kind: 'evidence', role: 'orchestrator', label: 'step-' + step });
const design = (value, over) => Object.assign(
  { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: value, head_sha: HEAD, ref: made(value + '.md'), clean: true }, over);
const spawn = (agent, gate) => ({ kind: 'agent.spawn', agent, agent_id: agent + '-1', gate });
const back = (agent, outcome) => ({ kind: 'agent.return', role: 'orchestrator', agent, agent_id: agent + '-1', outcome: outcome || 'finished' });
const ran = (agent, gate, outcome) => [spawn(agent, gate), back(agent, outcome)];

function state(events, over) {
  const all = events.flat(Infinity).map((e, i) => Object.assign({ t: i * 1000000 }, e));
  const owner = inferOwner(all, gateStatus(all, [dir]));
  const built = Object.assign({
    ticket: 'CON-1', events: all, gates: owner.gates, ownerCleared: owner.ownerCleared,
    covered: { evaluator: true, final: true }, changedSince: () => false, isBehind: () => true,
    hasReport: (e) => !!e.ref, tree: { dirty: false, outside: false, hasCode: true },
    limits: { design: 2, evaluator: 3, final: 2 }, secondReview: false, models: {}, head: HEAD, worktree: '/w/x',
    branch: 'b', problem: null, planningChanges: () => ['openspec/changes/x/design.md'], recordProblem: () => '',
    premise: null, premisePath: null, changeDir: '/w/x/openspec/changes/x', planned: true, triage: null,
  }, over);
  return built;
}
const start = { kind: 'run.start' };

// A plan confirmed, built and reviewed, then revised for added scope.
const REVIEWED = [start, design('CONFIRM'), ran('executor'), ran('evaluator'),
  { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: HEAD, ref: made('pass.md'), clean: true },
  ran('skeptic', 'final'),
  { kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', head_sha: HEAD, ref: made('final.md'), clean: true }];
const OVERRIDE = [design('REFUTE', { ref: made('refused.md') }),
  { kind: 'escalation.raised', role: 'orchestrator', escalation_id: 'q', options: 'proceed-to-execution,halt' },
  { kind: 'escalation.answered', escalation_id: 'q', answer: 'proceed-to-execution', answer_source: 'human' }];
const AGAIN = {
  CONFIRM: [design('CONFIRM', { ref: made('again.md') })],
  carried: [design('REFUTE', { carried: true, ref: made('carried.md') }), evidence('fix-tasks')],
  override: OVERRIDE,
};

for (const [name, verdictAgain] of Object.entries(AGAIN)) {
  for (const pr of [[], [{ kind: 'pr' }]]) {
    test('replan, ' + name + (pr.length ? ', pull request open' : ', no pull request')
      + ': the executor runs once, then both reviews', () => {
      const replanned = [REVIEWED, pr, evidence('replan')];
      assert.strictEqual(what(decide(state(replanned))), 'spawn skeptic design');
      const passed = [replanned, ran('skeptic', 'design'), verdictAgain];
      assert.strictEqual(what(decide(state(passed))), 'resume executor evaluator');
      const failed = [passed, ran('executor', 'evaluator', 'error')];
      assert.strictEqual(what(decide(state(failed))), 'resume executor evaluator', 'still owed');
      assert.strictEqual(what(decide(state([failed, ran('executor', 'evaluator', 'empty'), ran('executor', 'evaluator', 'error')]))), 'raise');
      const built = [passed, ran('executor', 'evaluator')];
      assert.strictEqual(what(decide(state(built))), 'resume evaluator evaluator');
      const evaluated = [built, ran('evaluator'),
        { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: HEAD, ref: made('pass2.md'), clean: true }];
      assert.strictEqual(what(decide(state(evaluated))), 'spawn skeptic final');
      const end = decide(state([evaluated, ran('skeptic', 'final'),
        { kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', head_sha: HEAD, ref: made('final2.md'), clean: true }]));
      assert.deepStrictEqual(pr.length ? [end.covered, end.part] : [end.action], pr.length ? [false, 'delivery'] : ['finished'], end.why);
    });
  }
}

test('lists that keep leading to another design review end with the owner', () => {
  const listed = (n) => design('CONFIRM', { ref: made(`list${n}.md`), findings: [{ class: 'record', files: ['x'] }] });
  const round = (n) => [ran('skeptic', 'design'), listed(n), evidence('record-list')];
  const over = { recordProblem: () => 'no' };
  assert.strictEqual(what(decide(state([start, evidence('plan'), round(1), round(2), round(3)], over))), 'spawn skeptic design');
  assert.strictEqual(what(decide(state([start, evidence('plan'), round(1), round(2), round(3), round(4)], over))), 'raise');
});

// ---------- the planning sweep ------------------------------------------------
// Whatever the writer and the design reviewer keep doing, following `next` never
// names an executor before the design gate passed, and ends in a question,
// `finished` or building in bounded steps.

const WRITES = ['complete', 'record only'];
const REVIEWS = ['confirm', 'confirm with a list', 'refuse', 'refuse carried', 'silent', 'no report', 'unclean', 'blocker', 'asks'];

function follow(w, action, habit) {
  w.n += 1;
  const name = 'v' + w.n + '.md';
  if (action.action === 'write') {
    const step = action.role;
    if (habit.write === 'complete') {
      w.docs += 1;
      if (step === 'premise') w.premise = { verdict: habit.drift, type: habit.type, branch: 'b', speed: 'default' };
      if (step === 'plan') w.planned = true;
      if (step === 'design-triage') w.triage = { outcome: habit.outcome, path: '/w/x/t.md' };
    }
    if (step === 'design-questions') w.events.push({ kind: 'escalation.raised', role: 'orchestrator', escalation_id: 'q' + w.n, options: 'a,b' });
    w.events.push(evidence(step));
    return true;
  }
  if (action.action === 'run') {
    if (action.role === 'worktree') w.events.push(start);
    else if (action.role === 'setup-check') w.events.push({ kind: 'gate.result', gate: 'phase:setup', status: habit.check });
    else w.events.push({ kind: 'budget.grant', gate: 'design', rounds: 1 });
    return true;
  }
  if (action.action === 'wait' && action.inputs.for === 'answer') {
    const open = w.events.find((e) => e.kind === 'escalation.raised' && e.escalation_id === action.inputs.escalation_id);
    w.events.push({ kind: 'escalation.answered', escalation_id: open.escalation_id, answer: 'a', answer_source: 'human' });
    return true;
  }
  if (action.action === 'spawn' && action.role === 'skeptic') {
    w.events.push(spawn('skeptic', 'design'));
    const said = (value, over) => w.events.push(design(value, Object.assign({ ref: made(name), docs: w.docs }, over)));
    if (habit.review === 'confirm') said('CONFIRM');
    if (habit.review === 'confirm with a list') said('CONFIRM', { findings: [{ class: 'record', files: ['x'] }] });
    if (habit.review === 'refuse') said('REFUTE');
    if (habit.review === 'refuse carried') said('REFUTE', { carried: true });
    if (habit.review === 'no report') said('CONFIRM', { ref: '' });
    if (habit.review === 'unclean') said('CONFIRM', { clean: false });
    if (habit.review === 'blocker') said('BLOCKER');
    if (habit.review === 'asks') w.events.push({ kind: 'escalation.raised', role: 'skeptic', escalation_id: 's' + w.n, options: 'a,b' });
    w.events.push(back('skeptic'));
    return true;
  }
  return false;
}

test('planning sweep: no executor before the gate, and every habit ends', () => {
  let states = 0;
  let built = 0;
  const habits = [];
  for (const write_ of WRITES) {
    for (const review of REVIEWS) {
      for (const type of ['feature', 'design']) {
        for (const extra of [{}, { drift: 'material-drift' }, { check: 'fail' }, { outcome: 'no-code' }]) {
          habits.push(Object.assign({ write: write_, review, type, drift: 'no-drift', check: 'pass', outcome: 'build' }, extra));
        }
      }
    }
  }
  for (const habit of habits) {
    const w = { events: [], docs: 0, n: 0, premise: null, planned: false, triage: null };
    const trace = [];
    let ended = false;
    for (let step = 0; step < 40 && !ended; step++) {
      const started = w.events.includes(start);
      const s = state(w.events, {
        premise: w.premise, planned: w.planned, triage: w.triage, worktree: started ? '/w/x' : '',
        head: started ? HEAD : '', tree: { dirty: false, outside: false, hasCode: false },
        planningChanges: (tree) => (Number(tree) < w.docs ? ['openspec/changes/x/design.md'] : []),
        covered: { evaluator: false, final: false },
      });
      // The tree of a verdict is the count of the documents it read.
      for (const e of s.events) if (e.docs !== undefined) e.tree = String(e.docs);
      const action = decide(s);
      states++;
      assert.deepStrictEqual(decide(s), action);
      trace.push(what(action));
      if (action.role === 'executor') {
        assert.ok(['ok', 'override'].includes(s.gates.design), 'an executor before the gate: ' + JSON.stringify([habit, trace]));
        ended = true;
        built++;
      } else if (action.action === 'raise' || action.action === 'finished') ended = true;
      else assert.ok(follow(w, action, habit), 'no way on: ' + JSON.stringify([habit, trace]));
    }
    assert.ok(ended, 'no end: ' + JSON.stringify([habit, trace.slice(0, 20)]));
  }
  assert.ok(states > 500, String(states));
  // The habits that can get there do: a writer that completes, with each of the
  // three passing reviews, for a feature twice and a design ticket once.
  assert.strictEqual(built, 9);
});
