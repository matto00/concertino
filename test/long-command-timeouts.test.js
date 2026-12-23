'use strict';
// CON-184: every rendered role doc carries the long-command rule, in the
// wording of its harness. Syncs into a throwaway --out only.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const EXAMPLE = path.join(REPO, 'config', 'examples', 'generic.json');
const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
const ROLE_PATH = {
  'claude-code': (role) => `.claude/agents/concertino-${role}.md`,
  codex: (role) => `.codex/roles/concertino-${role}.md`,
  opencode: (role) => `.opencode/agents/concertino-${role}.md`,
};
const COMMANDS = ['git commit', 'squash-branch.sh', 'check-pr-mergeable.sh', 'test commands', 'gh pr checks --watch'];

const out = mkTmpDir('concertino-long-command-');
const config = Object.assign(JSON.parse(fs.readFileSync(EXAMPLE, 'utf8')), { harnesses: Object.keys(ROLE_PATH) });
const configFile = path.join(out, 'concertino.config.json');
fs.writeFileSync(configFile, JSON.stringify(config));
const synced = spawnSync(process.execPath, [BIN, 'sync', '--out=' + out, '--config=' + configFile], { encoding: 'utf8' });

const read = (harness, role) => {
  assert.equal(synced.status, 0, synced.stdout + synced.stderr);
  return fs.readFileSync(path.join(out, ROLE_PATH[harness](role)), 'utf8');
};
// Only the rule's own section: other text names a Claude Code timeout in every
// harness's orchestrator doc.
function section(harness, role) {
  const doc = read(harness, role);
  const start = doc.indexOf('\n## Long commands\n');
  assert.notEqual(start, -1, `${harness} ${role} has no "Long commands" section`);
  const end = doc.indexOf('\n## ', start + 1);
  return doc.slice(start, end === -1 ? undefined : end);
}

for (const harness of Object.keys(ROLE_PATH)) {
  test(`${harness}: every role requires a long timeout and in-turn waiting`, () => {
    for (const role of ROLES) {
      const s = section(harness, role);
      const where = `${harness} ${role}`;
      for (const c of COMMANDS) assert.ok(s.includes(c), `${where} does not name ${c}`);
      assert.ok(!read(harness, role).includes('{{block:'), `${where} has an unresolved block`);
      assert.match(s, /wait for it in this turn\. Do not start it again, do not kill it and do not end your turn/, where);
      assert.match(s, /only when the harness reports that the command has exited/, where);
      assert.match(s, /silent or unchanged output is not completion/, where);
      assert.match(s, /after 30 minutes in total.*stop as blocked/, where);
      assert.match(s, /check the effect first\. Run it again only if the effect is absent/, where);
      if (harness === 'claude-code') {
        assert.ok(s.includes('Pass `timeout: 600000`'), where);
      } else {
        assert.ok(s.includes('per-call timeout to its longest allowed value'), where);
        assert.doesNotMatch(s, /600000|120000/, where);
      }
    }
  });

  test(`${harness}: the auditor waits on a running merge script and bounds re-runs`, () => {
    const doc = read(harness, 'auditor');
    assert.match(doc, /still running\*\* \(moved to the\s+background\): wait for it/);
    assert.match(doc, /Never start it a second\s+time while it runs/);
    assert.match(doc, /was killed, or ended without reporting\*\*/);
    assert.match(doc, /At most \*\*3 runs in total\*\*/);
    // The old wording re-ran on any tool timeout, a still-running script included.
    assert.doesNotMatch(doc, /A tool timeout while|(in|or) a tool\s+timeout|third\s+tool timeout/);
  });

  test(`${harness}: the await-sentinel example fits in one call`, () => {
    const doc = read(harness, 'orchestrator');
    assert.match(doc, /await-sentinel\.sh \/tmp\/exec-cycle-2\.sentinel 540\n/);
  });
}
