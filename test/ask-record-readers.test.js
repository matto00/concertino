'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');
const store = require('../lib/ui/store');
const E = require('../lib/ui/escalations');
const { reduce } = require('../lib/ui/reducer');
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
    'finding=behaviour']);
  const id = F.escalate(root, 'CON-1', { options: token + ',halt' });
  const input = F.ask(root, id, ['--question', 'Go?', '--option', 'Go=' + token, '--option', 'Stop=halt']);
  F.answer(input, ['Go']);
  assert.strictEqual(F.records(root, 'CON-1').length, 1);
  return { root, id };
}

const runOf = (root) => reduce(store.readAll(root), new Map(), Date.now()).find((r) => r.ticket === 'CON-1');

for (const token of Object.keys(GATES)) {
  test('gate-verdicts: ' + token + ' recorded by the hook does not pass the gate without a transcript, nor after'
    + ' an answer event a caller writes', () => {
    const { root, id } = recorded(token);
    const g = GATES[token];
    const run = { root, ticket: 'CON-1' };
    const verdict = () => judge(F.events(root, 'CON-1'), [], g, run).split('|')[2];
    assert.strictEqual(verdict(), 'fail');
    F.emit(root, ['escalation.answered', 'ticket=CON-1', 'answer=' + token, 'escalation_id=' + id, 'resolution_channel=chat']);
    assert.strictEqual(verdict(), 'fail');
    // Positive control: a verified form answer about a later question clears it.
    answerForm(root, 'CON-1', { options: [token, 'halt'], config: CONFIG });
    assert.strictEqual(judge(F.events(root, 'CON-1'), [], g, run).split('|')[2], 'override');
  });
}

test('escalations.js: the form question stays open', () => {
  const { root, id } = recorded();
  const raise = E.listEscalations(F.events(root, 'CON-1')).find((r) => r.id === id);
  assert.strictEqual(raise.open, true);
});

test('reducer: the escalation is still shown', () => {
  const { root, id } = recorded();
  F.emit(root, ['run.end', 'ticket=CON-1', 'status=failed']);
  const run = runOf(root);
  assert.strictEqual(run.escalation && run.escalation.escalationId, id);
});
