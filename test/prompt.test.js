'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { submitTicket, parseTicketInput } = require('../lib/ui/prompt');
const { LAUNCH_TEMPLATE } = require('../lib/ui/harness');

const TEMPLATE = 'claude "/concertino-deliver {{TICKET}}"';

test('rejects a non-ticket-shaped value and never calls spawn', () => {
  const session = { spawn() { throw new Error('spawn must not be called for an invalid ticket'); } };
  const result = submitTicket('$(touch /tmp/should-not-run)', TEMPLATE, session);
  assert.equal(result.spawned, false);
  assert.match(result.error, /not a ticket id/);
});

// Shell-injection regression — the exact payload that worked before the fix.
// session.spawn's real implementation (lib/ui/session.js) hands the built
// command string to `tmux respawn-window`, which runs it through `sh`, so a
// ticket of `$(touch <path>)` landed inside the double-quoted launchCommand
// and ran during shell expansion, before `claude` ever started. This fake
// spawn reproduces that same shell hand-off (minus tmux) so the test proves
// the injection is blocked before it reaches a shell at all, not just before
// it reaches tmux.
test('regression: a ticket of $(touch <path>) is rejected and the path is never created', () => {
  const mark = path.join(os.tmpdir(), 'concertino-injection-regression-' + process.pid + '-' + Date.now());
  fs.rmSync(mark, { force: true });
  try {
    const ticket = '$(touch ' + mark + ')';
    const session = {
      spawn(_ticket, cmd) {
        try {
          execSync(cmd, { shell: '/bin/sh', timeout: 2000, stdio: 'ignore' });
        } catch (e) {
          // `claude` may not be on PATH, or may hang past the timeout — both
          // irrelevant here. The command substitution that creates `mark`
          // already ran during shell expansion, before any of that.
        }
      },
    };

    const result = submitTicket(ticket, TEMPLATE, session);

    assert.equal(result.spawned, false, 'an injection payload must not be treated as a successful launch');
    assert.match(result.error, /not a ticket id/);
    assert.equal(fs.existsSync(mark), false, 'shell injection ran and created the marker file');
  } finally {
    fs.rmSync(mark, { force: true });
  }
});

// A `;`-style payload is deferred (runs when `claude` exits) rather than
// during expansion, but it must be caught by the same shape check.
test('regression: a ticket of "; cmd" is rejected', () => {
  const session = { spawn() { throw new Error('spawn must not be called for an invalid ticket'); } };
  const result = submitTicket('CON-1"; touch /tmp/should-not-run; echo "', TEMPLATE, session);
  assert.equal(result.spawned, false);
  assert.match(result.error, /not a ticket id/);
});

test('accepts a ticket-shaped value and spawns exactly once with the substituted command', () => {
  let calls = 0;
  let seen = null;
  const session = {
    spawn(ticket, cmd) { calls++; seen = { ticket, cmd }; },
  };
  const result = submitTicket('CON-777', TEMPLATE, session);
  assert.equal(result.spawned, true);
  assert.equal(result.error, null);
  assert.equal(calls, 1);
  assert.deepEqual(seen, { ticket: 'CON-777', cmd: 'claude "/concertino-deliver CON-777"' });
});

// track-per-run-cost-spend, tasks.md 2.4/2.5, design.md Decision 5: every
// spawn gets CONCERTINO_TICKET set unconditionally — the seam report-cost.sh
// relies on to identify which ticket a Claude Code session/subagent belongs
// to, with no dependency on `cwd`.
test('CONCERTINO_TICKET is injected when no prior env is supplied at all', () => {
  let seenEnv = null;
  const session = { spawn(_ticket, _cmd, env) { seenEnv = env; } };
  const result = submitTicket('CON-777', TEMPLATE, session);
  assert.equal(result.spawned, true);
  assert.deepEqual(seenEnv, { CONCERTINO_TICKET: 'CON-777' });
});

test('CONCERTINO_TICKET is injected alongside a caller-supplied env, with neither overwriting the other', () => {
  let seenEnv = null;
  const session = { spawn(_ticket, _cmd, env) { seenEnv = env; } };
  const result = submitTicket('CON-777', TEMPLATE, session, { EXTRA: '1' });
  assert.equal(result.spawned, true);
  assert.deepEqual(seenEnv, { CONCERTINO_TICKET: 'CON-777', EXTRA: '1' });
});

test('a caller-supplied env value wins over CONCERTINO_TICKET on a key collision', () => {
  // No real collision exists today — this proves the merge ORDER is deliberate
  // (caller-supplied env spread in second, per Object.assign's last-wins
  // semantics), not merely coincidentally non-colliding.
  let seenEnv = null;
  const session = { spawn(_ticket, _cmd, env) { seenEnv = env; } };
  submitTicket('CON-777', TEMPLATE, session, { CONCERTINO_TICKET: 'CALLER-OVERRIDE' });
  assert.equal(seenEnv.CONCERTINO_TICKET, 'CALLER-OVERRIDE');
});

