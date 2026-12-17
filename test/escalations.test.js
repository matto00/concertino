'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const E = require('../lib/ui/escalations');

// CON-216 design.md Decision 1: which escalations of a run are open.

const raised = (id, t, extra) => Object.assign({ t, kind: 'escalation.raised', ticket: 'T-1', question: 'q' + t, options: 'a,b' }, id ? { escalation_id: id } : {}, extra);
const answered = (id, t, extra) => Object.assign({ t, kind: 'escalation.answered', ticket: 'T-1', answer: 'a' }, id ? { escalation_id: id } : {}, extra);
const flags = (list) => list.map((r) => [r.id, r.open, r.latest]);

test('every raise is listed in log order with its fields', () => {
  const list = E.listEscalations([raised('X', 1, { sub_questions: JSON.stringify([{ question: 's', options: ['y'] }]) }), raised('Y', 2)]);
  assert.deepEqual(list.map((r) => r.id), ['X', 'Y']);
  assert.equal(list[0].t, 1);
  assert.equal(list[0].question, 'q1');
  assert.deepEqual(list[1].options, ['a', 'b']);
  assert.equal(list[0].subQuestions.length, 1);
  assert.equal(list[1].subQuestions, undefined);
  assert.deepEqual(list.map((r) => r.latest), [false, true]);
});

test('a raise with an id is closed only by an answer with that id, wherever it comes', () => {
  const list = E.listEscalations([raised('X', 1), raised('Y', 2), answered('X', 3)]);
  assert.deepEqual(flags(list), [['X', false, false], ['Y', true, true]]);
  const other = E.listEscalations([raised('X', 1), answered('Z', 2)]);
  assert.equal(other[0].open, true);
  const noId = E.listEscalations([raised('X', 1), answered(null, 2)]);
  assert.equal(noId[0].open, true, 'an answer without an id never closes a raise that has one');
});

test('a raise without an id is closed by the next answer without an id, the most recent open one', () => {
  const list = E.listEscalations([raised(null, 1), raised(null, 2), answered(null, 3)]);
  assert.deepEqual(list.map((r) => r.open), [true, false]);
  const withId = E.listEscalations([raised(null, 1), answered('Q', 2)]);
  assert.equal(withId[0].open, true);
});

test('a timeout, a discarded answer and a malformed answer do not close a raise', () => {
  const list = E.listEscalations([
    raised('X', 1),
    { t: 2, kind: 'escalation.timeout', escalation_id: 'X' },
    { t: 3, kind: 'escalation.answer_discarded', escalation_id: 'X' },
    { t: 4, kind: 'escalation.malformed', escalation_id: 'X' },
  ]);
  assert.equal(list[0].open, true);
});

test('an empty log, and a log with no raise, give an empty list', () => {
  assert.deepEqual(E.listEscalations([]), []);
  assert.deepEqual(E.listEscalations([answered(null, 1)]), []);
});

test('pickTarget: the rows of the table of Decision 2', () => {
  const two = E.listEscalations([raised('X', 1), raised('Y', 2)]);
  assert.equal(E.pickTarget(two, 'X').raise.id, 'X');
  assert.equal(E.pickTarget(two, 'bogus').refuse.kind, 'unknown');
  assert.equal(E.pickTarget(two, '').refuse.kind, 'unknown');
  assert.equal(E.pickTarget(two, undefined).refuse.kind, 'several');
  assert.equal(E.pickTarget(two, undefined).refuse.code, 1);

  const xDone = E.listEscalations([raised('X', 1), raised('Y', 2), answered('X', 3)]);
  assert.equal(E.pickTarget(xDone, undefined).raise.id, 'Y');
  assert.equal(E.pickTarget(xDone, 'X').refuse.kind, 'answered');
  assert.equal(E.pickTarget(xDone, 'X').refuse.code, 2);

  const yDone = E.listEscalations([raised('X', 1), raised('Y', 2), answered('Y', 3)]);
  const late = E.pickTarget(yDone, undefined).refuse;
  assert.equal(late.kind, 'latest-answered');
  assert.equal(late.code, 2);
  assert.deepEqual(late.open.map((r) => r.id), ['X']);

  assert.deepEqual(E.pickTarget([], undefined), { raise: null });
  assert.equal(E.pickTarget([], 'X').refuse.kind, 'unknown');
});

test('formatOpenList: one command per open raise, quoted, with the caller options', () => {
  const list = E.listEscalations([raised('X', 1), raised('Y', 2)]);
  const lines = E.formatOpenList(E.openOf(list), { ticket: 'T-1', value: "it's", channel: 'chat', out: '/a b' });
  const cmds = lines.map((l) => l.trim()).filter((l) => l.startsWith('concertino answer '));
  assert.equal(cmds.length, 2);
  assert.ok(cmds[0].includes('--escalation-id X') && cmds[1].includes('--escalation-id Y'));
  for (const c of cmds) {
    assert.ok(c.includes("'it'\"'\"'s'"), c);
    assert.ok(c.includes('--channel=chat'), c);
    assert.ok(c.includes("'--out=/a b'"), c);
  }
});

test('formatOpenList: control characters removed, question clipped to 200, no id means no command', () => {
  const list = E.listEscalations([raised(null, 1, { question: 'a\u001b[31mb\u0007' + 'z'.repeat(400) })]);
  const text = E.formatOpenList(E.openOf(list), { ticket: 'T-1', value: 'v' }).join('\n');
  assert.doesNotMatch(text, /[\u0000-\u0008\u000b-\u001f]/);
  assert.doesNotMatch(text, /z{201}/);
  assert.match(text, /raised again/i);
  assert.doesNotMatch(text, /concertino answer/);
});

test('answeredLineBytes grows with the answer and counts bytes, not characters', () => {
  const a = E.answeredLineBytes({ project: 'p', ticket: 'T-1', fields: [['answer', 'x']] });
  const b = E.answeredLineBytes({ project: 'p', ticket: 'T-1', fields: [['answer', 'x'.repeat(100)]] });
  assert.equal(b - a, 99);
  const c = E.answeredLineBytes({ project: 'p', ticket: 'T-1', fields: [['answer', 'é']] });
  assert.equal(c - a, 1);
});

test('answeredLineBytes leaves room for a project name 100 characters longer than the folder name, and a session id', () => {
  const line = (project) => Buffer.byteLength('{"t":1700000000000,"kind":"escalation.answered","project":' + JSON.stringify(project)
    + ',"ticket":"T-1","role":"orchestrator","answer":"x"}');
  const bytes = E.answeredLineBytes({ project: 'p', ticket: 'T-1', fields: [['answer', 'x']] });
  assert.ok(bytes >= line('p'.repeat(101)) + 141, 'got ' + bytes);
});

test('targetOf names the escalation a run shows, by id or, without one, by raise time', () => {
  assert.deepEqual(E.targetOf({ escalationId: 'X', raisedAt: 5 }), { escalationId: 'X', raisedAt: 5 });
  assert.deepEqual(E.targetOf({ escalationId: null, raisedAt: 5 }), { escalationId: null, raisedAt: 5 });
  assert.equal(E.targetOf(null), undefined);
});
