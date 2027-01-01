'use strict';

// CON-340: `concertino rule`, one test per accepted rule and per refusal, and
// that a driver ruling never stands for the owner. Real subprocesses on
// temporary projects.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');
const store = require('../lib/ui/store');
const E = require('../lib/ui/escalations');
const { buildEscalationHistory } = require('../lib/ui/screens/fleet/metrics');

const T = 'CON-1';
const TRIAGE = 'fold-in,standalone,discard';
const FINAL = 'proceed-to-delivery,extend-final-gate,halt';
const DESIGN = 'proceed-to-execution,extend-design-gate,halt';
const EVALUATOR = 'proceed-past-evaluation,extend-evaluator-gate,halt';
const GATE_VERDICTS = path.join(F.CORE, 'lib', 'gate-verdicts.cjs');

const topology = (root, value) => F.emit(root, ['run.topology', 'ticket=' + T, 'role=orchestrator', 'topology=' + value]);
const runDir = (root) => path.join(root, '.concertino', 'runs', T);
const logFile = (root) => path.join(runDir(root), 'events.jsonl');
const answerFile = (root) => path.join(runDir(root), 'answer.json');
const answered = (root) => F.records(root, T);
const rule = (root, id, option, reason = 'because') => F.cli(root, ['rule', id, option, '--reason', reason]);

// A spawned run with one open escalation.
function run(options, opts = {}) {
  const root = F.project();
  const id = F.escalate(root, T, Object.assign({ options }, opts));
  if (opts.topology !== null) topology(root, opts.topology || 'spawned');
  return { root, id };
}

const raiseAgain = (root, options) => F.escalate(root, T, { options });
const answerAs = (root, id, value) => F.cli(root, ['answer', T, value, '--escalation-id', id, '--channel=chat']);

function refused(root, r, pattern, status = 1) {
  assert.strictEqual(r.status, status, r.stdout + r.stderr);
  assert.match(r.stderr, /nothing was recorded/);
  if (pattern) assert.match(r.stderr, pattern);
  assert.strictEqual(answered(root).filter((e) => e.answer_source === 'driver').length, 0);
}

function ownersToDecide(options, option, opts) {
  const { root, id } = run(options, opts);
  refused(root, rule(root, id, option), /the owner must decide/);
  assert.strictEqual(fs.existsSync(answerFile(root)), false);
}

function accepted(root, id, option) {
  const r = rule(root, id, option, 'narrow and precedented');
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const hits = answered(root).filter((e) => e.escalation_id === id);
  assert.strictEqual(hits.length, 1);
  assert.strictEqual(hits[0].answer, option);
  assert.strictEqual(hits[0].answer_source, 'driver');
  assert.strictEqual(hits[0].resolution_channel, 'cli');
  assert.strictEqual(hits[0].role, 'script');
  assert.strictEqual(hits[0].reason, 'narrow and precedented');
  assert.strictEqual(fs.existsSync(path.join(runDir(root), 'rule.lock')), false);
}

for (const [options, option] of [[TRIAGE, 'fold-in'], [TRIAGE, 'standalone'], [TRIAGE, 'discard'],
  [DESIGN, 'extend-design-gate'], [EVALUATOR, 'extend-evaluator-gate'], [FINAL, 'extend-final-gate']]) {
  test('accepts ' + option, () => {
    const { root, id } = run(options);
    accepted(root, id, option);
  });
}

// CON-370: with a plan fix unchecked `next` offers no pass, and the two options
// left match no rule: the extra round is the owner's.
test('refuses the evaluator budget question asked with a plan fix unchecked', () => {
  for (const option of ['extend-evaluator-gate', 'halt']) ownersToDecide('extend-evaluator-gate,halt', option);
});

for (const [name, options, option] of [
  ['passing the design gate', DESIGN, 'proceed-to-execution'],
  ['passing the final gate', FINAL, 'proceed-to-delivery'],
  ['passing the evaluator gate', EVALUATOR, 'proceed-past-evaluation'],
  ['the evaluator options without the one that passes', 'extend-evaluator-gate,halt', 'extend-evaluator-gate'],
  ['halt', FINAL, 'halt'],
  ['an option set with no rule', 'approve,deny', 'approve'],
  ['a subset of a rule\'s options', 'extend-final-gate,halt', 'extend-final-gate'],
  ['a split between two final reviewers', 'proceed-to-delivery,rework-after-split,halt', 'rework-after-split'],
]) {
  test('refuses ' + name, () => ownersToDecide(options, option));
}

