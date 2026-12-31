'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

// CON-20: `concertino validate` warns when a launch-pad-enabled project has
// no explicit ticketProvider.teamKey — the derived fallback
// (teamKeyFromConfig's idExample-derived last resort) is exactly the trap
// that shipped this project's own "ABC" placeholder against a real "CON"
// team. This exercises `bin/concertino validate` as a real subprocess (the
// same way a user runs it), not by reaching into cmdValidate directly —
// there is no exported unit-testable seam for it.

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');

// The minimal set cmdValidate's own REQUIRED array checks for, plus one
// `gates` entry so that section doesn't fail either — failures would exit
// non-zero and short-circuit before this test's own warning-vs-no-warning
// question is even reached.
function baseConfig(over) {
  return Object.assign(
    {
      harnesses: ['claude-code'],
      project: { name: 'fixture-project', baseBranch: 'main' },
      ticketProvider: { kind: 'linear', idExample: 'ABC-123' },
      specProvider: { kind: 'none' },
      worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
      gates: [{ name: 'test', when: 'always', command: 'true' }],
    },
    over,
  );
}

function runValidate(config, extraArgs) {
  const dir = mkTmpDir('concertino-validate-');
  const cfgPath = path.join(dir, 'concertino.config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(config));
  try {
    const args = [BIN, 'validate', '--config=' + cfgPath, '--out=' + dir].concat(extraArgs || []);
    const out = execFileSync('node', args, { encoding: 'utf8' });
    return { out, status: 0 };
  } catch (e) {
    // cmdValidate only process.exit(1)s on an ERROR-level failure — this
    // fixture is never expected to hit one, but capture status/stdout
    // either way so a future regression fails loudly with the real output
    // rather than an opaque execFileSync throw.
    return { out: (e.stdout || '') + (e.stderr || ''), status: e.status };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('launch pad enabled, teamKey absent — validate warns and names ticketProvider.teamKey', () => {
  const { out, status } = runValidate(baseConfig({
    dashboard: { launchPad: { enabled: true } },
  }));
  assert.equal(status, 0, 'a missing teamKey is a warning, not a validation failure:\n' + out);
  assert.match(out, /ticketProvider\.teamKey/);
  assert.match(out, /idExample/);
});

test('launch pad enabled, teamKey present — validate does not warn', () => {
  const { out, status } = runValidate(baseConfig({
    dashboard: { launchPad: { enabled: true } },
    ticketProvider: { kind: 'linear', idExample: 'ABC-123', teamKey: 'CON' },
  }));
  assert.equal(status, 0);
  assert.doesNotMatch(out, /ticketProvider\.teamKey not set/);
});

test('launch pad disabled (absent), teamKey absent — validate does not warn (the fetch path is unreachable)', () => {
  const { out, status } = runValidate(baseConfig({}));
  assert.equal(status, 0);
  assert.doesNotMatch(out, /ticketProvider\.teamKey not set/);
});

test('launch pad explicitly disabled, teamKey absent — validate does not warn', () => {
  const { out, status } = runValidate(baseConfig({
    dashboard: { launchPad: { enabled: false } },
  }));
  assert.equal(status, 0);
  assert.doesNotMatch(out, /ticketProvider\.teamKey not set/);
});

// CON-75: claude-code Ollama-routed with NO gateway configured is now the
// **direct** route — Ollama serves a native Anthropic-compatible endpoint,
// so this is no longer a validation failure (it was, pre-CON-75, per CON-63's
// design.md Decision 4). An incomplete `gateway` (present but no `baseUrl`)
// remains the one failure state, on either route — exercised here as a real
// subprocess so the printed output (not just the underlying
// collectConfigIssues() array) is covered, matching this file's own
// existing convention.

// --- CON-88: agent-merge-permission-preflight -------------------------------
// tasks.md 3.3: confirm the pre-existing byte-identical-output contract this
// file already checks (the teamKey section above) still holds
// for the default config (agentMerge.enabled: false, via withDefaults()) —
// the new "Agent-merge" section must add nothing to that output.

test('agentMerge.enabled defaults to false — validate prints no "Agent-merge" section at all', () => {
  const { out, status } = runValidate(baseConfig({}));
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /Agent-merge/);
  assert.doesNotMatch(out, /agentMerge\.permissions/);
});

// --- CON-44: local ticket provider — accepted, manual deprecated -----------
test('ticketProvider.kind local is accepted', () => {
  const { out, status } = runValidate(baseConfig({ ticketProvider: { kind: 'local', idExample: 'CON-1' } }));
  assert.equal(status, 0, out);
  assert.match(out, /✓\s+ticketProvider\s+local/);
  assert.doesNotMatch(out, /✗[^\n]*ticketProvider/);
});

// followUpLabel: the label the orchestrator applies when it files a standalone
// follow-up, so the board can tell follow-ups from original scope. Optional.
test('ticketProvider.followUpLabel as a non-empty string is accepted and reported', () => {
  const { out, status } = runValidate(baseConfig({
    ticketProvider: { kind: 'linear', idExample: 'ABC-123', followUpLabel: 'Follow-up' },
  }));
  assert.equal(status, 0, out);
  assert.match(out, /ticketProvider\.followUpLabel[^\n]*Follow-up/);
});

test('ticketProvider.followUpLabel absent — validate prints nothing about it', () => {
  const { out, status } = runValidate(baseConfig({}));
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /followUpLabel/);
});

test('ticketProvider.followUpLabel that is not a non-empty string fails and names the key', () => {
  for (const bad of [42, '', '   ', ['Follow-up'], { name: 'Follow-up' }]) {
    const { out, status } = runValidate(baseConfig({
      ticketProvider: { kind: 'linear', idExample: 'ABC-123', followUpLabel: bad },
    }));
    assert.notEqual(status, 0, 'expected a validation failure for ' + JSON.stringify(bad) + ':\n' + out);
    assert.match(out, /ticketProvider\.followUpLabel/, 'failure must name the key for ' + JSON.stringify(bad));
  }
});

test('ticketProvider.kind manual is accepted but warns that it is deprecated', () => {
  const { out } = runValidate(baseConfig({ ticketProvider: { kind: 'manual', idExample: 'ABC-123' } }));
  assert.match(out, /deprecated/);
  assert.match(out, /local/);
});
