'use strict';
// CON-324: the Linear tool names live in one module, the rendered roles get
// them by access level, and no other provider's role text names one.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const L = require('../core/scripts/lib/linear-tools.cjs');

const ROOT = path.resolve(__dirname, '..');
const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
const READERS = ['evaluator', 'skeptic', 'auditor'];
const RETIRED = /get_issue|save_issue|save_comment|list_issue_statuses/;

const concertino = (args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'concertino')].concat(args), {
  encoding: 'utf8', env: Object.assign({}, process.env, { NO_COLOR: '1' }),
});
const at = (dir) => ['--out=' + dir, '--config=' + path.join(dir, 'concertino.config.json')];

function render(kind, extra) {
  const dir = mkTmpDir('linear-tools-');
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
  delete cfg.$schema;
  cfg.harnesses = ['claude-code', 'codex', 'opencode'];
  cfg.ticketProvider = Object.assign({ kind, idExample: 'CON-1' }, extra);
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg));
  const r = concertino(['sync'].concat(at(dir)));
  assert.equal(r.status, 0, r.stderr);
  return dir;
}
const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const agent = (dir, role) => rd(dir, '.claude/agents/concertino-' + role + '.md');
const frontTools = (text) => text.split('\n---\n')[0].split('\ntools:\n')[1].split('\n').map((l) => l.trim().slice(2));
const roleFiles = (dir) => ['.claude/agents', '.claude/commands', '.codex/roles', '.codex/agents', '.opencode/agents', '.opencode/commands']
  .flatMap((d) => fs.readdirSync(path.join(dir, d)).map((f) => d + '/' + f));
const orchFiles = ['.claude/agents/concertino-orchestrator.md', '.codex/roles/concertino-orchestrator.md', '.opencode/agents/concertino-orchestrator.md'];

const LINEAR = render('linear');

test('a read-only role gets the read tool only, and the executor none', () => {
  const linearOf = (role) => frontTools(agent(LINEAR, role)).filter((t) => t.startsWith('mcp__linear__'));
  assert.deepEqual(linearOf('orchestrator'), ['RetrieveEntities', 'UpdateIssue', 'PostComment', 'CreateIssue'].map((t) => 'mcp__linear__' + t));
  for (const role of READERS) assert.deepEqual(linearOf(role), ['mcp__linear__RetrieveEntities'], role);
  assert.deepEqual(linearOf('executor'), []);
  assert.deepEqual(L.toolsForRole('nobody'), []);
});

test('diff and eject compose the same tool lists as sync', () => {
  assert.match(concertino(['diff'].concat(at(LINEAR))).stdout, /0 changed.*0 new/);
  for (const role of ROLES) {
    const r = concertino(['eject', '--role=' + role].concat(at(LINEAR)));
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(frontTools(r.stdout), frontTools(agent(LINEAR, role)), role);
  }
});

test('no core role file or adapter manifest names a Linear MCP tool', () => {
  const files = ROLES.map((r) => 'core/roles/' + r + '.md').concat('adapters/claude-code/agents.json');
  for (const f of files) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /mcp__linear|RetrieveEntities|UpdateIssue|PostComment|CreateIssue|save_issue|save_comment|list_issue_statuses/, f);
  }
});

test('the rendered role text names no retired tool', () => {
  // GitHub's own `get_issue` is a different server's tool, so Linear renders only.
  for (const f of roleFiles(LINEAR)) assert.doesNotMatch(rd(LINEAR, f), RETIRED, f);
});

test('the orchestrator is told to check the tools at the start, on every harness, and how one counts as present', () => {
  for (const f of orchFiles) {
    const t = rd(LINEAR, f);
    assert.match(t, /Check the Linear tools before the first fetch/, f);
    assert.match(t, /before any branch or worktree exists/, f);
    assert.match(t, /On Claude Code: only under its exact name `mcp__linear__<tool>`/, f);
    assert.match(t, /On Codex and OpenCode: a tool of that name on the Linear server counts under any prefix \(OpenCode names it `linear_<tool>`\)/, f);
    assert.match(t, /report `BLOCKER` naming the tool/, f);
  }
});

test('the resume check is rendered with and without a follow-up policy', () => {
  const withPolicy = render('linear', { followUpLabel: 'Follow-up', followUpPolicy: { parkedLabel: 'parked', neverParkLabels: ['Bug'] } });
  for (const dir of [LINEAR, withPolicy]) {
    for (const f of orchFiles) {
      const t = rd(dir, f);
      assert.match(t, /Check the Linear tools before anything else on a resumed run/, f);
      assert.match(t, /address-failure entry point, including when it rebuilds that file from evidence/, f);
    }
  }
});

test('the roles that read the ticket are told the call, the presence rule and BLOCKER', () => {
  const files = READERS.flatMap((r) => ['.claude/agents/', '.opencode/agents/', '.codex/roles/'].map((d) => d + 'concertino-' + r + '.md'));
  for (const f of files) {
    const t = rd(LINEAR, f);
    assert.match(t, /call `mcp__linear__RetrieveEntities` with/, f);
    assert.match(t, /counts under any prefix/, f);
    assert.match(t, /return `BLOCKER` naming the tool/, f);
    assert.doesNotMatch(t, /UpdateIssue|PostComment|CreateIssue/, f);
  }
});

test('github and local role, agent and command text names no Linear MCP tool', () => {
  for (const kind of ['github', 'local']) {
    const dir = render(kind);
    for (const f of roleFiles(dir)) {
      // command.md gives `mcp__linear__*` as an example of a provider's tools; it names no tool.
      assert.doesNotMatch(rd(dir, f), /mcp__linear__(?!\*)|RetrieveEntities|CreateIssue/, kind + ' ' + f);
    }
    assert.doesNotMatch(agent(dir, 'orchestrator'), /includeRelations|\{\{block:/, kind);
  }
});