test('refuses a raiser that claims the driver decides', () => {
  const root = F.project();
  F.escalate(root, T, { options: 'x,y' });
  F.emit(root, ['escalation', '--raise-only', 'ticket=' + T, 'question=q', 'options=proceed-with-restated-scope,halt',
    'decides=driver']);
  topology(root, 'spawned');
  const id = F.events(root, T).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
  refused(root, rule(root, id, 'proceed-with-restated-scope'), /the owner must decide/);
});

test('refuses a question with several parts', () => {
  const subs = [{ question: 'a?', options: TRIAGE.split(',') }, { question: 'b?', options: TRIAGE.split(',') }];
  const { root, id } = run(TRIAGE, { subs });
  refused(root, rule(root, id, 'fold-in'), /several parts/);
});

test('refuses a run with no topology record, and an inline one', () => {
  ownersToDecide(TRIAGE, 'fold-in', { topology: null });
  ownersToDecide(TRIAGE, 'fold-in', { topology: 'root' });
});

test('refuses a spawned run continued inline, until a new run start', () => {
  const { root, id } = run(TRIAGE);
  topology(root, 'root');
  topology(root, 'spawned');
  refused(root, rule(root, id, 'fold-in'), /inline/);
  F.emit(root, ['run.start', 'ticket=' + T, 'project=demo']);
  refused(root, rule(root, id, 'fold-in'), /spawned/);
  topology(root, 'spawned');
  accepted(root, id, 'fold-in');
});

test('one extra round per gate per run, whoever granted the first', () => {
  for (const first of ['driver', 'owner']) {
    const { root, id } = run(FINAL);
    if (first === 'driver') assert.strictEqual(rule(root, id, 'extend-final-gate').status, 0);
    else assert.strictEqual(answerAs(root, id, 'extend-final-gate').status, 0);
    fs.rmSync(answerFile(root));
    F.emit(root, ['run.start', 'ticket=' + T, 'project=demo']);
    topology(root, 'spawned');
    const second = raiseAgain(root, FINAL);
    const r = rule(root, second, 'extend-final-gate');
    assert.strictEqual(r.status, 1, r.stdout);
    assert.match(r.stderr, /one extra round per gate[\s\S]*owner must decide/);
  }
});

test('another gate has its own extra round, a timeout does not count, and a delivery starts again', () => {
  const { root, id } = run(FINAL);
  F.emit(root, ['escalation.timeout', 'ticket=' + T, 'escalation_id=' + id]);
  const again = raiseAgain(root, FINAL);
  accepted(root, again, 'extend-final-gate');
  const design = raiseAgain(root, DESIGN);
  accepted(root, design, 'extend-design-gate');
  F.emit(root, ['run.end', 'ticket=' + T, 'status=delivered']);
  F.emit(root, ['run.start', 'ticket=' + T, 'project=demo']);
  topology(root, 'spawned');
  accepted(root, raiseAgain(root, FINAL), 'extend-final-gate');
});

test('an owner answer recorded without an id still uses up the round', () => {
  const { root } = run(FINAL);
  // As an older log holds it; the event writer now refuses `human` (CON-342).
  fs.appendFileSync(logFile(root), JSON.stringify({ t: Date.now(), kind: 'escalation.answered', ticket: T,
    role: 'orchestrator', answer: 'extend-final-gate', answer_source: 'human' }) + '\n');
  const second = raiseAgain(root, FINAL);
  refused(root, rule(root, second, 'extend-final-gate'), /already answered in this run/);
});

test('refuses once the owner answered in a form', () => {
  const { root, id } = run(TRIAGE);
  F.emit(root, ['escalation.answered', 'ticket=' + T, 'role=script', 'answer_source=form-hook', 'escalation_id=' + id]);
  refused(root, rule(root, id, 'fold-in'), /in a form/);
});

test('refuses an unknown id (1), an answered one (2), and a missing or unusable reason (1)', () => {
  const { root, id } = run(TRIAGE);
  refused(root, rule(root, T + '-1-abc', 'fold-in'), /no escalation/);
  refused(root, rule(root, '../x', 'fold-in'), /no escalation/);
  refused(root, F.cli(root, ['rule', id, 'fold-in']), /--reason/);
  refused(root, rule(root, id, 'fold-in', '  '), /--reason/);
  refused(root, rule(root, id, 'fold-in', 'a\nb'), /one line/);
  refused(root, rule(root, id, 'fold-in', 'x'.repeat(5000)), /too long/);
  assert.strictEqual(answerAs(root, id, 'discard').status, 0);
  refused(root, rule(root, id, 'fold-in'), /already answered/, 2);
});

