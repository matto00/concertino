'use strict';
// CON-199: the rendered skeptic reads and dispositions every earlier design
// report itself, and the rendered orchestrator does not brief it on them.
// Syncs into a throwaway --out only.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const EXAMPLE = path.join(REPO, 'config', 'examples', 'generic.json');
const ROLE_PATH = {
  'claude-code': (role) => `.claude/agents/concertino-${role}.md`,
  codex: (role) => `.codex/roles/concertino-${role}.md`,
  opencode: (role) => `.opencode/agents/concertino-${role}.md`,
};

const out = mkTmpDir('concertino-prior-reports-');
const config = Object.assign(JSON.parse(fs.readFileSync(EXAMPLE, 'utf8')), { harnesses: Object.keys(ROLE_PATH) });
const configFile = path.join(out, 'concertino.config.json');
fs.writeFileSync(configFile, JSON.stringify(config));
const synced = spawnSync(process.execPath, [BIN, 'sync', '--out=' + out, '--config=' + configFile], { encoding: 'utf8' });

// Line wrapping is not part of the rule.
const read = (harness, role) => {
  assert.equal(synced.status, 0, synced.stdout + synced.stderr);
  return fs.readFileSync(path.join(out, ROLE_PATH[harness](role)), 'utf8').replace(/\s+/g, ' ');
};

for (const harness of Object.keys(ROLE_PATH)) {
  test(`${harness}: the skeptic reads and dispositions every earlier design report`, () => {
    const doc = read(harness, 'skeptic');
    // Sync fills `<change-dir>` with the spec provider's change directory.
    assert.match(doc, /scripts\/concertino\/prior-reports\.sh "WORKTREE_PATH\/[^"]*<CHANGE_NAME>" skeptic-design/);
    assert.match(doc, /A `FAIL` is a `BLOCKER`/);
    assert.match(doc, /read every listed path in full/);
    assert.match(doc, /orchestrator never replaces this output/);
    assert.match(doc, /### Stated selection criterion/);
    assert.match(doc, /### Prior change requests/);
    assert.match(doc, /quoted verbatim and marked `RESOLVED`.*or `UNRESOLVED`/);
    assert.match(doc, /one disposition per argument/);
    assert.match(doc, /Any `UNRESOLVED` blocking request means `REFUTE`; one with no class is blocking/);
    assert.match(doc, /read the recorded `escalation\.answered` yourself/);
    assert.match(doc, /### Criterion drift/);
    assert.match(doc, /`refinement` or `substitution`/);
    assert.match(doc, /earlier criterion was not recorded/);
  });

  test(`${harness}: the orchestrator does not brief the skeptic on earlier objections`, () => {
    const doc = read(harness, 'orchestrator');
    assert.match(doc, /Never restate, summarize or answer them in a design-gate spawn input as a substitute for the reports/);
    assert.match(doc, /labelled as your claim/);
  });
}

test('sync ships prior-reports.sh, executable', () => {
  assert.equal(synced.status, 0, synced.stdout + synced.stderr);
  const mode = fs.statSync(path.join(out, 'scripts', 'concertino', 'prior-reports.sh')).mode;
  assert.ok(mode & 0o100);
});
