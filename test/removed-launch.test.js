'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { submitTicket, refusedLaunch } = require('../lib/ui/prompt');
const control = require('../lib/ui/control');
const queue = require('../lib/ui/queue');
const queueCache = require('../lib/ui/queue-cache');
const presetsCache = require('../lib/ui/presets-cache');
const launchpadCtl = require('../lib/ui/controllers/launchpad');
const { createLauncher } = require('../lib/ui/launcher');
const { mkTmpDir } = require('./support/tmp');

// CON-330 (design.md D5a): a stored or configured launch command that would
// start a removed CLI, or set a removed model provider, is refused before
// anything is spawned or killed.

function fakeSession() {
  const calls = { spawned: [], killed: [] };
  return {
    calls,
    spawn: (ticket, command) => calls.spawned.push({ ticket, command }),
    kill: (ticket) => calls.killed.push(ticket),
  };
}

// What watch.js's draw() does with one queue tick.
function tick(launcher, q) {
  const result = queue.tick(q, []);
  return result.toLaunch.map((ticket) => {
    const pt = result.queue.perTicket && result.queue.perTicket[ticket];
    return pt ? launcher.launchSpec(ticket, pt) : launcher.launch(ticket, result.queue.launchCommand);
  });
}

function restored(launchCommand, perTicket) {
  const root = mkTmpDir('concertino-removed-queue-');
  queueCache.write(root, queue.createQueue(['CON-1'], 1, launchCommand, true, perTicket), 'session-1');
  const cached = queueCache.read(root);
  return { root, q: queue.createQueue(cached.pending, cached.concurrency, cached.launchCommand, true, cached.perTicket) };
}

test('refusedLaunch: the removed CLI by basename, or a provider env; anything else passes', () => {
  assert.match(refusedLaunch('codex "/concertino-deliver CON-1"'), /runs on Claude Code only.*starts codex/);
  assert.match(refusedLaunch('/usr/local/bin/opencode --prompt x'), /starts opencode/);
  assert.match(refusedLaunch('claude x', { CONCERTINO_PROVIDER: 'default' }), /sets a model provider/);
  assert.equal(refusedLaunch('claude "/concertino-deliver CON-1"', { CONCERTINO_TICKET: 'CON-1' }), null);
  assert.equal(refusedLaunch('my-codex-wrapper x', null), null);
});

test('a restored queue whose batch launchCommand starts codex spawns nothing and says why', () => {
  const { root, q } = restored('codex "/concertino-deliver {{TICKET}}"');
  const session = fakeSession();
  const [result] = tick(createLauncher({ root, session, cfg: {} }), q);
  assert.equal(result.spawned, false);
  assert.match(result.error, /starts codex/);
  assert.deepEqual(session.calls.spawned, []);
});

test('a restored queue row that starts opencode spawns nothing', () => {
  const { root, q } = restored('claude "/concertino-deliver {{TICKET}}"',
    { 'CON-1': { command: 'opencode --prompt "/concertino-deliver {{TICKET}}"', env: null } });
  const session = fakeSession();
  const [result] = tick(createLauncher({ root, session, cfg: {} }), q);
  assert.match(result.error, /starts opencode/);
  assert.deepEqual(session.calls.spawned, []);
});

test('a restored queue row with a provider env spawns nothing', () => {
  const { root, q } = restored('claude "/concertino-deliver {{TICKET}}"',
    { 'CON-1': { command: 'claude "/concertino-deliver {{TICKET}}"', env: { CONCERTINO_PROVIDER: 'ollama' } } });
  const session = fakeSession();
  const [result] = tick(createLauncher({ root, session, cfg: {} }), q);
  assert.match(result.error, /sets a model provider/);
  assert.deepEqual(session.calls.spawned, []);
});

test('a configured codex launchCommand confirmed in the launch plan spawns nothing on the queue tick', () => {
  const root = mkTmpDir('concertino-removed-plan-');
  const cfg = { launchCommand: 'codex "/concertino-deliver {{TICKET}}"' };
  const session = fakeSession();
  const launcher = createLauncher({ root, session, cfg });
  const S = {
    runs: [], queueState: null, launchPlan: null,
    launchPad: {
      selected: new Set(['CON-1']), mode: 'parallel',
      cache: { tickets: [{ identifier: 'CON-1', title: 'first', labels: [] }] },
    },
  };
  const ctx = { S, root, cfg, config: {}, launcher, deps: { queue, presetsCache }, resolveModels: () => null };
  launchpadCtl.handle({ type: 'open-launchplan' }, ctx);
  launchpadCtl.handle({ type: 'confirm-launch' }, ctx);
  const [result] = tick(launcher, S.queueState);
  assert.match(result.error, /starts codex/);
  assert.deepEqual(session.calls.spawned, []);
});

test('a refused restart does not kill the live session', () => {
  const session = fakeSession();
  const runs = [{ ticket: 'CON-1', status: 'running', window: { alive: true } }];
  const result = control.restartConfirmed('CON-1', runs, session, 'codex "/concertino-deliver {{TICKET}}"', submitTicket);
  assert.equal(result.killed, false);
  assert.equal(result.spawned, false);
  assert.match(result.error, /starts codex/);
  assert.deepEqual(session.calls.killed, []);
  assert.deepEqual(session.calls.spawned, []);
});

test('a claude launch command still launches', () => {
  const session = fakeSession();
  const result = submitTicket('CON-1', 'claude "/concertino-deliver {{TICKET}}"', session);
  assert.equal(result.spawned, true);
  assert.equal(session.calls.spawned.length, 1);
});
