'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {
  LAUNCH_TEMPLATE, addressFailureCommand, launchSpecForChoices,
  sessionNameFor, withSessionName, SESSION_NAME_MAX,
} = require('../lib/ui/harness');
const { resolveModelsForPlan } = require('../lib/ui/launcher');
const { mkTmpDir } = require('./support/tmp');

test('the launch commands start claude with the prompt as a positional argument', () => {
  assert.equal(LAUNCH_TEMPLATE, 'claude "/concertino-deliver {{TICKET}}"');
  assert.equal(addressFailureCommand(), 'claude "/concertino-address-failure {{TICKET}}"');
});

test('launchSpecForChoices builds the batch-shaped command for explicit choices', () => {
  const spec = launchSpecForChoices({ speed: 'fast', agentMerge: false });
  assert.equal(spec.command, 'claude "/concertino-deliver {{TICKET}} --no-agent-merge fast"');
  assert.equal(spec.env, null);
});

test('resolveModelsForPlan passes the speed, and nothing else, to resolve-speed.sh', () => {
  // A stub resolve-speed.sh that echoes what it was given, so this pins the
  // seam without depending on jq or on a rendered speeds.json.
  const root = mkTmpDir('concertino-rsp-');
  const dir = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, 'resolve-speed.sh');
  fs.writeFileSync(script, '#!/usr/bin/env bash\nprintf \'{"speed":"%s","args":%s}\' "$1" "$#"\n');
  fs.chmodSync(script, 0o755);

  assert.deepEqual(resolveModelsForPlan(root, 'fast'), { speed: 'fast', args: 1 });
  fs.rmSync(root, { recursive: true, force: true });
});

// --- session naming: make a fleet legible in Remote Control ----------------
// With Remote Control on for all sessions, every spawned run registers with
// claude.ai under its own name. Unnamed, they arrive as
// `<hostname>-graceful-unicorn` or a summary of the first prompt, which is
// unreadable on a phone — the surface RC exists to serve.

test('sessionNameFor combines the ticket id and title', () => {
  assert.equal(sessionNameFor('CON-79', 'Prompt not expanded'),
    'CON-79 Prompt not expanded');
});

test('sessionNameFor falls back to the bare id when no title is known', () => {
  assert.equal(sessionNameFor('CON-79', null), 'CON-79');
  assert.equal(sessionNameFor('CON-79', '   '), 'CON-79');
});

test('sessionNameFor strips what would break a quoted shell word, keeping ordinary punctuation', () => {
  const n = sessionNameFor('CON-1', 'He said "hi" `rm -rf` $HOME \\ done');
  assert.doesNotMatch(n, /["`$\\]/);
  assert.match(n, /^CON-1 /);
  // Hyphens/parens/slashes are ordinary title text and must survive.
  assert.equal(sessionNameFor('CON-62', 'Per-ticket model (fast / slow)'),
    'CON-62 Per-ticket model (fast / slow)');
});

test('sessionNameFor flattens control characters and collapses whitespace', () => {
  assert.equal(sessionNameFor('CON-1', 'tab\there\nand   spaces\x00\x1b\x7fx'), 'CON-1 tab here and spaces x');
});

test('sessionNameFor truncates long titles with an ellipsis', () => {
  const n = sessionNameFor('CON-1', 'x'.repeat(200));
  assert.ok(n.length <= SESSION_NAME_MAX, `got ${n.length}`);
  assert.match(n, /…$/);
});

test('withSessionName inserts -n immediately after the claude binary', () => {
  assert.equal(
    withSessionName('claude "/concertino-deliver {{TICKET}}"', 'CON-79 title'),
    'claude -n "CON-79 title" "/concertino-deliver {{TICKET}}"');
});

test('withSessionName leaves the {{TICKET}} placeholder intact for submitTicket', () => {
  const out = withSessionName('claude "/concertino-deliver {{TICKET}} --agent-merge"', 'CON-1 t');
  assert.match(out, /\{\{TICKET\}\}/);
});

test('withSessionName defers to a name the operator already set', () => {
  const named = 'claude -n "mine" "/concertino-deliver {{TICKET}}"';
  assert.equal(withSessionName(named, 'CON-1 t'), named);
  const long = 'claude --name mine "/concertino-deliver {{TICKET}}"';
  assert.equal(withSessionName(long, 'CON-1 t'), long);
});

test('withSessionName is a no-op with no name, and on an unrecognised binary', () => {
  const c = 'claude "/concertino-deliver {{TICKET}}"';
  assert.equal(withSessionName(c, ''), c);
  assert.equal(withSessionName('my-wrapper {{TICKET}}', 'CON-1 t'), 'my-wrapper {{TICKET}}');
});
