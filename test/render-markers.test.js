'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { markRendered, markerText } = require('../lib/cli/marker');
const guard = require('../lib/cli/agent-guard');

// CON-137: every file sync owns outright says it must not be edited and names
// the source it was rendered from. The gate walks the render manifest of a full
// sync, so an emitter that forgets the marker fails here.

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
// CON-335: doctor reads this fixture, never the real Claude Code config.
process.env.CLAUDE_CONFIG_DIR = require('./support/claude-config').writeClaudeConfig(mkTmpDir('con335-claude-'));
const PLUGIN = '.opencode/plugins/concertino-agent-guard.js';

// The only rendered paths with no marker (documented in docs/config-reference.md).
const EXCEPTIONS = [
  '.claude/settings.json', // shared with the project's own content
  '.codex/config.toml', // shared
  '.codex/hooks.json', // schema owned by Codex
  '.concertino/workflow-state.template.md', // copied by hand into live state files
  'AGENTS.md', // shared
  'opencode.json', // shared
];

const MARKER_RE = /concertino:sync v\d+\.\d+\.\d+ — do not edit by hand\. Source: (\S+) /;

function run(args) {
  const r = spawnSync(process.execPath, [BIN].concat(args), { encoding: 'utf8' });
  return { out: (r.stdout || '') + (r.stderr || ''), status: r.status };
}

// All three harnesses, with every conditional output turned on.
function project(mutate) {
  const dir = mkTmpDir('con137-');
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  cfg.harnesses = ['claude-code', 'codex', 'opencode'];
  cfg.ticketProvider = {
    kind: 'linear', idExample: 'CON-1', followUpLabel: 'Follow-up',
    followUpPolicy: { parkedLabel: 'parked', neverParkLabels: [] },
  };
  cfg.providers = { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['codex'], models: {} } };
  if (mutate) mutate(cfg);
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg, null, 2));
  return dir;
}

function synced(mutate, before) {
  const dir = project(mutate);
  if (before) before(dir);
  const r = run(['sync', '--out=' + dir]);
  assert.equal(r.status, 0, r.out);
  return dir;
}

const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const manifest = (dir) => JSON.parse(rd(dir, 'scripts/concertino/.instrumentation-manifest.json'));

// The rendered paths that lack the marker, or name a source that does not exist.
function unmarked(dir, sourceRoots) {
  return manifest(dir).rendered.filter((rel) => {
    if (EXCEPTIONS.includes(rel)) return false;
    const m = MARKER_RE.exec(rd(dir, rel).slice(0, 1000));
    return !m || !sourceRoots.some((root) => fs.existsSync(path.join(root, m[1])));
  });
}

test('every file a full sync owns carries the marker and a source that exists', () => {
  const dir = synced();
  const rendered = manifest(dir).rendered;
  for (const rel of [
    'scripts/concertino/follow-up-policy.json', 'scripts/concertino/speeds.json',
    'scripts/concertino/gates.json',
    'scripts/concertino/.concertino.env', 'scripts/concertino/.instrumentation-manifest.json',
    '.codex/prompts/concertino-deliver.md', PLUGIN,
  ]) assert.ok(rendered.includes(rel), 'the render has ' + rel);
  for (const rel of EXCEPTIONS) assert.ok(rendered.includes(rel), 'exception still rendered: ' + rel);
  assert.deepEqual(unmarked(dir, [REPO]), []);
  for (const rel of EXCEPTIONS) assert.doesNotMatch(rd(dir, rel), /concertino:sync v/, rel);
});

test('the completeness check reports a file whose marker is dropped', () => {
  const dir = synced();
  const rel = 'scripts/concertino/cleanup.sh';
  const lines = rd(dir, rel).split('\n');
  fs.writeFileSync(path.join(dir, rel), [lines[0]].concat(lines.slice(2)).join('\n'));
  assert.deepEqual(unmarked(dir, [REPO]), [rel]);
});