test('refuses rendered scripts that predate driver rulings', () => {
  const { root, id } = run(TRIAGE);
  const file = path.join(root, 'scripts', 'concertino', 'lib', 'gate-verdicts.cjs');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('driver-ruling-aware').join('x'));
  refused(root, rule(root, id, 'fold-in'), /concertino sync/);
});

test('refuses a linked log, a linked run folder and a linked answers folder', () => {
  const linkLog = run(TRIAGE);
  fs.linkSync(logFile(linkLog.root), path.join(linkLog.root, 'copy.jsonl'));
  refused(linkLog.root, rule(linkLog.root, linkLog.id, 'fold-in'), /plain event log/);

  const linkRun = run(TRIAGE);
  const moved = path.join(linkRun.root, 'moved');
  fs.renameSync(runDir(linkRun.root), moved);
  fs.symlinkSync(moved, runDir(linkRun.root));
  const r = rule(linkRun.root, linkRun.id, 'fold-in');
  assert.strictEqual(r.status, 1, r.stdout);
  assert.strictEqual(fs.existsSync(path.join(moved, 'answer.json')), false);

  const linkAnswers = run(TRIAGE);
  fs.symlinkSync(linkAnswers.root, path.join(runDir(linkAnswers.root), 'answers'));
  refused(linkAnswers.root, rule(linkAnswers.root, linkAnswers.id, 'fold-in'), /answers is not a plain directory/);
});

test('a held lock is a refusal that names it, and it is not removed', () => {
  const { root, id } = run(TRIAGE);
  const lock = path.join(runDir(root), 'rule.lock');
  fs.writeFileSync(lock, '1\n');
  refused(root, rule(root, id, 'fold-in'), /rule\.lock/);
  assert.strictEqual(fs.existsSync(lock), true);
});

// Makes the run's emit-event.sh fail, or do `before` first, keeping the marker.
function wrapEmit(root, before) {
  const file = path.join(root, 'scripts', 'concertino', 'emit-event.sh');
  fs.writeFileSync(file, '#!/usr/bin/env bash\n# driver-ruling-aware\n' + before + '\n');
}

test('a ruling that cannot be logged leaves no answer behind and the question open', () => {
  const { root, id } = run(TRIAGE);
  wrapEmit(root, 'echo "disk full" >&2; exit 1');
  refused(root, rule(root, id, 'fold-in'), /event was not written[\s\S]*disk full/);
  assert.strictEqual(fs.existsSync(answerFile(root)), false);
  assert.strictEqual(fs.existsSync(path.join(runDir(root), 'rule.lock')), false);
  const w = spawnSync('bash', [F.EMIT, 'escalation', '--wait-only', 'max_wait_sec=2', 'ticket=' + T], { cwd: root, env: F.ENV });
  assert.strictEqual(w.status, 2);
});

test('an owner answer between a live ruling\'s file and its event overwrites and records nothing', () => {
  const { root, id } = run(TRIAGE);
  const out = path.join(root, 'owner.txt');
  wrapEmit(root, 'node ' + JSON.stringify(F.BIN) + ' answer ' + T + ' discard --out=' + JSON.stringify(root)
    + ' > ' + JSON.stringify(out) + ' 2>&1; echo "status $?" >> ' + JSON.stringify(out) + '\n'
    + 'exec bash ' + JSON.stringify(F.EMIT) + ' "$@"');
  accepted(root, id, 'fold-in');
  const said = fs.readFileSync(out, 'utf8');
  assert.match(said, /driver ruling is being written[\s\S]*answer\.json[\s\S]*status 1/);
  assert.strictEqual(JSON.parse(fs.readFileSync(answerFile(root), 'utf8')).answer, 'fold-in');
});

// A marker file whose event never made it, as a killed `rule` leaves it.
const deadRuling = (root) => fs.writeFileSync(answerFile(root), JSON.stringify({ answer: 'fold-in', source: 'driver' }));

