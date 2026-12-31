'use strict';
const { test } = require('node:test');
const assert = require('node:assert');

const launchpadCtl = require('../lib/ui/controllers/launchpad');
const presetsCache = require('../lib/ui/presets-cache');
const { mkTmpDir } = require('./support/tmp');

// Drives the real controller against a minimal ctx, mirroring
// test/controllers-presets.test.js's own precedent — the real
// presets-cache module against a throwaway tmp root, and a fake
// ctx.resolveModels/ctx.launcher (no real child process / resolve-speed.sh
// invocation).

function tmpRoot() {
  return mkTmpDir('concertino-launchpad-ctl-');
}

function ticket(id, title, over) {
  return Object.assign({ identifier: id, title, labels: [] }, over);
}

function ctx(over) {
  const S = { runs: [], queueState: null, launchPad: null, launchPlan: null };
  return Object.assign({
    S,
    root: tmpRoot(),
    cfg: {},
    config: {},
    launcher: {
      launchCommand: 'claude "/concertino-deliver {{TICKET}}"',
    },
    deps: { queue: {}, queueCache: {}, presetsCache },
    resolveModels: () => ({ models: { orchestrator: 'stub-model' } }),
    backToLaunchPad: () => { S.mode = 'launchpad'; S.launchPlan = null; },
    backToFleet: () => { S.mode = 'fleet'; },
  }, over);
}

const apply = (c, action) => launchpadCtl.handle(action, c);

function samplePreset(over) {
  return Object.assign({
    id: 'p1', name: 'quick', speed: 'fast', agentMerge: true, createdAt: 1000, updatedAt: 1000,
  }, over);
}

function openLaunchPlan(c, tickets) {
  c.S.launchPad = {
    selected: new Set(tickets.map((t) => t.identifier)),
    cache: { tickets },
    mode: 'parallel',
  };
  apply(c, { type: 'open-launchplan' });
  return c.S.launchPlan;
}

// --- 6.1: open-launchplan seeds plan.presets/presetIndex --------------------

test('open-launchplan seeds plan.presets from the on-disk store and plan.presetIndex to null', () => {
  const c = ctx();
  presetsCache.write(c.root, [samplePreset()]);
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  assert.equal(plan.presets.length, 1);
  assert.equal(plan.presets[0].name, 'quick');
  assert.equal(plan.presetIndex, null);
});

test('open-launchplan seeds plan.presets as [] when nothing is saved', () => {
  const c = ctx();
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  assert.deepEqual(plan.presets, []);
});

// --- 6.3: apply-preset ------------------------------------------------------

test('apply-preset sets every dimension at once', () => {
  const c = ctx();
  presetsCache.write(c.root, [samplePreset({ speed: 'fast', agentMerge: true })]);
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);

  apply(c, { type: 'apply-preset' });

  assert.equal(plan.speed, 'fast');
  assert.equal(plan.agentMerge, true);
  assert.equal(plan.presetIndex, 0);
  assert.equal(plan.launchCommand, 'claude "/concertino-deliver {{TICKET}} --agent-merge fast"');
});

test('a preset saved with the old harness and provider fields still loads, and they are ignored', () => {
  const c = ctx();
  presetsCache.write(c.root, [samplePreset({ harness: 'codex', provider: 'ollama' })]);
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  assert.equal(plan.presets.length, 1);
  apply(c, { type: 'apply-preset' });
  assert.equal(plan.launchCommand, 'claude "/concertino-deliver {{TICKET}} --agent-merge fast"');
});

test('under a dashboard.launchCommand override only the speed applies', () => {
  const c = ctx({ cfg: { launchCommand: 'claude "/concertino-deliver {{TICKET}}"' } });
  presetsCache.write(c.root, [samplePreset({ agentMerge: true, speed: 'fast' })]);
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  assert.equal(plan.perRowEditable, false);
  assert.equal(plan.agentMergeEditable, false);
  const pinnedCommand = plan.launchCommand;

  apply(c, { type: 'apply-preset' });

  assert.equal(plan.agentMerge, false); // unchanged — agentMergeEditable is false
  assert.equal(plan.speed, 'fast'); // speed always applies
  // The pinned override's own binary/flags must survive untouched — only the
  // speed token may have been rewritten.
  assert.equal(plan.launchCommand, pinnedCommand.replace('{{TICKET}}', '{{TICKET}} fast'));
});

test('repeated presses cycle through every saved preset, wrapping', () => {
  const c = ctx();
  presetsCache.write(c.root, [
    samplePreset({ id: 'a', name: 'one', speed: 'fast' }),
    samplePreset({ id: 'b', name: 'two', speed: 'slow' }),
  ]);
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);

  apply(c, { type: 'apply-preset' });
  assert.equal(plan.presetIndex, 0);
  assert.equal(plan.speed, 'fast');

  apply(c, { type: 'apply-preset' });
  assert.equal(plan.presetIndex, 1);
  assert.equal(plan.speed, 'slow');

  apply(c, { type: 'apply-preset' }); // wraps back to the first
  assert.equal(plan.presetIndex, 0);
  assert.equal(plan.speed, 'fast');
});

test('apply-preset is a no-op when no presets exist', () => {
  const c = ctx();
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  const before = JSON.stringify(plan);
  apply(c, { type: 'apply-preset' });
  assert.equal(JSON.stringify(plan), before);
});

// --- 6.2: refactored cycle-* handlers keep their existing behaviour --------

test('cycle-agent-merge still toggles and re-applies the flag onto the existing command', () => {
  const c = ctx();
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  plan.agentMergeEditable = true;
  const before = plan.agentMerge;
  apply(c, { type: 'cycle-agent-merge' });
  assert.equal(plan.agentMerge, !before);
  assert.match(plan.launchCommand, plan.agentMerge ? /--agent-merge/ : /--no-agent-merge/);
});

test('cycle-speed still cycles default -> fast -> slow -> default', () => {
  const c = ctx();
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first')]);
  assert.equal(plan.speed, 'default');
  apply(c, { type: 'cycle-speed' });
  assert.equal(plan.speed, 'fast');
  apply(c, { type: 'cycle-speed' });
  assert.equal(plan.speed, 'slow');
  apply(c, { type: 'cycle-speed' });
  assert.equal(plan.speed, 'default');
});

// --- per-row speed is baked into the queue record ---------------------------

test('confirm-launch bakes a spec only for a row whose speed differs from the batch', () => {
  const queue = require('../lib/ui/queue');
  const c = ctx({ deps: { queue, queueCache: {}, presetsCache } });
  const plan = openLaunchPlan(c, [ticket('CON-1', 'first'), ticket('CON-2', 'second')]);
  plan.rowOverrides = { 'CON-2': { speed: 'slow' } };
  apply(c, { type: 'confirm-launch' });
  assert.deepEqual(c.S.queueState.perTicket, {
    'CON-2': { command: 'claude "/concertino-deliver {{TICKET}} --no-agent-merge slow"', env: null },
  });
});
