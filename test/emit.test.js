'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { emitClaude, emitCodex, emitOpencode, copyAssets, mergeCostHookSettings, writeRenderManifest, readRenderedList } = require('../lib/cli/emit');
const { withDefaults } = require('../lib/config');
const { mkTmpDir } = require('./support/tmp');

// CON-98, design.md Decision 4/6, tasks.md 7.4: `concertino-address-failure.md`
// is written for claude-code and NOT for codex/opencode — the equivalent unit
// test called for in place of a full `concertino sync` shell test, following
// the same fixture (config/examples/generic.json) sync-core-resolution.test.sh
// uses for its own throwaway "project" runs.

const REPO = path.resolve(__dirname, '..');
const CORE = path.join(REPO, 'core');

function baseConfig(over) {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  return withDefaults(Object.assign({}, raw, over));
}

function tmpOut() {
  return mkTmpDir('concertino-emit-');
}

// write() (lib/cli/shared.js) logs every file it writes to console — silence
// it for the duration of the emit call so this test's own output stays
// readable, restoring unconditionally afterward.
function silently(fn) {
  const orig = console.log;
  console.log = () => {};
  try { fn(); } finally { console.log = orig; }
}

test('emitClaude writes .claude/commands/concertino-address-failure.md, resolving {{project}}/{{idExample}}', () => {
  const out = tmpOut();
  const c = baseConfig({ harnesses: ['claude-code'], project: { name: 'acme', baseBranch: 'main' }, ticketProvider: { kind: 'github', idExample: '#42' } });
  silently(() => emitClaude(c, out, CORE, false));

  const p = path.join(out, '.claude', 'commands', 'concertino-address-failure.md');
  assert.ok(fs.existsSync(p), 'concertino-address-failure.md should be written');
  const body = fs.readFileSync(p, 'utf8');
  assert.match(body, /acme/, '{{project}} should be resolved');
  assert.match(body, /#42/, '{{idExample}} should be resolved');
  assert.doesNotMatch(body, /\{\{project\}\}|\{\{idExample\}\}/, 'no unresolved template tokens should remain');

  // The ordinary /concertino-deliver command must still be written unchanged
  // — this is additive, not a replacement.
  assert.ok(fs.existsSync(path.join(out, '.claude', 'commands', 'concertino-deliver.md')));
});

test('emitCodex writes no equivalent address-failure prompt file', () => {
  const out = tmpOut();
  const c = baseConfig({ harnesses: ['codex'] });
  silently(() => emitCodex(c, out, CORE, false));

  assert.ok(fs.existsSync(path.join(out, '.codex', 'prompts', 'concertino-deliver.md')),
    'the ordinary codex prompt should still be written');
  assert.equal(fs.existsSync(path.join(out, '.codex', 'prompts', 'concertino-address-failure.md')), false);
  // Defensive: no address-failure anything anywhere under .codex/.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const codexFiles = fs.existsSync(path.join(out, '.codex')) ? walk(path.join(out, '.codex')) : [];
  assert.ok(!codexFiles.some((f) => f.includes('address-failure')));
});

test('emitOpencode writes no equivalent address-failure prompt file', () => {
  const out = tmpOut();
  const c = baseConfig({ harnesses: ['opencode'] });
  silently(() => emitOpencode(c, out, CORE, false));

  assert.ok(fs.existsSync(path.join(out, '.opencode', 'commands', 'concertino-deliver.md')),
    'the ordinary opencode command should still be written');
  assert.equal(fs.existsSync(path.join(out, '.opencode', 'commands', 'concertino-address-failure.md')), false);
});

// track-per-run-cost-spend, tasks.md 1.3: copyAssets() (lib/cli/emit.js)
// already copies EVERY file in core/scripts/ into scripts/concertino/,
// chmod +x only the `.sh` ones — never a per-file allowlist. This is what
// lets `core/scripts/report-cost.sh` and `core/scripts/pricing-table.json`
// reach a rendered project with no code change to this function. Asserted
// generically (every core/scripts/ entry has a same-named counterpart in
// scripts/concertino/) rather than by name, so this test also protects
// whichever NEXT new file core/scripts/ gains.
test('copyAssets copies every core/scripts/ file into scripts/concertino/, chmod +x only .sh', () => {
  const out = tmpOut();
  silently(() => copyAssets(out, CORE, false, true));

  const coreScripts = fs.readdirSync(path.join(CORE, 'scripts'));
  assert.ok(coreScripts.length > 0, 'sanity: core/scripts/ should not be empty');
  for (const f of coreScripts) {
    const dest = path.join(out, 'scripts', 'concertino', f);
    assert.ok(fs.existsSync(dest), `scripts/concertino/${f} should exist after copyAssets`);
    if (f.endsWith('.sh')) {
      const mode = fs.statSync(dest).mode;
      assert.ok(mode & 0o111, `scripts/concertino/${f} should be executable`);
    }
  }
  // The two new files this change adds, named explicitly so a future rename
  // of either still fails loudly here rather than only in the generic loop
  // above.
  assert.ok(fs.existsSync(path.join(out, 'scripts', 'concertino', 'report-cost.sh')));
  assert.ok(fs.existsSync(path.join(out, 'scripts', 'concertino', 'pricing-table.json')));
});

// CON-191 design.md Decision 3/4: copyAssets() writes a render-time
// instrumentation-digest manifest alongside the scripts it copies — the
// baseline setup-worktree.sh's own live digest is compared against at run
// start. Computed RECURSIVELY over every *.sh file actually written into
// scripts/concertino/ (including scripts/concertino/lib/**), never core/'s
// own templates.
//
// CON-191 skeptic-final-1 (round 1, REFUTE): this test originally counted
// only TOP-LEVEL *.sh files via a plain fs.readdirSync(), which is exactly
// the non-recursive shape the skeptic's probe found the production code
// itself using — that version of this test would have stayed green even if
// computeInstrumentationManifest() silently kept excluding
// scripts/concertino/lib/**. Fixed to walk recursively (mirroring
// listFilesRecursive()) so this test actually fails if that regresses.
function listShFilesRecursive(dir, prefix) {
  const out = [];
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...listShFilesRecursive(abs, rel));
    else if (entry.isFile() && entry.name.endsWith('.sh')) out.push(rel);
  }
  return out;
}

