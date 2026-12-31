'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/form-answers');
const { reduce } = require('../lib/ui/reducer');
const E = require('../lib/ui/escalations');
const { buildEscalationHistory } = require('../lib/ui/screens/fleet/metrics');

// CON-342: the event writer judges what it will write, not what it was given,
// and a stray answer event leaves a form question open for every reader.

const T = 'CON-1';
const run = (root, args) => spawnSync('bash', [F.EMIT, ...args], { cwd: root, env: F.ENV, encoding: 'utf8' });
const logFile = (root) => path.join(root, '.concertino', 'runs', T, 'events.jsonl');
const answerFile = (root) => path.join(root, '.concertino', 'runs', T, 'answer.json');
const ofKind = (root, kind) => F.events(root, T).filter((e) => e.kind === kind);
// Every character json_escape drops from what is written (NUL cannot be passed).
const DROPPED = ['\x01', '\x08', '\x0b', '\x0c', '\x0e', '\x1b', '\x1f'];

// ---------- the event writer ------------------------------------------------

function writerRefuses(args, pattern) {
  const root = F.project();
  F.escalate(root, T, { options: 'a,b', form: true });
  const before = fs.readFileSync(logFile(root), 'utf8');
  for (const extra of args) {
    const r = run(root, ['escalation.answered', 'ticket=' + T, 'answer=a', ...extra]);
    assert.strictEqual(r.status, 1, JSON.stringify(extra) + ' ' + r.stdout + r.stderr);
    assert.match(r.stderr, pattern);
  }
  assert.strictEqual(fs.readFileSync(logFile(root), 'utf8'), before);
}

test('a dropped character in the value does not slip an owner answer past', () => {
  writerRefuses(DROPPED.flatMap((c) => [['answer_source=owner' + c], ['answer_source=hu' + c + 'man']]), /cannot be supplied/);
});

test('a dropped character in the key does not slip an owner answer past', () => {
  writerRefuses(DROPPED.flatMap((c) => [['answer_source' + c + '=owner'], [c + 'answer_source=human']]), /cannot be supplied/);
});

test('only known sources can be supplied', () => {
  writerRefuses([['answer_source=other'], ['answer_source=Owner'], ['answer_source=owner '], ['answer_source=']],
    /cannot be supplied/);
  const root = F.project();
  for (const source of ['driver', 'form-hook', 'agent-default']) {
    const r = run(root, ['escalation.answered', 'ticket=' + T, 'answer=a', 'answer_source=' + source]);
    assert.strictEqual(r.status, 0, source + ' ' + r.stderr);
  }
});

test('the other checked keys and the kind are judged as written too', () => {
  const root = F.project();
  const channel = run(root, ['escalation.answered', 'ticket=' + T, 'resolution_channel\x01=bogus']);
  assert.strictEqual(channel.status, 1, channel.stderr);
  assert.match(channel.stderr, /invalid resolution_channel/);
  const verdict = run(root, ['verdict\x01', 'ticket=' + T, 'role=skeptic', 'verdict=CONFIRM']);
  assert.strictEqual(verdict.status, 1, verdict.stderr);
  assert.match(verdict.stderr, /invalid or missing gate/);
  assert.strictEqual(run(root, ['note', 'ticket=' + T, 't\x01=1', 'kind\x01=other']).status, 0);
  const [note] = ofKind(root, 'note');
  assert.ok(note.t > 1);
  const raised = run(root, ['escalation', '--raise-only', 'ticket=' + T, 'question=q', 'options=a,b', 'answer_via=form\x01']);
  assert.match(raised.stdout, /^ESCALATION CON-1-/);
});

test('newlines, returns and tabs in a value are kept', () => {
  const root = F.project();
  const text = 'one\ntwo\tthree\r\nfour é';
  assert.strictEqual(run(root, ['note', 'ticket=' + T, 'context=' + text + '\x1b']).status, 0);
  assert.strictEqual(ofKind(root, 'note')[0].context, text);
});

// ---------- stray events ----------------------------------------------------

