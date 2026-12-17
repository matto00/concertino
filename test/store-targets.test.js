'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../lib/ui/store');
const { mkTmpDir } = require('./support/tmp');

// CON-216 design.md Decisions 5 and 6: where an answer is stored, and when the
// store refuses because a newer escalation was raised.

const T = 'T-1';
function setup(lines) {
  const root = mkTmpDir('concertino-store-t-');
  const dir = path.join(root, '.concertino', 'runs', T);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'events.jsonl'), lines.map((l) => JSON.stringify(Object.assign({ ticket: T }, l))).join('\n') + '\n');
  return { root, dir };
}
const raise = (id, t, extra) => Object.assign({ t, kind: 'escalation.raised', question: 'q', options: 'a,b' }, id ? { escalation_id: id } : {}, extra);
const tgt = (id, extra) => Object.assign({ escalationId: id }, extra);

test('the latest raise is stored in answer.json, exactly as before', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  assert.deepEqual(store.writeAnswer(root, T, 'c', tgt('Y')), { ok: true });
  assert.equal(fs.readFileSync(path.join(dir, 'answer.json'), 'utf8'), '{"answer":"c"}');
});

test('an older raise is stored in answers/<id>.json and answer.json is untouched', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  assert.equal(store.writeAnswer(root, T, 'a', tgt('X', { allowOlder: true })).ok, true);
  assert.equal(fs.readFileSync(path.join(dir, 'answers', 'X.json'), 'utf8'), '{"answer":"a"}');
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  const again = store.writeAnswer(root, T, 'b', tgt('X', { allowOlder: true }));
  assert.equal(again.reason, 'answered');
});

test('without allowOlder an older raise is refused as superseded, and nothing is written', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  const r = store.writeAnswer(root, T, 'a', tgt('X'));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'superseded');
  assert.match(r.error, /nothing was recorded/i);
  assert.equal(fs.existsSync(path.join(dir, 'answers')), false);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
});

test('an id the log does not hold is refused, and a path-shaped id never becomes a path', () => {
  const { root, dir } = setup([raise('X', 1)]);
  assert.equal(store.writeAnswer(root, T, 'a', tgt('nope', { allowOlder: true })).reason, 'unknown');
  assert.equal(store.writeAnswer(root, T, 'a', tgt('../../evil', { allowOlder: true })).ok, false);
  assert.equal(fs.existsSync(path.join(dir, 'answers')), false);
});

test('an id from the log that is shaped like a path is never used as one', () => {
  const { root, dir } = setup([raise('../../evil', 1), raise('Y', 2)]);
  const r = store.writeAnswer(root, T, 'a', tgt('../../evil', { allowOlder: true }));
  assert.equal(r.ok, false);
  assert.equal(fs.existsSync(path.join(dir, 'answers')), false);
  assert.equal(fs.existsSync(path.join(root, '.concertino', 'evil.json')), false);
});

test('a raise without an id is compared by its time: refused once another raise follows', () => {
  const { root } = setup([raise(null, 5)]);
  assert.equal(store.writeAnswer(root, T, 'a', { escalationId: null, raisedAt: 5 }).ok, true);
  const two = setup([raise(null, 5), raise('Y', 6)]);
  const r = store.writeAnswer(two.root, T, 'a', { escalationId: null, raisedAt: 5 });
  assert.equal(r.reason, 'superseded');
});

test('without a target the store behaves as before: answer.json, write once', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  assert.equal(store.writeAnswer(root, T, 'c').ok, true);
  assert.equal(store.writeAnswer(root, T, 'd').reason, 'answered');
  assert.equal(fs.readFileSync(path.join(dir, 'answer.json'), 'utf8'), '{"answer":"c"}');
});

test('sub-answers of an older raise go to answers/<id>.json and are read back from there', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  const o = tgt('X', { allowOlder: true });
  const first = store.writeSubAnswer(root, T, 0, 'yes', 2, 'q?', undefined, o);
  assert.equal(first.ok, true);
  assert.equal(first.complete, false);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  assert.deepEqual(store.readSubAnswers(root, T, o).subAnswers, [{ question: 'q?', value: 'yes' }, null]);
  assert.equal(store.readSubAnswers(root, T), null, 'the latest raise has no sub-answers of its own');
  const second = store.writeSubAnswer(root, T, 1, 'no', 2, undefined, undefined, o);
  assert.equal(second.complete, true);
  assert.equal(fs.existsSync(path.join(dir, 'answers', 'X.json')), true);
});

test('a sub-answer for a superseded raise is refused without allowOlder', () => {
  const { root, dir } = setup([raise('X', 1), raise('Y', 2)]);
  const r = store.writeSubAnswer(root, T, 0, 'yes', 2, undefined, undefined, tgt('X'));
  assert.equal(r.reason, 'superseded');
  assert.equal(fs.existsSync(path.join(dir, 'answers')), false);
});
