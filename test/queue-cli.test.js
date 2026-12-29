'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { exposedWorkingState, ensureGitignore } = require('../lib/cli/gitignore');
const F = require('./queue-fixture');

const order = (root) => F.show(root).entries.map((e) => e.ticket);
const claimOf = (root, ticket) => F.readFile(root).entries.find((e) => e.ticket === ticket).claim;
const next = (root, ...args) => {
  const r = F.queue(root, 'next', '--json', ...args);
  assert.ok(r.status === 0 || r.status === 3, r.err);
  return Object.assign(JSON.parse(r.out), { status: r.status });
};

function refused(root, args, pattern) {
  const before = fs.existsSync(F.queueFile(root)) ? fs.readFileSync(F.queueFile(root), 'utf8') : null;
  const r = F.queue(root, ...args);
  assert.strictEqual(r.status, 1, args.join(' ') + ': ' + r.out);
  assert.match(r.err, pattern);
  assert.strictEqual(fs.existsSync(F.queueFile(root)) ? fs.readFileSync(F.queueFile(root), 'utf8') : null, before);
}

test('a change without its reason is refused and nothing is written', () => {
  const root = F.project();
  refused(root, ['add', 'CON-1'], /--why must not be empty/);
  refused(root, ['add', 'CON-1', '--why', '  '], /--why must not be empty/);
  refused(root, ['add', 'CON-1', '--why', 'w', '--after', 'CON-2'], /--after needs a reason/);
  refused(root, ['add', 'CON-1', '--why', 'w', '--after', 'CON-2: '], /reason of --after/);
  refused(root, ['add', 'CON-1', '--why', 'w', '--hold', ''], /reason of --hold/);
  refused(root, ['add', 'CON-1', '--why', 'w', '--gate', ''], /--gate must not be empty/);
  refused(root, ['add', 'CON-1', '--why'], /--why needs a value/);
  refused(root, ['add', 'CON-1', '--why', 'w', '--bogus'], /unknown option/);
  refused(root, ['add', 'not a ticket', '--why', 'w'], /is not a ticket id/);
  F.add(root, 'CON-1');
  refused(root, ['drop', 'CON-1'], /--why must not be empty/);
});

test('add, set, move, drop and plan change the queue, numbered over planned entries', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'con-2');
  F.events(root, 'CON-1', { kind: 'run.start' });
  F.add(root, 'CON-3', '--at', '1');
  F.add(root, 'CON-4', '--before', 'CON-2');
  F.add(root, 'CON-5', '--at', '99');
  assert.deepStrictEqual(F.show(root).entries.map((e) => [e.ticket, e.position]),
    [['CON-1', null], ['CON-3', 1], ['CON-4', 2], ['CON-2', 3], ['CON-5', 4]]);
  F.ok(root, 'move', 'CON-5', '--at', '2');
  assert.deepStrictEqual(order(root), ['CON-1', 'CON-3', 'CON-5', 'CON-4', 'CON-2']);
  F.ok(root, 'move', 'CON-3', '--at', '3');
  assert.deepStrictEqual(order(root), ['CON-1', 'CON-5', 'CON-4', 'CON-3', 'CON-2']);
  F.ok(root, 'move', 'CON-2', '--before', 'CON-5');
  assert.deepStrictEqual(order(root), ['CON-1', 'CON-2', 'CON-5', 'CON-4', 'CON-3']);
  refused(root, ['move', 'CON-2', '--before', 'CON-2'], /before itself/);
  refused(root, ['move', 'CON-2'], /needs --at N or --before/);
  refused(root, ['move', 'CON-9', '--at', '1'], /not in the queue/);
  F.ok(root, 'drop', 'CON-4', '--why', 'not now');
  F.ok(root, 'plan', '--lanes', '3', '--note', 'night');
  const now = F.show(root);
  assert.deepStrictEqual([now.lanes, now.note, order(root).includes('CON-4')], [3, 'night', false]);

  F.ok(root, 'set', 'CON-2', '--why', 'new why', '--title', 'T', '--after', 'CON-3:a', '--after=CON-5:b', '--gate', 'five green runs',
    '--hold', 'wait', '--batch', 'CON-2,CON-3', '--by', 'owner');
  let e = F.entry(root, 'CON-2');
  assert.deepStrictEqual([e.why, e.title, e.after.map((a) => a.ticket), e.gate.met, e.hold.why, e.batch, e.by],
    ['new why', 'T', ['CON-3', 'CON-5'], false, 'wait', ['CON-2', 'CON-3'], 'owner']);
  assert.strictEqual(e.state, 'held');
  F.ok(root, 'set', 'CON-2', '--no-hold', '--no-after', 'CON-3');
  assert.strictEqual(F.entry(root, 'CON-2').state_why, 'after CON-5: b; gate not met: five green runs');
  F.ok(root, 'set', 'CON-2', '--gate-met', '--no-after', '--no-batch');
  e = F.entry(root, 'CON-2');
  assert.deepStrictEqual([e.state, e.after, e.gate.met, e.batch], ['ready', [], true, null]);
  F.ok(root, 'set', 'CON-2', '--gate', 'another');
  assert.strictEqual(F.entry(root, 'CON-2').gate.met, false);
  F.ok(root, 'set', 'CON-2', '--no-gate');
  refused(root, ['set', 'CON-2', '--gate-met'], /no gate/);
  refused(root, ['set', 'CON-2'], /needs something to change/);
});

