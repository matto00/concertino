'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../lib/ui/store');
const controller = require('../lib/ui/controllers/escalation');
const escalationScreen = require('../lib/ui/screens/escalation');
const banner = require('../lib/ui/banner');
const { mkTmpDir } = require('./support/tmp');

// CON-216 design.md Decision 6: a reply box keeps the escalation it was opened
// for, and a newer raise makes the dashboard refuse instead of mis-answering.

const T = 'HEL-9';
const SUBS = [{ question: 'a?', options: ['y', 'n'] }, { question: 'b?', options: ['y', 'n'] }];

function setup() {
  const root = mkTmpDir('concertino-esc-t-');
  const dir = path.join(root, '.concertino', 'runs', T);
  fs.mkdirSync(dir, { recursive: true });
  const log = (l) => fs.appendFileSync(path.join(dir, 'events.jsonl'), JSON.stringify(Object.assign({ ticket: T, kind: 'escalation.raised', question: 'q', options: 'a,b' }, l)) + '\n');
  return { root, dir, log };
}
const shown = (id, t, extra) => ({ ticket: T, status: 'needs-you', window: { alive: true }, escalation: Object.assign({ escalationId: id, raisedAt: t, question: 'q', options: ['a', 'b'] }, extra) });
function ctxFor(root, runs, over) {
  const S = Object.assign({ mode: 'escalation', runs, escalationTicket: T, escalationReply: null, escalationNotice: null,
    escalationSubIndex: 0, globalEscalationReply: null, globalEscalationTicket: null }, over);
  return { S, root, deps: { store }, backToFleet: () => { S.mode = 'fleet'; S.wentToFleet = true; } };
}
const type = (c, text) => { for (const ch of text) controller.handle({ type: 'reply-type', char: ch }, c); };

test('open-reply stores the target of the escalation on screen', () => {
  const { root, log } = setup();
  log({ t: 1, escalation_id: 'X' });
  const c = ctxFor(root, [shown('X', 1)]);
  controller.handle({ type: 'open-reply' }, c);
  assert.deepEqual(c.S.escalationReply.target, { escalationId: 'X', raisedAt: 1 });
});

test('a raise that lands while the human types: Enter records nothing, the text stays, the message says so', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X' });
  const c = ctxFor(root, [shown('X', 1)]);
  controller.handle({ type: 'open-reply' }, c);
  type(c, 'my text');
  log({ t: 2, escalation_id: 'Y' });
  c.S.runs = [shown('Y', 2)]; // the poll refreshed the screen
  const action = escalationScreen.handleKey('\r', { run: c.S.runs[0], reply: c.S.escalationReply, subIndex: 0 });
  controller.handle(action, c);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  assert.equal(fs.existsSync(path.join(dir, 'answers')), false);
  assert.equal(c.S.escalationReply.value, 'my text');
  assert.match(c.S.escalationReply.error, /nothing was recorded/i);
  assert.equal(c.S.wentToFleet, undefined);
});

test('a raise that lands before the keypress: the option key records nothing and says so', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X' });
  log({ t: 2, escalation_id: 'Y' });
  const c = ctxFor(root, [shown('X', 1)]); // the screen has not refreshed yet
  controller.handle({ type: 'answer', ticket: T, value: 'a' }, c);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  assert.match(c.S.escalationNotice, /nothing was recorded/i);
});

test('the answer to the shown escalation is still written', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X' });
  const c = ctxFor(root, [shown('X', 1)]);
  controller.handle({ type: 'answer', ticket: T, value: 'a' }, c);
  assert.equal(fs.readFileSync(path.join(dir, 'answer.json'), 'utf8'), '{"answer":"a"}');
  assert.equal(c.S.wentToFleet, true);
});

test('the banner reply box keeps its target too', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X' });
  const c = ctxFor(root, [shown('X', 1)], { mode: 'fleet' });
  controller.handle({ type: 'banner-open-reply', ticket: T }, c);
  assert.deepEqual(c.S.globalEscalationReply.target, { escalationId: 'X', raisedAt: 1 });
  for (const ch of 'banner text') controller.handle({ type: 'banner-reply-type', char: ch }, c);
  log({ t: 2, escalation_id: 'Y' });
  c.S.runs = [shown('Y', 2)];
  const action = banner.handleKey('\r', { reply: c.S.globalEscalationReply, ticket: T });
  controller.handle(action, c);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  assert.equal(c.S.globalEscalationReply.value, 'banner text');
  assert.match(c.S.globalEscalationReply.error, /nothing was recorded/i);
});

test('a wizard step after a new raise starts again from the new escalation\'s own recorded answers', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X', sub_questions: JSON.stringify(SUBS) });
  const c = ctxFor(root, [shown('X', 1, { subQuestions: SUBS })]);
  controller.handle({ type: 'open-escalation', ticket: T }, c);
  controller.handle({ type: 'answer-sub', ticket: T, index: 0, value: 'y', total: 2 }, c);
  assert.equal(c.S.escalationSubIndex, 1);
  // Y is raised: emit-event.sh discards answer.json, and the poll shows Y.
  log({ t: 2, escalation_id: 'Y', sub_questions: JSON.stringify(SUBS) });
  fs.rmSync(path.join(dir, 'answer.json'));
  c.S.runs = [shown('Y', 2, { subQuestions: SUBS })];
  controller.resyncShown(c);
  assert.equal(c.S.escalationSubIndex, 0);
  // Nothing changed on the next poll: the step stays where the human is.
  controller.handle({ type: 'answer-sub', ticket: T, index: 0, value: 'n', total: 2 }, c);
  assert.equal(c.S.escalationSubIndex, 1);
  controller.resyncShown(c);
  assert.equal(c.S.escalationSubIndex, 1);
});

test('a wizard reply box keeps its target too: a raise that lands while the human types is not answered', () => {
  const { root, dir, log } = setup();
  log({ t: 1, escalation_id: 'X', sub_questions: JSON.stringify(SUBS) });
  const c = ctxFor(root, [shown('X', 1, { subQuestions: SUBS })]);
  controller.handle({ type: 'open-escalation', ticket: T }, c);
  controller.handle({ type: 'open-reply' }, c);
  type(c, 'typed for X');
  log({ t: 2, escalation_id: 'Y', sub_questions: JSON.stringify(SUBS) });
  c.S.runs = [shown('Y', 2, { subQuestions: SUBS })];
  const action = escalationScreen.handleKey('\r', { run: c.S.runs[0], reply: c.S.escalationReply, subIndex: 0 });
  assert.equal(action.type, 'answer-sub');
  controller.handle(action, c);
  assert.equal(fs.existsSync(path.join(dir, 'answer.json')), false);
  assert.equal(c.S.escalationReply.value, 'typed for X');
  assert.match(c.S.escalationReply.error, /nothing was recorded/i);
});