test('copyAssets writes .instrumentation-manifest.json alongside the rendered scripts', () => {
  const out = tmpOut();
  silently(() => copyAssets(out, CORE, false, true));

  const manifestPath = path.join(out, 'scripts', 'concertino', '.instrumentation-manifest.json');
  assert.ok(fs.existsSync(manifestPath), '.instrumentation-manifest.json should be written');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(typeof manifest.digest, 'string');
  assert.ok(manifest.digest.length > 0);
  assert.ok(manifest.files && typeof manifest.files === 'object');

  // Every *.sh file actually rendered — anywhere under scripts/concertino/,
  // including scripts/concertino/lib/** — has an entry keyed by its
  // relative path, and nothing else does.
  const renderedShFiles = listShFilesRecursive(path.join(out, 'scripts', 'concertino'), '');
  assert.ok(renderedShFiles.length > 0, 'sanity: some .sh files should have been rendered');
  // Sanity that this test actually exercises the nested case, not just the
  // top-level one (guards against the fixture itself silently losing its
  // lib/*.sh files in some future core/scripts/ reorganisation).
  assert.ok(renderedShFiles.some((f) => f.startsWith('lib/')),
    'sanity: at least one rendered .sh file should be nested under lib/');
  for (const f of renderedShFiles) {
    assert.ok(Object.prototype.hasOwnProperty.call(manifest.files, f), `manifest should record ${f}`);
  }
  assert.equal(Object.keys(manifest.files).length, renderedShFiles.length);
});

// A dry run must never write the manifest — dry runs write nothing at all.
test('copyAssets does not write .instrumentation-manifest.json on a dry run', () => {
  const out = tmpOut();
  silently(() => copyAssets(out, CORE, true, true));
  assert.equal(fs.existsSync(path.join(out, 'scripts', 'concertino', '.instrumentation-manifest.json')), false);
});

// CON-253: writeRenderManifest declares the rendered paths setup-worktree.sh
// copies into a worktree. Repo-relative, forward-slash, sorted, including the
// manifest itself; the CON-191 digest keys are kept.
test('writeRenderManifest records rendered paths relative to out, plus itself', () => {
  const out = tmpOut();
  silently(() => copyAssets(out, CORE, false, true));
  const agent = path.join(out, '.claude', 'agents', 'concertino-executor.md');
  fs.mkdirSync(path.dirname(agent), { recursive: true });
  fs.writeFileSync(agent, 'x');
  silently(() => writeRenderManifest(out, [agent, path.join(out, 'scripts', 'concertino', 'cleanup.sh'), path.join(out, '..', 'outside.md')]));
  const onDisk = JSON.parse(fs.readFileSync(path.join(out, 'scripts', 'concertino', '.instrumentation-manifest.json'), 'utf8'));
  assert.deepEqual(onDisk.rendered, [
    '.claude/agents/concertino-executor.md',
    'scripts/concertino/.instrumentation-manifest.json',
    'scripts/concertino/cleanup.sh',
  ]);
  assert.equal(typeof onDisk.digest, 'string');
  assert.ok(onDisk.files['cleanup.sh']);
  assert.deepEqual(readRenderedList(out), onDisk.rendered);
});