test('a failed spawn on a valid ticket is reported as an error, not thrown', () => {
  const session = { spawn() { throw new Error('tmux exited 1'); } };
  const result = submitTicket('CON-9', TEMPLATE, session);
  assert.equal(result.spawned, false);
  assert.match(result.error, /could not start CON-9/);
  assert.match(result.error, /tmux exited 1/);
});

// --- CON-24: agent-merge per-run override in the `n` prompt -----------------

test('parseTicketInput accepts a bare ticket with no flag', () => {
  assert.deepEqual(parseTicketInput('CON-17'), { ticket: 'CON-17', flag: null, speed: null });
});

test('parseTicketInput accepts a trailing --agent-merge flag', () => {
  assert.deepEqual(parseTicketInput('CON-17 --agent-merge'), { ticket: 'CON-17', flag: '--agent-merge', speed: null });
});

test('parseTicketInput accepts a trailing --no-agent-merge flag', () => {
  assert.deepEqual(parseTicketInput('CON-17 --no-agent-merge'), { ticket: 'CON-17', flag: '--no-agent-merge', speed: null });
});

test('parseTicketInput rejects a flag that only looks like one of the two allowed strings', () => {
  assert.equal(parseTicketInput('CON-17 --agent-merge-typo'), null);
  assert.equal(parseTicketInput('CON-17 --agentmerge'), null);
});

test('parseTicketInput rejects extra tokens beyond ticket + flag', () => {
  assert.equal(parseTicketInput('CON-17 --agent-merge extra'), null);
});

test('parseTicketInput rejects a non-ticket-shaped first token even with a valid flag', () => {
  assert.equal(parseTicketInput('$(touch /tmp/x) --agent-merge'), null);
});

test('submitTicket substitutes "<ticket> --agent-merge" inside the quoted argument', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  const result = submitTicket('CON-17 --agent-merge', TEMPLATE, session);
  assert.equal(result.spawned, true);
  assert.deepEqual(seen, {
    ticket: 'CON-17',
    cmd: 'claude "/concertino-deliver CON-17 --agent-merge"',
  });
});

test('submitTicket substitutes "<ticket> --no-agent-merge" the same way', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  submitTicket('CON-17 --no-agent-merge', TEMPLATE, session);
  assert.equal(seen.cmd, 'claude "/concertino-deliver CON-17 --no-agent-merge"');
});

test('an invalid flag never reaches session.spawn', () => {
  const session = { spawn() { throw new Error('spawn must not be called for an invalid flag'); } };
  const result = submitTicket('CON-17 --agent-merge-typo', TEMPLATE, session);
  assert.equal(result.spawned, false);
  assert.match(result.error, /not a ticket id/);
});

// --- CON-22: speed token in the `n` prompt (independent of AGENT_MERGE_FLAGS) ----

test('parseTicketInput accepts a trailing fast token', () => {
  assert.deepEqual(parseTicketInput('CON-17 fast'), { ticket: 'CON-17', flag: null, speed: 'fast' });
});

test('parseTicketInput accepts a trailing slow token', () => {
  assert.deepEqual(parseTicketInput('CON-17 slow'), { ticket: 'CON-17', flag: null, speed: 'slow' });
});

test('parseTicketInput rejects an unrecognized trailing token (not fast/slow, not an agent-merge flag)', () => {
  assert.equal(parseTicketInput('CON-17 turbo'), null);
});

test('parseTicketInput rejects extra tokens beyond ticket + speed', () => {
  assert.equal(parseTicketInput('CON-17 fast extra'), null);
});

test('submitTicket substitutes "<ticket> fast" inside the quoted argument, same insert-after-{{TICKET}} placement as --agent-merge', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  const result = submitTicket('CON-17 fast', TEMPLATE, session);
  assert.equal(result.spawned, true);
  assert.deepEqual(seen, {
    ticket: 'CON-17',
    cmd: 'claude "/concertino-deliver CON-17 fast"',
  });
});

test('submitTicket substitutes "<ticket> slow" the same way', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  submitTicket('CON-17 slow', TEMPLATE, session);
  assert.equal(seen.cmd, 'claude "/concertino-deliver CON-17 slow"');
});

// --- the command reaches session.spawn as written ----------------------------

test('the default launch command reaches spawn with only the ticket substituted', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  submitTicket('CON-17', LAUNCH_TEMPLATE, session);
  assert.equal(seen.cmd, 'claude "/concertino-deliver CON-17"');
});

test('an operator override with no {{TICKET}} placeholder at all is left untouched', () => {
  let seen = null;
  const session = { spawn(ticket, cmd) { seen = { ticket, cmd }; } };
  submitTicket('CON-17', 'my-wrapper --yolo', session);
  assert.equal(seen.cmd, 'my-wrapper --yolo');
});
