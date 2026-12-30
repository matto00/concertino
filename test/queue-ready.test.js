'use strict';
// CON-336: `queue next` hands out only a ticket that passes `ticket check`, and
// "could not be checked" never looks like "nothing is ready".
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./queue-fixture');
const R = require('./support/ready-fixture');

const add = (root, ...tickets) => tickets.forEach((t) => F.add(root, t));
const next = (root, over, ...args) => {
  const r = R.run(root, ['queue', 'next', '--json', ...args], over);
  assert.ok(!(r.out + r.err).includes(R.FAKE_KEY), r.out + r.err);
  return Object.assign({ status: r.status, err: r.err }, r.out ? JSON.parse(r.out) : {});
};
const claims = (root) => F.readFile(root).entries.filter((e) => e.claim).map((e) => e.ticket);
const asked = (root) => R.requests(root).map((r) => r.body.variables.id);
const byId = (answers, other = R.UNKNOWN) => Object.assign({ byId: answers }, other);
const bad = (id) => R.found(id, { description: R.OLD });

test('a ticket that is not ready is passed over, held with the parts to add, and claimed once fixed', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  R.linear(root, byId({ 'ABC-1': bad('ABC-1'), 'ABC-2': R.found('ABC-2') }));
  F.show(root);
  assert.deepStrictEqual(R.requests(root), [], 'reading the queue makes no request');
  assert.strictEqual(next(root).ticket, 'ABC-2');
  const held = F.entry(root, 'ABC-1');
  assert.strictEqual(held.state, 'held');
  for (const part of ['first line', '**Why:**', '**Done when**', '**Decide:**', '**Surfaces:**']) assert.ok(held.state_why.includes(part), part);
  assert.match(held.state_why, /refused at .*: not ready: add /);
  R.linear(root, byId({ 'ABC-1': R.found('ABC-1') }));
  assert.strictEqual(next(root).ticket, 'ABC-1');
  assert.ok(!('refused' in F.readFile(root).entries[0]));
});

test('long reason lists keep every missing part and say what is left', () => {
  const root = R.project();
  add(root, 'ABC-1');
  const nodes = Array.from({ length: 40 }, (_, i) => R.blocker('ABC-' + (100 + i), 'started'));
  R.linear(root, R.found('ABC-1', { description: R.OLD, inverseRelations: { nodes, pageInfo: { hasNextPage: false } } }));
  next(root);
  const why = F.readFile(root).entries[0].refused.why;
  assert.ok(why.includes('**Surfaces:**') && why.endsWith('; and 1 more (concertino ticket check ABC-1)'), why);
});

test('nothing ready: exit 3, how many did not pass and what to do', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  R.linear(root, byId({ 'ABC-1': bad('ABC-1'), 'ABC-2': bad('ABC-2') }));
  const r = next(root);
  assert.deepStrictEqual([r.status, r.ticket, claims(root)], [3, null, []]);
  assert.match(r.reason, /^no queued ticket is ready; 2 entries did not pass a check: bring .*\.concertino\/ticket\.md.*queue next again$/);
  assert.ok(!('unread' in r));
});

test('an unknown first id is skipped with nothing recorded, and the second is claimed', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  R.linear(root, byId({ 'ABC-2': R.found('ABC-2') }));
  const r = next(root);
  assert.strictEqual(r.ticket, 'ABC-2');
  assert.match(r.err, /^not checked: ABC-1: Linear has no ticket ABC-1$/m);
  assert.ok(!('refused' in F.readFile(root).entries[0]));
});

test('an unchecked ticket with only refused ones left: exit 1, never exit 3', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  R.linear(root, byId({ 'ABC-2': bad('ABC-2') }));
  const r = next(root);
  assert.deepStrictEqual([r.status, r.ticket, claims(root)], [1, null, []]);
  assert.match(r.reason, /^could not check ABC-1: Linear has no ticket ABC-1; 1 entry did not pass a check/);
  assert.deepStrictEqual(r.unread.map((u) => u.ticket), ['ABC-1']);
});

test('a cause that would hit every ticket stops at the first: nothing claimed, exit 1', () => {
  for (const [over, stub, pattern, requests] of [
    [{}, { mode: 'error', message: 'ECONNREFUSED' }, /request to Linear failed/, 1],
    [{}, { status: 429, body: {} }, /HTTP 429/, 1],
    [{ LINEAR_API_KEY: null }, R.UNKNOWN, /LINEAR_API_KEY is not set/, 0],
  ]) {
    const root = R.project();
    add(root, 'ABC-1', 'ABC-2');
    R.linear(root, stub);
    const r = next(root, over);
    assert.deepStrictEqual([r.status, r.ticket, claims(root)], [1, null, []]);
    assert.match(r.reason, /^could not check ABC-1: /);
    assert.match(r.reason, pattern);
    assert.strictEqual(R.requests(root).length, requests);
    assert.ok(F.readFile(root).entries.every((e) => !e.refused));
  }
  const root = R.project();
  add(root, 'ABC-1');
  R.linear(root, { mode: 'error' });
  const text = R.run(root, ['queue', 'next']);
  assert.strictEqual(text.status, 1);
  assert.match(text.out, /^could not check ABC-1: /);
});