test('an unlogged ruling resolves nothing, and no writer replaces it', () => {
  const { root, id } = run(TRIAGE);
  deadRuling(root);
  const w = spawnSync('bash', [F.EMIT, 'escalation', '--wait-only', 'max_wait_sec=2', 'ticket=' + T], { cwd: root, env: F.ENV });
  assert.strictEqual(w.status, 2);
  for (const r of [answerAs(root, id, 'discard'), rule(root, id, 'discard')]) {
    assert.strictEqual(r.status, 1, r.stdout);
    assert.match(r.stderr, /never logged[\s\S]*answer\.json/);
  }
  const target = { escalationId: id, allowOlder: true };
  assert.strictEqual(store.writeAnswer(root, T, 'discard', target).reason, 'driver-pending');
  assert.strictEqual(store.writeSubAnswer(root, T, 0, 'discard', 2, undefined, undefined, target).reason, 'driver-pending');
  assert.strictEqual(answered(root).length, 0);
  assert.strictEqual(JSON.parse(fs.readFileSync(answerFile(root), 'utf8')).answer, 'fold-in');
});

const waiterEnv = (extra) => Object.assign({}, F.ENV, extra);

// Starts a blocking waiter that raises its own question.
function startWaiter(root, env) {
  const child = spawn('bash', [F.EMIT, 'escalation', '--await', 'ticket=' + T, 'question=q', 'options=' + TRIAGE],
    { cwd: root, env: waiterEnv(env) });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  const done = new Promise((resolve) => child.on('close', (status) => resolve({ status, stdout, stderr })));
  return { child, done };
}

async function raisedId(root) {
  for (let i = 0; i < 200; i++) {
    const e = F.events(root, T).filter((x) => x.kind === 'escalation.raised' && x.question === 'q').pop();
    if (e) return e.escalation_id;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the waiter raised nothing');
}

test('a running waiter returns the ruling and logs no second event', async () => {
  const root = F.project();
  F.escalate(root, T, { options: 'x,y' });
  topology(root, 'spawned');
  const w = startWaiter(root);
  const id = await raisedId(root);
  accepted(root, id, 'standalone');
  const r = await w.done;
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout, 'standalone\n');
  assert.match(r.stderr, /driver ruling/);
  assert.strictEqual(answered(root).length, 1);
});

const timeouts = (root) => F.events(root, T).filter((e) => e.kind === 'escalation.timeout');

function endedUnanswered(root, status, stdout) {
  assert.strictEqual(status, 1);
  assert.strictEqual(stdout, '');
  assert.strictEqual(answered(root).length, 0);
  assert.strictEqual(timeouts(root).length, 1);
}

test('a killed blocking waiter records a timeout over an unlogged ruling', async () => {
  const root = F.project();
  F.escalate(root, T, { options: 'x,y' });
  const w = startWaiter(root);
  await raisedId(root);
  deadRuling(root);
  await new Promise((r) => setTimeout(r, 1500));
  w.child.kill('SIGTERM');
  const r = await w.done;
  endedUnanswered(root, r.status, r.stdout);
});

test('the deadline records a timeout over an unlogged ruling', () => {
  const { root } = run(TRIAGE);
  deadRuling(root);
  const w = spawnSync('bash', [F.EMIT, 'escalation', '--wait-only', 'max_wait_sec=5', 'ticket=' + T],
    { cwd: root, env: waiterEnv({ CONCERTINO_ESCALATION_TIMEOUT_MIN: '0' }), encoding: 'utf8' });
  endedUnanswered(root, w.status, w.stdout);
});

test('a driver ruling on a gate-passing token clears no gate', () => {
  const root = F.project();
  const report = path.join(runDir(root), 'r.md');
  F.escalate(root, T, { options: FINAL });
  fs.writeFileSync(report, 'x');
  const sha = 'a'.repeat(40);
  const verdict = (role, gate, v) => F.emit(root, ['verdict', 'ticket=' + T, 'role=' + role, 'verdict=' + v, 'ref=' + report,
    'head_sha=' + sha].concat(gate ? ['gate=' + gate] : [], v === 'REFUTE' ? ['finding=behaviour'] : []));
  verdict('skeptic', 'design', 'REFUTE');
  verdict('evaluator', null, 'PASS');
  verdict('skeptic', 'final', 'REFUTE');
  const lines = () => spawnSync(process.execPath, [GATE_VERDICTS, logFile(root), path.dirname(runDir(root)), T],
    { encoding: 'utf8', env: F.ENV }).stdout;
  assert.match(lines(), /GATE\|design\|fail/);
  assert.match(lines(), /GATE\|final\|fail/);
  F.escalate(root, T, { options: DESIGN });
  for (const e of F.events(root, T).filter((x) => x.kind === 'escalation.raised')) {
    for (const token of ['proceed-to-execution', 'proceed-to-delivery']) {
      F.emit(root, ['escalation.answered', 'ticket=' + T, 'answer=' + token, 'answer_source=driver',
        'escalation_id=' + e.escalation_id]);
    }
  }
  assert.match(lines(), /GATE\|design\|fail/);
  assert.match(lines(), /GATE\|final\|fail/);
  // Positive control: the owner's verified answer clears it.
  answerForm(root, T, { options: FINAL.split(','), config: F.ENV.CLAUDE_CONFIG_DIR });
  assert.match(lines(), /GATE\|final\|override/);
});

