'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { reduce } = require('../lib/ui/reducer');

// CON-216 design.md Decision 6: the dashboard acts only on the escalation it shows.

const T = 'HEL-1';
const ev = (kind, t, extra) => Object.assign({ t, kind, ticket: T, role: 'orchestrator' }, extra);
const raised = (id, t) => ev('escalation.raised', t, Object.assign({ question: 'q' + t, options: 'a,b' }, id ? { escalation_id: id } : {}));
const run = (events) => reduce(new Map([[T, { events, malformed: 0 }]]), [], Date.now())[0];

test('the answer to an older raise leaves the shown (newer) escalation open', () => {
  const r = run([raised('X', 1), raised('Y', 2), ev('escalation.answered', 3, { escalation_id: 'X', answer: 'a' })]);
  assert.equal(r.escalation.escalationId, 'Y');
  assert.equal(r.status, 'needs-you');
});

test('a timeout of an older raise leaves the shown escalation open', () => {
  const r = run([raised('X', 1), raised('Y', 2), ev('escalation.timeout', 3, { escalation_id: 'X' })]);
  assert.equal(r.escalation.escalationId, 'Y');
});

test('a malformed report of an older raise is not attached to the shown escalation', () => {
  const r = run([raised('X', 1), raised('Y', 2), ev('escalation.malformed', 3, { escalation_id: 'X', reason: 'bad' })]);
  assert.equal(r.escalation.malformedReason, null);
});

test('the answer to the shown raise clears it', () => {
  const r = run([raised('X', 1), raised('Y', 2), ev('escalation.answered', 3, { escalation_id: 'Y', answer: 'c' })]);
  assert.equal(r.escalation, null);
});

test('an answer with an id no raise carries, and an answer with no id, act on the shown escalation', () => {
  assert.equal(run([raised('Y', 2), ev('escalation.answered', 3, { escalation_id: 'ghost', answer: 'c' })]).escalation, null);
  assert.equal(run([raised('Y', 2), ev('escalation.answered', 3, { answer: 'c' })]).escalation, null);
  assert.equal(run([raised(null, 2), ev('escalation.timeout', 3, { escalation_id: 'ghost' })]).escalation, null);
});

test('an event for a raise of this run clears nothing when the shown raise has no id', () => {
  const r = run([raised('X', 1), raised(null, 2), ev('escalation.answered', 3, { escalation_id: 'X', answer: 'a' })]);
  assert.ok(r.escalation, 'the id belongs to the older raise, so the raise on screen stays open');
});

test('the set of known ids is not part of the run object', () => {
  const r = run([raised('X', 1), raised('Y', 2)]);
  for (const v of Object.values(r)) assert.ok(!(v instanceof Set) && !(v instanceof Map));
  for (const v of Object.values(r.escalation)) assert.ok(!(v instanceof Set) && !(v instanceof Map));
  assert.deepEqual(Object.keys(r).filter((k) => /known|ids/i.test(k)), []);
});