test('an unread ticket keeps an old refusal', () => {
  const root = R.project();
  add(root, 'ABC-1');
  R.linear(root, bad('ABC-1'));
  next(root);
  const before = F.readFile(root).entries[0].refused;
  R.linear(root, { mode: 'error' });
  assert.strictEqual(next(root).status, 1);
  assert.deepStrictEqual(F.readFile(root).entries[0].refused, before);
});

test('every entry unknown: each is asked once', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  R.linear(root, R.UNKNOWN);
  assert.strictEqual(next(root).status, 1);
  assert.deepStrictEqual(asked(root), ['ABC-1', 'ABC-2']);
});

test('lanes full makes no request', () => {
  const root = R.project();
  add(root, 'ABC-1');
  F.ok(root, 'plan', '--lanes', '0');
  R.linear(root, R.found('ABC-1'));
  const r = next(root);
  assert.deepStrictEqual([r.status, r.reason, R.requests(root)], [3, '0 of 0 lanes busy', []]);
});

test('github tickets are checked too', () => {
  const root = R.project('github');
  add(root, '#7', '#8');
  R.gh(root, { 7: { body: R.OLD }, 8: { body: R.GOOD } });
  assert.strictEqual(next(root).ticket, '#8');
  assert.strictEqual(F.entry(root, '#7').state, 'held');
});

test('local tickets are claimed without the check, and next says so', () => {
  for (const kind of ['local', 'manual']) {
    const root = R.project(kind);
    add(root, 'ABC-1');
    const r = next(root);
    assert.strictEqual(r.ticket, 'ABC-1');
    assert.match(r.err, /readiness was not checked/);
    assert.deepStrictEqual(R.requests(root), []);
  }
});

test('no config, an unreadable one or no kind: nothing is claimed', () => {
  for (const content of [null, '{', '{}']) {
    const root = R.project();
    add(root, 'ABC-1');
    const file = path.join(root, 'concertino.config.json');
    if (content === null) fs.unlinkSync(file); else fs.writeFileSync(file, content);
    const r = next(root);
    assert.deepStrictEqual([r.status, claims(root)], [1, []], String(content));
    assert.match(r.reason, /no ticket provider is configured/);
    assert.deepStrictEqual(R.requests(root), []);
  }
});

// A stand-in follow-up policy that refuses `parked` ids and notes what it was asked.
function policy(root, parked) {
  const dir = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'follow-up-policy.json'), '{}');
  fs.writeFileSync(path.join(dir, 'follow-up-policy.cjs'), `
    require('fs').appendFileSync(${JSON.stringify(path.join(root, 'dispatch.log'))}, process.argv[3] + '\\n');
    if (${JSON.stringify(parked)}.includes(process.argv[3])) { console.error('REFUSED parked'); process.exit(3); }
  `);
}

test('with a follow-up policy, a parked ticket reports that, also when it is not ready', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  policy(root, ['ABC-1']);
  R.linear(root, byId({ 'ABC-1': bad('ABC-1'), 'ABC-2': R.found('ABC-2') }));
  assert.strictEqual(next(root).ticket, 'ABC-2');
  assert.match(F.entry(root, 'ABC-1').state_why, /^refused at .*: REFUSED parked$/);
  assert.deepStrictEqual(R.log(root, 'dispatch.log'), ['ABC-1', 'ABC-2']);
});

test('with a follow-up policy, a tracker that cannot be read is unread, not a refusal', () => {
  const root = R.project();
  add(root, 'ABC-1', 'ABC-2');
  // The policy check would refuse what it cannot read.
  policy(root, ['ABC-1', 'ABC-2']);
  R.linear(root, { mode: 'error', message: 'ECONNREFUSED' });
  const r = next(root);
  assert.deepStrictEqual([r.status, r.ticket, claims(root)], [1, null, []]);
  assert.match(r.reason, /^could not check ABC-1: the request to Linear failed/);
  assert.ok(F.readFile(root).entries.every((e) => !e.refused));
  assert.deepStrictEqual(R.log(root, 'dispatch.log'), []);
});
