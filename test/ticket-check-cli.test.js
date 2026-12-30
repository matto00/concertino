'use strict';
// CON-336: `concertino ticket check` against stubbed trackers that answer in the
// real shapes. No test reaches a real tracker.
const { test } = require('node:test');
const assert = require('node:assert');
const R = require('./support/ready-fixture');

const check = (root, id, over, ...args) => R.run(root, ['ticket', 'check', id, '--json', ...args], over);
const answer = (root, id, over) => {
  const r = check(root, id, over);
  const json = JSON.parse(r.out);
  assert.strictEqual(r.status, { ready: 0, 'not-ready': 3, unread: 2 }[json.result], r.out + r.err);
  assert.deepStrictEqual(Object.keys(json), ['ticket', 'result', 'reasons', 'warnings', 'error']);
  return json;
};
const noKey = (r) => assert.ok(!(r.out + r.err).includes(R.FAKE_KEY), r.out + r.err);

test('a ready ticket: exit 0, one request with the key, nothing written', () => {
  const root = R.project();
  R.linear(root, R.found('ABC-1'));
  assert.deepStrictEqual(answer(root, 'abc-1'), { ticket: 'ABC-1', result: 'ready', reasons: [], warnings: [], error: null });
  const sent = R.requests(root);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].auth, 'present');
  assert.strictEqual(sent[0].body.variables.id, 'ABC-1');
  assert.match(sent[0].body.query, /^query /);
  assert.doesNotMatch(sent[0].body.query, /mutation/);
  const text = R.run(root, ['ticket', 'check', 'ABC-1']);
  assert.deepStrictEqual([text.status, text.out], [0, 'ABC-1 is ready\n']);
});

test('a not ready ticket: every reason, then where the format is', () => {
  const root = R.project();
  R.linear(root, R.found('ABC-1', { description: R.OLD }));
  const r = R.run(root, ['ticket', 'check', 'ABC-1']);
  assert.strictEqual(r.status, 3);
  assert.match(r.out, /^ABC-1 is not ready:\n {2}- add a first line/);
  assert.match(r.out, /\n {2}- add \*\*Surfaces:\*\*/);
  assert.match(r.out, /\nThe format is in \.concertino\/ticket\.md\.\n$/);
});

test('blockers: only an open "blocks" relation counts; the label counts', () => {
  const root = R.project();
  const nodes = [R.blocker('ABC-2', 'completed'), R.blocker('ABC-3', 'canceled'), R.blocker('ABC-4', 'duplicate'),
    R.blocker('ABC-5', 'started', 'related')];
  const rel = (more) => ({ inverseRelations: { nodes: nodes.concat(more), pageInfo: { hasNextPage: false } } });
  R.linear(root, R.found('ABC-1', rel([])));
  assert.strictEqual(answer(root, 'ABC-1').result, 'ready');
  R.linear(root, R.found('ABC-1', rel([R.blocker('ABC-6', 'started'), R.blocker('ABC-7', 'backlog'), R.blocker('ABC-8', 'triage')])));
  assert.deepStrictEqual(answer(root, 'ABC-1').reasons, ['blocker not done: ABC-6, ABC-7, ABC-8']);
  R.linear(root, R.found('ABC-1', { labels: { nodes: [{ name: 'mechanical' }], pageInfo: { hasNextPage: false } } }));
  assert.match(answer(root, 'ABC-1').reasons[0], /\*\*Check:\*\*/);
});

test('what cannot be read is unread, exit 2, with the cause, never ready', () => {
  const root = R.project();
  const cut = { nodes: [], pageInfo: { hasNextPage: true } };
  const cases = [
    [R.UNKNOWN, /Linear has no ticket ABC-1/],
    [{ body: { data: { issue: null } } }, /Linear has no ticket ABC-1/],
    [R.found('ABC-2'), /another ticket/],
    [R.found('ABC-1', { inverseRelations: cut }), /blocker list is cut off/],
    [R.found('ABC-1', { labels: cut }), /label list is cut off/],
    [R.found('ABC-1', { inverseRelations: undefined }), /no complete blocker list/],
    [R.found('ABC-1', { inverseRelations: { nodes: [{ type: 'blocks', issue: null }], pageInfo: { hasNextPage: false } } }), /blocker .* has no state/],
    [{ mode: 'error', message: 'getaddrinfo ENOTFOUND for ' + R.FAKE_KEY }, /request to Linear failed .*\[key\]/],
    [{ mode: 'timeout' }, /timed out/],
    [{ status: 401, body: {} }, /rejected the key \(HTTP 401\)/],
    [{ status: 500, raw: 'oops' }, /HTTP 500/],
    [{ raw: '<html>' }, /not the expected JSON/],
    [{ body: { errors: [{ message: 'bad token ' + R.FAKE_KEY }] } }, /Linear returned an error \(bad token \[key\]\)/],
  ];
  for (const [stub, pattern] of cases) {
    R.linear(root, stub);
    const json = answer(root, 'ABC-1');
    assert.strictEqual(json.result, 'unread', String(pattern));
    assert.match(json.error, pattern);
    assert.deepStrictEqual(json.reasons, []);
    const text = R.run(root, ['ticket', 'check', 'ABC-1']);
    assert.strictEqual(text.status, 2);
    assert.match(text.out, /^ABC-1 could not be checked: /);
    noKey(text);
    noKey(check(root, 'ABC-1'));
  }
});