const STRAYS = [
  ['no source', {}],
  ['agent-default', { answer_source: 'agent-default' }],
  ['human', { answer_source: 'human' }],
];
const append = (root, event) => fs.appendFileSync(logFile(root),
  JSON.stringify(Object.assign({ t: Date.now(), kind: 'escalation.answered', ticket: T, role: 'orchestrator' }, event)) + '\n');

function withStray(extra, opts) {
  const root = F.project();
  const id = F.escalate(root, T, Object.assign({ form: true }, opts));
  append(root, Object.assign({ escalation_id: id, answer: 'halt' }, extra));
  return { root, id };
}
const reduced = (root) => reduce(new Map([[T, { events: F.events(root, T), malformed: 0 }]]), [], Date.now())[0];

for (const [name, extra] of STRAYS) {
  test('a form question stays open for every reader after a stray answer: ' + name, () => {
    const { root, id } = withStray(extra);
    assert.strictEqual(E.listEscalations(F.events(root, T))[0].open, true);
    assert.strictEqual(reduced(root).escalation.escalationId, id);
    assert.strictEqual(buildEscalationHistory([{ events: F.events(root, T) }])[0].resolved, false);
  });
}

test('a stray timeout does not take a form question off the list', () => {
  const { root, id } = withStray({ kind: 'escalation.timeout' });
  assert.strictEqual(reduced(root).escalation.escalationId, id);
});

test('the owner or a ruling still closes a form question, and anything closes another', () => {
  for (const source of ['owner', 'driver']) {
    const { root } = withStray({ answer_source: source });
    assert.strictEqual(E.listEscalations(F.events(root, T))[0].open, false, source);
    assert.strictEqual(reduced(root).escalation, null, source);
    assert.strictEqual(buildEscalationHistory([{ events: F.events(root, T) }])[0].resolved, true, source);
  }
  const { root } = withStray({}, { form: false });
  assert.strictEqual(E.listEscalations(F.events(root, T))[0].open, false);
  assert.strictEqual(reduced(root).escalation, null);
});

test('after a stray answer the question is asked, answered by form and verified', () => {
  const { root, id } = withStray({});
  assert.strictEqual(F.cli(root, ['verify', id]).status, 11);
  const input = F.ask(root, id);
  assert.match(F.answer(input, ['Ship it']), /recorded proceed-to-delivery; verify it/);
  assert.strictEqual(F.records(root, T).pop().answer_source, 'owner');
});

const TRIAGE = 'fold-in,standalone,discard';
const FINAL = 'proceed-to-delivery,extend-final-gate,halt';
const spawned = (root) => run(root, ['run.topology', 'ticket=' + T, 'role=orchestrator', 'topology=spawned']);
const rule = (root, id, option) => F.cli(root, ['rule', id, option, '--reason', 'because']);

test('a ruling can follow a stray answer, over the answer file the dashboard left', () => {
  const { root, id } = withStray({ answer: 'fold-in' }, { options: TRIAGE });
  spawned(root);
  fs.writeFileSync(answerFile(root), JSON.stringify({ answer: 'discard' }));
  const r = rule(root, id, 'fold-in');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(F.records(root, T).pop().answer_source, 'driver');
  assert.strictEqual(JSON.parse(fs.readFileSync(answerFile(root), 'utf8')).source, 'driver');
});

test('another question keeps its stored answer against a ruling', () => {
  const root = F.project();
  const id = F.escalate(root, T, { options: TRIAGE });
  spawned(root);
  fs.writeFileSync(answerFile(root), JSON.stringify({ answer: 'discard' }));
  assert.strictEqual(rule(root, id, 'fold-in').status, 2);
});

test('a stray extra-round answer still uses up the driver\'s round', () => {
  const { root } = withStray({ answer: 'extend-final-gate' }, { options: FINAL });
  spawned(root);
  const second = F.escalate(root, T, { options: FINAL, form: true });
  const r = rule(root, second, 'extend-final-gate');
  assert.strictEqual(r.status, 1, r.stdout);
  assert.match(r.stderr, /already answered in this run/);
});