// A `sync --harness` narrowed render carries over earlier entries that still
// exist, and drops ones whose file is gone.
test('writeRenderManifest carries over earlier entries that still exist on disk', () => {
  const out = tmpOut();
  silently(() => copyAssets(out, CORE, false, true));
  const agent = path.join(out, '.claude', 'agents', 'concertino-executor.md');
  fs.mkdirSync(path.dirname(agent), { recursive: true });
  fs.writeFileSync(agent, 'x');
  silently(() => writeRenderManifest(out, [path.join(out, 'AGENTS.md')],
    ['.claude/agents/concertino-executor.md', '.claude/agents/concertino-gone.md']));
  assert.deepEqual(readRenderedList(out), [
    '.claude/agents/concertino-executor.md',
    'AGENTS.md',
    'scripts/concertino/.instrumentation-manifest.json',
  ]);
});

// track-per-run-cost-spend, tasks.md 2.2/design.md Decision 1/3:
// mergeCostHookSettings wires report-cost.sh into BOTH SessionEnd and
// SubagentStop — SessionEnd alone only ever reports the orchestrator role.
function readSettings(out) {
  return JSON.parse(fs.readFileSync(path.join(out, '.claude', 'settings.json'), 'utf8'));
}

const USAGE_COMMAND = '"$CLAUDE_PROJECT_DIR"/scripts/concertino/report-cost.sh';

test('mergeCostHookSettings: tracking off never creates .claude/settings.json', () => {
  const out = tmpOut();
  mergeCostHookSettings(baseConfig({ costTracking: { enabled: false, tokens: false } }), out, false);
  assert.equal(fs.existsSync(path.join(out, '.claude', 'settings.json')), false);
});

test('mergeCostHookSettings: a fresh default sync writes the Stop, SessionEnd and SubagentStop hook entries', () => {
  const out = tmpOut();
  mergeCostHookSettings(withDefaults(baseConfig({})), out, false);
  const settings = readSettings(out);
  for (const eventName of ['Stop', 'SessionEnd', 'SubagentStop']) {
    assert.ok(Array.isArray(settings.hooks[eventName]), `${eventName} should be an array`);
    const hasEntry = settings.hooks[eventName].some((e) =>
      e.hooks.some((h) => h.command === USAGE_COMMAND));
    assert.ok(hasEntry, `${eventName} should carry the report-cost.sh command`);
  }
});