test('the marker leaves the shebang, frontmatter and JSON readable', () => {
  const dir = synced();
  for (const rel of manifest(dir).rendered) {
    const text = rd(dir, rel);
    assert.ok((text.match(/concertino:sync v/g) || []).length <= 1, 'one marker at most: ' + rel);
    if (rel.endsWith('.json')) assert.doesNotThrow(() => JSON.parse(text), rel);
    if (/^\.(claude|opencode)\/(agents|commands)\//.test(rel)) assert.ok(text.startsWith('---\n'), rel);
    if (rel.startsWith('scripts/concertino/')) {
      const source = path.join(REPO, 'core', rel.replace('scripts/concertino/', 'scripts/'));
      if (fs.existsSync(source) && fs.readFileSync(source, 'utf8').startsWith('#!')) {
        assert.equal(text.split('\n')[0], fs.readFileSync(source, 'utf8').split('\n')[0], rel);
      }
    }
  }
});

test('a role rendered from a project override names the override', () => {
  const dir = synced(null, (d) => {
    fs.mkdirSync(path.join(d, '.concertino', 'roles'), { recursive: true });
    fs.writeFileSync(path.join(d, '.concertino', 'roles', 'executor.md'), '# mine\n');
  });
  for (const rel of ['.claude/agents/concertino-executor.md', '.codex/agents/concertino-executor.toml', '.opencode/agents/concertino-executor.md']) {
    assert.equal(MARKER_RE.exec(rd(dir, rel))[1], '.concertino/roles/executor.md', rel);
  }
});

test('markRendered places the marker by format and refuses an unknown one', () => {
  const line = markerText('s');
  assert.equal(markRendered('#!/bin/sh\necho\n', 'a.sh', 's'), '#!/bin/sh\n# ' + line + '\necho\n');
  assert.equal(markRendered('x\n', 'a.cjs', 's'), '// ' + line + '\nx\n');
  assert.equal(markRendered('---\nn: 1\n---\n', 'a.md', 's'), '---\n# ' + line + '\nn: 1\n---\n');
  assert.equal(markRendered('# T\n', 'a.md', 's'), '<!-- ' + line + ' -->\n# T\n');
  assert.deepEqual(JSON.parse(markRendered('{}\n', 'a.json', 's')), { _generated: line });
  assert.throws(() => markRendered('x', 'a.yaml', 's'), /no do-not-edit marker rule/);
});

test('doctor and diff read a fresh sync as clean, and doctor reports a hand edit', () => {
  const dir = synced();
  const clean = run(['doctor', '--out=' + dir]);
  assert.match(clean.out, /files match core/);
  assert.doesNotMatch(clean.out, /differs from core/);
  assert.match(run(['diff', '--out=' + dir]).out, /0 changed.*0 new/);
  fs.appendFileSync(path.join(dir, 'scripts', 'concertino', 'cleanup.sh'), '# local fix\n');
  assert.match(run(['doctor', '--out=' + dir]).out, /differs from core: scripts\/concertino\/cleanup\.sh/);
});

test('a sync over a plugin the previous version wrote replaces it, and disabling still removes it', () => {
  const previous = guard.renderOpencodePlugin().split('\n').filter((l) => !/concertino:sync v/.test(l)).join('\n');
  const dir = synced(null, (d) => {
    fs.mkdirSync(path.join(d, '.opencode', 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(d, PLUGIN), previous);
  });
  assert.equal(rd(dir, PLUGIN), guard.renderOpencodePlugin());
  assert.equal(rd(dir, PLUGIN).split('\n')[0], previous.split('\n')[0]);
  const cfg = JSON.parse(rd(dir, 'concertino.config.json'));
  cfg.agentGuard = { enabled: false };
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg, null, 2));
  assert.equal(run(['sync', '--out=' + dir]).status, 0);
  assert.equal(fs.existsSync(path.join(dir, PLUGIN)), false);
});

test('an ejected role keeps its version line and gets no do-not-edit text', () => {
  const dir = project();
  for (const harness of ['claude-code', 'codex', 'opencode']) {
    const r = spawnSync(process.execPath, [BIN, 'eject', '--role=executor', '--harness=' + harness, '--out=' + dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /# concertino:sync v/);
    assert.doesNotMatch(r.stdout, /do not edit by hand/);
  }
});