test('add refuses a ticket that is queued, running or merged', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  refused(root, ['add', 'con-1', '--why', 'w'], /already queued/);
  F.events(root, 'CON-2', { kind: 'run.start' });
  refused(root, ['add', 'CON-2', '--why', 'w'], /not finished; if the run is dead/);
  F.commit(root, 'CON-3 merged');
  refused(root, ['add', 'CON-3', '--why', 'w'], /already merged/);
});

test('add and set refuse a wait that loops', () => {
  const root = F.project();
  refused(root, ['add', 'CON-1', '--why', 'w', '--after', 'CON-1:x'], /wait for itself/);
  F.add(root, 'CON-1', '--after', 'CON-2:x');
  refused(root, ['add', 'CON-2', '--why', 'w', '--after', 'CON-1:y'], /wait for itself/);
  F.add(root, 'CON-2', '--after', 'CON-3:x');
  F.add(root, 'CON-3');
  refused(root, ['set', 'CON-3', '--after', 'CON-1:y'], /wait for itself/);
});

test('next claims the first ready entry, and an unlapsed claim fills a lane', () => {
  const root = F.project();
  F.add(root, 'CON-1', '--hold', 'h');
  F.add(root, 'CON-2');
  F.add(root, 'CON-3');
  F.ok(root, 'plan', '--lanes', '1');
  assert.strictEqual(next(root, '--session', 'me').ticket, 'CON-2');
  assert.strictEqual(claimOf(root, 'CON-2').session, 'me');
  const now = F.show(root);
  assert.strictEqual(now.busy, 1);
  assert.deepStrictEqual([now.entries[0].ticket, now.entries[0].state, now.entries[0].position], ['CON-2', 'running', null]);
  assert.match(now.entries[0].state_why, /^claimed by me 0m ago, no run yet$/);
  const full = next(root);
  assert.deepStrictEqual([full.status, full.ticket, full.reason], [3, null, '1 of 1 lanes busy']);
});

test('next says why there is nothing, entry by entry, with exit 3', () => {
  const root = F.project();
  assert.strictEqual(next(root).reason, 'the queue has nothing left to start');
  F.add(root, 'CON-1', '--gate', 'g');
  const r = F.queue(root, 'next');
  assert.strictEqual(r.status, 3);
  assert.match(r.out, /^no queued ticket is ready\n {2}CON-1 {2}waiting: gate not met: g$/m);
});

test('a claim lapses after 15 minutes without a run.start, and a started run spends it', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.ok(root, 'plan', '--lanes', '1');
  next(root);
  const q = F.readFile(root);
  q.entries[0].claim.at -= 16 * 60 * 1000;
  F.writeFile(root, q);
  assert.deepStrictEqual([F.entry(root, 'CON-1').state, F.entry(root, 'CON-1').claim], ['ready', null]);
  assert.strictEqual(next(root, '--session', 'second').ticket, 'CON-1');
  assert.strictEqual(claimOf(root, 'CON-1').session, 'second');
  F.events(root, 'CON-1', { t: Date.now() + 1000, kind: 'run.start' }, { t: Date.now() + 2000, kind: 'run.end', status: 'failed' });
  assert.deepStrictEqual([F.entry(root, 'CON-1').state, F.show(root).busy], ['ready', 0]);
  F.ok(root, 'plan', '--note', 'n');
  assert.strictEqual(claimOf(root, 'CON-1'), null);
});

// Stands in for the project's follow-up-policy.cjs: refuses the ids listed in
// `parked`, and can be slow, so that two `next` calls overlap.
function policy(root, { parked = [], delayMs = 0 } = {}) {
  const dir = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'follow-up-policy.json'), '{}');
  fs.writeFileSync(path.join(dir, 'follow-up-policy.cjs'), `
    const id = process.argv[3];
    require('fs').appendFileSync(${JSON.stringify(path.join(root, 'asked'))}, id + '\\n');
    setTimeout(() => {
      if (${JSON.stringify(parked)}.includes(id)) { process.stderr.write('REFUSED ' + id + ' is parked\\n'); process.exit(3); }
    }, ${delayMs});
  `);
}