test('the key never appears, also when ticket text holds it, and control bytes are removed', () => {
  const root = R.project();
  R.linear(root, R.found('ABC-1', { description: R.GOOD.replace('**Decide:** none', '**Decide:** \u001b[31m' + R.FAKE_KEY + '?') }));
  const r = R.run(root, ['ticket', 'check', 'ABC-1']);
  assert.strictEqual(r.status, 3);
  assert.match(r.out, /is open: " \[31m\[key\]\?"/);
  noKey(r);
});

test('no key, local tickets, no provider: unread without a request', () => {
  const linear = R.project();
  assert.match(answer(linear, 'ABC-1', { LINEAR_API_KEY: null }).error, /LINEAR_API_KEY is not set/);
  assert.match(answer(linear, 'nonsense').error, /is not a Linear ticket id/);
  assert.match(answer(R.project('local'), 'ABC-1').error, /local tickets are not supported/);
  assert.match(answer(R.project('jira'), 'ABC-1').error, /"jira" is not supported/);
  assert.match(answer(R.project(null), 'ABC-1').error, /no ticket provider is configured/);
  assert.deepStrictEqual(R.requests(linear), []);
});

test('a usage error exits 1', () => {
  const root = R.project();
  for (const args of [['ticket'], ['ticket', 'check'], ['ticket', 'close', 'ABC-1'], ['ticket', 'check', 'ABC-1', 'ABC-2'], ['ticket', 'check', 'ABC-1', '--fix']]) {
    const r = R.run(root, args);
    assert.strictEqual(r.status, 1, args.join(' ') + r.out + r.err);
    assert.match(r.err, /error: /);
  }
  const help = R.run(root, ['ticket', '--help']);
  assert.strictEqual(help.status, 0);
  assert.match(help.out, /concertino ticket check/);
});

test('GitHub: body, labels and Blocked by lines, through gh', () => {
  const root = R.project('github');
  R.gh(root, { 7: { body: R.GOOD } });
  assert.strictEqual(answer(root, '#7').result, 'ready');
  assert.strictEqual(answer(root, '7').result, 'ready');
  R.gh(root, { 7: { body: R.GOOD + '\n\nBlocked by: #8, #9' }, 8: { state: 'CLOSED' }, 9: { state: 'MERGED' } });
  assert.strictEqual(answer(root, 'GH-7').result, 'ready');
  R.gh(root, { 7: { body: R.GOOD + '\n\nBlocked by: #8' }, 8: { state: 'OPEN' } });
  assert.deepStrictEqual(answer(root, '#7').reasons, ['blocker not done: #8']);
  R.gh(root, { 7: { body: R.GOOD, labels: [{ name: 'mechanical' }] } });
  assert.match(answer(root, '#7').reasons[0], /\*\*Check:\*\*/);
  for (const line of R.log(root, 'gh.log')) assert.match(line, /^issue view [0-9]+ --json /);
});

test('GitHub: what cannot be read is unread', () => {
  const root = R.project('github');
  R.gh(root, {});
  assert.match(answer(root, '#7').error, /GitHub has no issue #7/);
  R.gh(root, { 7: { body: R.GOOD + '\n\nBlocked by: #99' } });
  assert.match(answer(root, '#7').error, /GitHub has no issue #99/);
  R.gh(root, { 7: { error: 'HTTP 401: Bad credentials' } });
  assert.match(answer(root, '#7').error, /gh failed \(HTTP 401/);
  assert.match(answer(root, '#7', { PATH: '/nonexistent' }).error, /gh is not installed/);
});
