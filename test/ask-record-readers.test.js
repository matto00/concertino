'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');
const store = require('../lib/ui/store');
const E = require('../lib/ui/escalations');
const { reduce } = require('../lib/ui/reducer');
const { selectReapable } = require('../lib/ui/reap');
const { metricsFor } = require('../lib/ui/screens/fleet/metrics');
const { judge } = require('../core/scripts/lib/gate-verdicts.cjs');

// CON-335 design decision 1: a form record closes nothing and passes no gate.
// One test per reader of the log that closes or clears on escalation.answered.

// judge() runs in this process, so verify() reads the test's own config folder.
const CONFIG = F.ENV.CLAUDE_CONFIG_DIR;
process.env.CLAUDE_CONFIG_DIR = CONFIG;

const GATES = {
  'proceed-to-execution': { id: 'design', role: 'skeptic', gate: 'design', ok: 'CONFIRM', answer: 'proceed-to-execution' },
  'proceed-to-delivery': { id: 'final', role: 'skeptic', gate: 'final', ok: 'CONFIRM', answer: 'proceed-to-delivery' },
};

function recorded(token = 'proceed-to-delivery') {
  const root = F.project();
  F.escalate(root, 'CON-1');
  F.emit(root, ['verdict', 'ticket=CON-1', 'role=skeptic', 'gate=' + GATES[token].gate, 'verdict=REFUTE',
    'category=design-judgment']);
  const id = F.escalate(root, 'CON-1', { options: token + ',halt' });
  const input = F.ask(root, id, ['--question', 'Go?', '--option', 'Go=' + token, '--option', 'Stop=halt']);
  F.answer(input, ['Go']);
  assert.strictEqual(F.records(root, 'CON-1').length, 1);
  return { root, id };
}

const runOf = (root) => reduce(store.readAll(root), new Map(), Date.now()).find((r) => r.ticket === 'CON-1');

for (const token of Object.keys(GATES)) {
  test('gate-verdicts: ' + token + ' recorded by the hook does not pass the gate without a transcript, nor after'
    + ' concertino answer', () => {
    const { root, id } = recorded(token);
    const g = GATES[token];
    const run = { root, ticket: 'CON-1' };
    const verdict = () => judge(F.events(root, 'CON-1'), [], g, run).split('|')[2];
    assert.strictEqual(verdict(), 'fail');
    const r = F.cli(root, ['answer', 'CON-1', token, '--escalation-id', id]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(verdict(), 'fail');
    // Positive control: a verified form answer about a later question clears it.
    answerForm(root, 'CON-1', { options: [token, 'halt'], config: CONFIG });
    assert.strictEqual(judge(F.events(root, 'CON-1'), [], g, run).split('|')[2], 'override');
  });
}

test('escalations.js: the question stays open for concertino answer', () => {
  const { root, id } = recorded();
  const raise = E.listEscalations(F.events(root, 'CON-1')).find((r) => r.id === id);
  assert.strictEqual(raise.open, true);
});

test('reducer: the escalation is still shown and the run is not reapable', () => {
  const { root, id } = recorded();
  F.emit(root, ['run.end', 'ticket=CON-1', 'status=failed']);
  const run = runOf(root);
  assert.strictEqual(run.escalation && run.escalation.escalationId, id);
  run.window = { alive: true };
  run.escalationStale = false;
  assert.deepStrictEqual(selectReapable([run], run.endedAt + 3600000, 1000), []);
  // Positive control: without the escalation this run is reaped.
  assert.deepStrictEqual(selectReapable([Object.assign({}, run, { escalation: null })], run.endedAt + 3600000, 1000), ['CON-1']);
});

test('metrics: the history entry stays unresolved', () => {
  const { root, id } = recorded();
  const history = () => metricsFor([runOf(root)], Date.now()).recentEscalations.find((h) => h.escalationId === id);
  assert.strictEqual(history().resolved, false);
  F.cli(root, ['answer', 'CON-1', 'halt', '--escalation-id', id]);
  assert.strictEqual(history().resolved, true);
});

// Starts `--await`, records a form answer against its question, then kills it.
async function killedAwait(beforeKill) {
  const root = F.project();
  F.escalate(root, 'CON-1');
  const child = spawn('bash', [F.EMIT, 'escalation', '--await', 'ticket=CON-1', 'question=Now?', 'options=proceed-to-delivery,halt'],
    { cwd: root, env: Object.assign({}, F.ENV, { CONCERTINO_ESCALATION_TIMEOUT_MIN: '1' }), stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const exit = new Promise((resolve) => child.on('close', resolve));
  const raises = () => F.events(root, 'CON-1').filter((e) => e.kind === 'escalation.raised');
  try {
    for (let i = 0; i < 200 && raises().length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    const id = raises()[1].escalation_id;
    F.answer(F.ask(root, id), ['Stop']);
    assert.strictEqual(F.records(root, 'CON-1').length, 1);
    // A record wakes no waiter.
    await new Promise((r) => setTimeout(r, 1500));
    assert.strictEqual(child.exitCode, null);
    beforeKill(root);
  } finally {
    child.kill('SIGTERM');
  }
  const status = await exit;
  return { root, status, out, after: F.events(root, 'CON-1').filter((e) => e.kind !== 'escalation.raised') };
}

test('emit-event: a killed --await still writes its timeout', async () => {
  const { status, after } = await killedAwait(() => {});
  assert.strictEqual(status, 1);
  assert.strictEqual(after.filter((e) => e.kind === 'escalation.timeout').length, 1);
});

test('emit-event: a killed --await still takes a stored answer', async () => {
  const { status, out, after } = await killedAwait((root) => {
    const file = path.join(root, '.concertino', 'runs', 'CON-1', 'answer.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify({ answer: 'halt' }));
    fs.renameSync(file + '.tmp', file);
  });
  assert.strictEqual(status, 0);
  assert.match(out, /halt/);
  assert.strictEqual(after.filter((e) => e.kind === 'escalation.answered' && e.answer === 'halt').length, 1);
  assert.strictEqual(after.filter((e) => e.kind === 'escalation.timeout').length, 0);
});