test('two processes calling next at once get different tickets', async () => {
  for (const delayMs of [null, 400, 400]) {
    const root = F.project();
    F.add(root, 'CON-1');
    F.add(root, 'CON-2');
    if (delayMs) policy(root, { delayMs });
    const both = await Promise.all(['a', 'b'].map((s) => F.queueAsync(root, 'next', '--json', '--session', s)));
    assert.deepStrictEqual(both.map((r) => r.status), [0, 0], both.map((r) => r.err).join(''));
    assert.deepStrictEqual(both.map((r) => JSON.parse(r.out).ticket).sort(), ['CON-1', 'CON-2']);
    assert.notStrictEqual(claimOf(root, 'CON-1').session, claimOf(root, 'CON-2').session);
  }
});

test('next refuses a parked follow-up, keeps the reason and takes the following one', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2');
  policy(root, { parked: ['CON-1'] });
  F.show(root);
  assert.ok(!fs.existsSync(path.join(root, 'asked')), 'a read never runs the check');
  assert.strictEqual(next(root).ticket, 'CON-2');
  const held = F.entry(root, 'CON-1');
  assert.strictEqual(held.state, 'held');
  assert.match(held.state_why, /^refused at (\d{4}-\d\d-\d\d )?\d\d:\d\d: REFUSED CON-1 is parked$/);
  assert.strictEqual(claimOf(root, 'CON-1'), null);
  // The owner unparks it: the next call checks again and clears the record.
  policy(root);
  assert.strictEqual(next(root).ticket, 'CON-1');
  assert.ok(!('refused' in F.readFile(root).entries[0]));
});

test('next asks again every time and never trusts an old refusal', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  policy(root, { parked: ['CON-1'] });
  next(root);
  const q = F.readFile(root);
  q.entries[0].refused.at -= 3 * 24 * F.HOUR;
  F.writeFile(root, q);
  assert.match(F.entry(root, 'CON-1').state_why, /^refused at \d{4}-\d\d-\d\d \d\d:\d\d: /);
  assert.strictEqual(next(root).status, 3);
  assert.strictEqual(fs.readFileSync(path.join(root, 'asked'), 'utf8'), 'CON-1\nCON-1\n');
  assert.ok(Date.now() - F.readFile(root).entries[0].refused.at < F.HOUR, 'the record is the newest look');
});

test('a passing check clears the refusal even when the lanes filled meanwhile', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.ok(root, 'plan', '--lanes', '1');
  policy(root, { parked: ['CON-1'] });
  next(root);
  // Passes, and another ticket's run starts while it is being asked.
  const log = path.join(root, '.concertino', 'runs', 'CON-9');
  fs.writeFileSync(path.join(root, 'scripts', 'concertino', 'follow-up-policy.cjs'), `
    const fs = require('fs');
    fs.mkdirSync(${JSON.stringify(log)}, { recursive: true });
    fs.writeFileSync(${JSON.stringify(path.join(log, 'events.jsonl'))}, JSON.stringify({ t: Date.now(), kind: 'run.start' }) + '\\n');
  `);
  assert.strictEqual(next(root).reason, '1 of 1 lanes busy');
  assert.ok(!('refused' in F.readFile(root).entries[0]));
  assert.strictEqual(claimOf(root, 'CON-1'), null);
  assert.strictEqual(F.entry(root, 'CON-1').state, 'ready');
});

test('every entry refused: next ends with exit 3; a missing script refuses', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  policy(root, { parked: ['CON-1'] });
  assert.strictEqual(next(root).status, 3);
  assert.strictEqual(fs.readFileSync(path.join(root, 'asked'), 'utf8'), 'CON-1\n');
  fs.unlinkSync(path.join(root, 'scripts', 'concertino', 'follow-up-policy.cjs'));
  assert.strictEqual(next(root).status, 3);
  assert.match(F.entry(root, 'CON-1').state_why, /is missing$/);
  F.ok(root, 'set', 'CON-1', '--no-hold');
  assert.strictEqual(F.entry(root, 'CON-1').state, 'ready');
});

test('doctor sees queue files that are not ignored; init\'s rules ignore them', () => {
  const root = F.project();
  fs.writeFileSync(path.join(root, '.gitignore'), '.concertino/runs/\n.concertino/cache/\n.concertino/worktrees/\n');
  assert.deepStrictEqual(exposedWorkingState(root), ['.concertino/queue.json', '.concertino/queue-log.jsonl']);
  fs.unlinkSync(path.join(root, '.gitignore'));
  ensureGitignore(root);
  assert.deepStrictEqual(exposedWorkingState(root), []);
});