// A stack run is judged by its own branch of gate-verdicts.cjs (CON-323): the
// stack's final gate, and each member's gates from the member's own log.
test('a driver ruling clears no gate of a stack run or of its members', () => {
  const root = F.project();
  const sha = 'a'.repeat(40);
  const runs = path.join(root, '.concertino', 'runs');
  F.escalate(root, T, { options: FINAL });
  F.emit(root, ['run.start', 'ticket=STACK-1', 'project=demo', 'stack=' + T]);
  F.emit(root, ['escalation', '--raise-only', 'ticket=STACK-1', 'question=q', 'options=' + FINAL]);
  const refuse = (ticket, role, gate) => {
    const report = path.join(runs, ticket, 'r.md');
    fs.writeFileSync(report, 'x');
    F.emit(root, ['verdict', 'ticket=' + ticket, 'role=' + role, 'gate=' + gate, 'verdict=REFUTE',
      'finding=behaviour', 'ref=' + report, 'head_sha=' + sha]);
  };
  refuse(T, 'skeptic', 'design');
  refuse('STACK-1', 'skeptic', 'final');
  const lines = () => spawnSync(process.execPath, [GATE_VERDICTS, path.join(runs, 'STACK-1', 'events.jsonl'), runs, 'STACK-1'],
    { encoding: 'utf8', env: F.ENV }).stdout;
  assert.match(lines(), /MEMBER\|CON-1\|design\|fail/);
  assert.match(lines(), /GATE\|final\|fail/);
  const say = (ticket, token, source) => F.emit(root, ['escalation.answered', 'ticket=' + ticket, 'answer=' + token,
    'answer_source=' + source]);
  say(T, 'proceed-to-execution', 'driver');
  say('STACK-1', 'proceed-to-delivery', 'driver');
  assert.match(lines(), /MEMBER\|CON-1\|design\|fail/);
  assert.match(lines(), /GATE\|final\|fail/);
  // Positive control: the owner's verified answers clear both.
  const config = F.ENV.CLAUDE_CONFIG_DIR;
  answerForm(root, T, { options: DESIGN.split(','), config });
  answerForm(root, 'STACK-1', { options: FINAL.split(','), config });
  assert.match(lines(), /MEMBER\|CON-1\|design\|override/);
  assert.match(lines(), /GATE\|final\|override/);
});

test('a stack run takes a ruling only once it records a spawned orchestrator', () => {
  const root = F.project();
  F.escalate(root, T, { options: FINAL });
  F.emit(root, ['run.start', 'ticket=STACK-1', 'project=demo', 'stack=' + T]);
  F.emit(root, ['escalation', '--raise-only', 'ticket=STACK-1', 'question=q', 'options=' + FINAL]);
  const id = F.events(root, 'STACK-1').filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
  const first = rule(root, id, 'extend-final-gate');
  assert.strictEqual(first.status, 1, first.stdout + first.stderr);
  assert.match(first.stderr, /the owner must decide/);
  F.emit(root, ['run.topology', 'ticket=STACK-1', 'role=orchestrator', 'topology=spawned']);
  const pass = rule(root, id, 'proceed-to-delivery');
  assert.strictEqual(pass.status, 1, pass.stdout + pass.stderr);
  const ok = rule(root, id, 'extend-final-gate');
  assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
});

test('the dashboard history labels a driver ruling', () => {
  const { root, id } = run(TRIAGE);
  accepted(root, id, 'fold-in');
  const events = F.events(root, T);
  assert.strictEqual(buildEscalationHistory([{ events }])[0].decision, 'fold-in (driver ruling)');
  assert.strictEqual(E.listEscalations(events)[0].open, false);
});