test('mergeCostHookSettings: preserves pre-existing unrelated settings and hooks', () => {
  const out = tmpOut();
  fs.mkdirSync(path.join(out, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(out, '.claude', 'settings.json'), JSON.stringify({
    permissions: { allow: ['Bash(git *)'] },
    hooks: { PreToolUse: [{ matcher: '', hooks: [{ type: 'command', command: 'some-other-hook.sh' }] }] },
  }));
  mergeCostHookSettings(withDefaults(baseConfig({ costTracking: { enabled: true } })), out, false);
  const settings = readSettings(out);
  assert.deepEqual(settings.permissions.allow, ['Bash(git *)']);
  assert.ok(settings.hooks.PreToolUse.some((e) => e.hooks.some((h) => h.command === 'some-other-hook.sh')));
  assert.ok(settings.hooks.SessionEnd.some((e) => e.hooks.some((h) => h.command === USAGE_COMMAND)));
  assert.ok(settings.hooks.SubagentStop.some((e) => e.hooks.some((h) => h.command === USAGE_COMMAND)));
});

test('mergeCostHookSettings: re-running does not duplicate the hook entry', () => {
  const out = tmpOut();
  const c = withDefaults(baseConfig({ costTracking: { enabled: true } }));
  mergeCostHookSettings(c, out, false);
  mergeCostHookSettings(c, out, false);
  const settings = readSettings(out);
  for (const eventName of ['Stop', 'SessionEnd', 'SubagentStop']) {
    const matches = settings.hooks[eventName].filter((e) =>
      e.hooks.some((h) => h.command === USAGE_COMMAND));
    assert.equal(matches.length, 1, `${eventName} should carry exactly one report-cost.sh entry after two syncs`);
  }
});

test('emitClaude wires both mergeAgentMergeSettings and mergeCostHookSettings into the same settings.json', () => {
  const out = tmpOut();
  const c = baseConfig({
    harnesses: ['claude-code'],
    agentMerge: { enabled: true, mergeMethod: 'squash' },
    costTracking: { enabled: true },
  });
  silently(() => emitClaude(c, out, CORE, false));
  const settings = readSettings(out);
  assert.ok(settings.permissions.allow.includes('Bash(gh pr merge:*)'));
  assert.ok(settings.hooks.SessionEnd.some((e) => e.hooks.some((h) => h.command === USAGE_COMMAND)));
  assert.ok(settings.hooks.SubagentStop.some((e) => e.hooks.some((h) => h.command === USAGE_COMMAND)));
});

// ---------------------------------------------------------------------------
// CON-236: the merge script rule. Sync adds exactly one new rule,
// `Bash(scripts/concertino/merge-pr.sh:*)`, with agent-merge on and claude-code
// a harness; with agent-merge off it removes that one string and nothing else.
// ---------------------------------------------------------------------------
const { spawnSync } = require('node:child_process');
const { mergeAgentMergeSettings, planClaudeSettings } = require('../lib/cli/claude-settings');
const MERGE_RULE = 'Bash(scripts/concertino/merge-pr.sh:*)';
const OLD_RULES = ['Bash(gh pr merge:*)', 'Task(concertino-auditor)'];

function writeSettings(out, obj, raw) {
  fs.mkdirSync(path.join(out, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(out, '.claude', 'settings.json'), raw !== undefined ? raw : JSON.stringify(obj));
}
function settingsText(out) { return fs.readFileSync(path.join(out, '.claude', 'settings.json'), 'utf8'); }
// The agent guard (CON-261) also writes settings.json; off here so only the merge rules are in play.
// Usage tracking is off so these see the merge rules alone.
function mergeOn(on) { return baseConfig({ harnesses: ['claude-code'], agentGuard: { enabled: false }, costTracking: { enabled: false, tokens: false }, agentMerge: { enabled: on, mergeMethod: 'squash' } }); }

test('CON-236 P1: agent-merge on adds all three rules, the merge script rule among them', () => {
  const out = tmpOut();
  silently(() => emitClaude(mergeOn(true), out, CORE, false));
  const allow = readSettings(out).permissions.allow;
  for (const rule of OLD_RULES.concat([MERGE_RULE])) assert.ok(allow.includes(rule), rule);
  assert.equal(allow.length, 3, 'exactly three rules, no others');
});

test('CON-236 P1: syncing twice does not duplicate the rule', () => {
  const out = tmpOut();
  silently(() => emitClaude(mergeOn(true), out, CORE, false));
  silently(() => emitClaude(mergeOn(true), out, CORE, false));
  assert.equal(readSettings(out).permissions.allow.filter((r) => r === MERGE_RULE).length, 1);
});

test('CON-236 P1: agent-merge on without claude-code writes no settings.json', () => {
  const out = tmpOut();
  const cfg = path.join(out, 'cfg.json');
  const raw = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  raw.harnesses = ['codex'];
  raw.agentMerge = { enabled: true, mergeMethod: 'squash' };
  fs.writeFileSync(cfg, JSON.stringify(raw));
  const proj = tmpOut();
  const r = spawnSync(process.execPath, [path.join(REPO, 'bin', 'concertino'), 'sync', '--out=' + proj, '--config=' + cfg], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.existsSync(path.join(proj, '.claude', 'settings.json')), false);
  assert.ok(fs.existsSync(path.join(proj, 'scripts', 'concertino')), 'the sync itself ran');
});

test('CON-236 P4: agent-merge off removes exactly the merge script rule and nothing else', () => {
  const out = tmpOut();
  writeSettings(out, {
    model: 'x',
    permissions: { allow: ['Bash(git *)'].concat(OLD_RULES, [MERGE_RULE, 'Read(~/x)']), deny: ['Bash(rm -rf:*)'] },
    hooks: { PreToolUse: [] },
  });
  silently(() => emitClaude(mergeOn(false), out, CORE, false));
  const s = readSettings(out);
  assert.deepEqual(s.permissions.allow, ['Bash(git *)'].concat(OLD_RULES, ['Read(~/x)']));
  assert.deepEqual(s.permissions.deny, ['Bash(rm -rf:*)']);
  assert.equal(s.model, 'x');
  assert.deepEqual(s.hooks, { PreToolUse: [] });
});

test('CON-236 P4: agent-merge off leaves the two older rules, even all by themselves', () => {
  const out = tmpOut();
  writeSettings(out, { permissions: { allow: OLD_RULES.slice() } });
  const before = settingsText(out);
  silently(() => emitClaude(mergeOn(false), out, CORE, false));
  assert.equal(settingsText(out), before, 'byte for byte');
});

test('CON-236 P4: agent-merge off never creates settings.json', () => {
  const out = tmpOut();
  silently(() => emitClaude(mergeOn(false), out, CORE, false));
  assert.equal(fs.existsSync(path.join(out, '.claude', 'settings.json')), false);
});

test('CON-236 P4: agent-merge off leaves a wrong-typed permissions or allow, and an unreadable file, as they are', () => {
  for (const body of [
    '{"permissions":"nope"}',
    '{"permissions":{"allow":"nope"}}',
    '{"permissions":["a"]}',
    '{"permissions":{"allow":{"0":"Bash(scripts/concertino/merge-pr.sh:*)"}}}',
    '{ this is not json',
  ]) {
    const out = tmpOut();
    writeSettings(out, null, body);
    silently(() => emitClaude(mergeOn(false), out, CORE, false));
    assert.equal(settingsText(out), body, body);
  }
});

test('CON-236 P4: off then on then off round-trips', () => {
  const out = tmpOut();
  silently(() => emitClaude(mergeOn(true), out, CORE, false));
  silently(() => emitClaude(mergeOn(false), out, CORE, false));
  const afterOff = readSettings(out).permissions.allow;
  assert.deepEqual(afterOff, OLD_RULES);
  silently(() => emitClaude(mergeOn(true), out, CORE, false));
  assert.ok(readSettings(out).permissions.allow.includes(MERGE_RULE));
});

test('CON-236 P4: diff and sync share the planner, so diff shows the removal', () => {
  const out = tmpOut();
  writeSettings(out, { permissions: { allow: OLD_RULES.concat([MERGE_RULE]) } });
  const plan = planClaudeSettings(mergeOn(false), out);
  assert.equal(plan.kind, 'write');
  assert.ok(!JSON.parse(plan.text).permissions.allow.includes(MERGE_RULE));
  const planOn = planClaudeSettings(mergeOn(true), tmpOut());
  assert.equal(planOn.kind, 'write');
  assert.ok(JSON.parse(planOn.text).permissions.allow.includes(MERGE_RULE));
});

test('CON-236 P1: the one-feature writer keeps working with the new rule', () => {
  const out = tmpOut();
  silently(() => mergeAgentMergeSettings(mergeOn(true), out, false));
  assert.ok(readSettings(out).permissions.allow.includes(MERGE_RULE));
});

test('CON-236 P2: a repo with agent-merge off keeps its merge rule in settings.local.json through a sync, and the permission check passes before and after', () => {
  const proj = tmpOut();
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: proj });
  spawnSync('git', ['-c', 'user.email=t@t.test', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: proj });
  fs.writeFileSync(path.join(proj, 'concertino.config.json'), JSON.stringify({ agentMerge: { enabled: false } }));
  writeSettings(proj, { permissions: { allow: OLD_RULES.slice() } });
  const local = path.join(proj, '.claude', 'settings.local.json');
  fs.writeFileSync(local, JSON.stringify({ permissions: { allow: [MERGE_RULE] } }));
  const localBefore = fs.readFileSync(local, 'utf8');
  const lib = path.join(proj, 'scripts', 'concertino', 'lib');
  fs.mkdirSync(lib, { recursive: true });
  fs.copyFileSync(path.join(CORE, 'scripts', 'check-agent-merge-permission.sh'), path.join(proj, 'scripts', 'concertino', 'check-agent-merge-permission.sh'));
  fs.chmodSync(path.join(proj, 'scripts', 'concertino', 'check-agent-merge-permission.sh'), 0o755);
  fs.copyFileSync(path.join(CORE, 'scripts', 'lib', 'merge-settings.cjs'), path.join(lib, 'merge-settings.cjs'));
  const env = Object.assign({}, process.env, { HOME: mkTmpDir('concertino-home-') });
  delete env.CLAUDE_CONFIG_DIR;
  const check = () => spawnSync(path.join(proj, 'scripts', 'concertino', 'check-agent-merge-permission.sh'), [proj], { encoding: 'utf8', env });
  assert.equal(check().status, 0, 'before the sync: ' + check().stderr);
  silently(() => emitClaude(mergeOn(false), proj, CORE, false));
  assert.equal(fs.readFileSync(local, 'utf8'), localBefore, 'sync never touches settings.local.json');
  assert.equal(check().status, 0, 'after the sync: ' + check().stderr);
});
