'use strict';
// CON-261: rendering the guard into each harness. Pure merge functions first,
// then a real `sync`, `diff` and `doctor` into a throwaway --out directory.
//
// SAFETY: nothing here touches this repo's own .claude/, .codex/ or .opencode/.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { mkTmpDir } = require('./support/tmp');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
// CON-335: doctor reads this fixture, never the real Claude Code config.
process.env.CLAUDE_CONFIG_DIR = require('./support/claude-config').writeClaudeConfig(mkTmpDir('con335-claude-'));
const EXAMPLE = path.join(REPO, 'config', 'examples', 'generic.json');
const guard = require('../lib/cli/agent-guard');

const MARK = 'scripts/concertino/agent-guard.cjs';
const ON = { enabled: true, refuseInPlaceEdits: true };
const OFF = { enabled: false, refuseInPlaceEdits: true };

function ours(handler) { return handler && typeof handler.command === 'string' && handler.command.includes(MARK); }
function groups(obj, event) { return (obj.hooks && obj.hooks[event]) || []; }
function countOurs(obj) {
  let n = 0;
  for (const ev of Object.keys(obj.hooks || {})) {
    for (const g of obj.hooks[ev] || []) for (const h of g.hooks || []) if (ours(h)) n++;
  }
  return n;
}

// ---------- Claude Code: merge --------------------------------------------------
test('claude: a fresh settings file gets one PreToolUse group with the exact command', () => {
  const r = guard.mergeClaudeSettings(null, ON);
  assert.equal(r.error, undefined);
  assert.equal(r.changed, true);
  const s = JSON.parse(r.text);
  const g = groups(s, 'PreToolUse');
  assert.equal(g.length, 1);
  assert.equal(g[0].matcher, 'Bash|Monitor|Read|Grep');
  assert.equal(g[0].hooks.length, 1);
  assert.equal(g[0].hooks[0].type, 'command');
  assert.equal(g[0].hooks[0].timeout, 10);
  assert.equal(g[0].hooks[0].command, 'node "$CLAUDE_PROJECT_DIR"/scripts/concertino/agent-guard.cjs --in-place-edits=refuse');
  assert.ok(r.text.endsWith('\n'));
});
test('claude: refuseInPlaceEdits false renders --in-place-edits=allow', () => {
  const s = JSON.parse(guard.mergeClaudeSettings(null, { enabled: true, refuseInPlaceEdits: false }).text);
  assert.match(groups(s, 'PreToolUse')[0].hooks[0].command, /--in-place-edits=allow$/);
});
const FOREIGN = {
  permissions: { allow: ['Bash(npm test:*)'], deny: ['Bash(rm -rf /:*)'] },
  someKey: 'human-value',
  hooks: {
    PreToolUse: [
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo first' }, { type: 'command', command: 'echo second' }] },
      { matcher: 'Edit', hooks: [{ type: 'command', command: 'echo edit' }] },
    ],
    SessionEnd: [{ matcher: '', hooks: [{ type: 'command', command: 'echo end' }] }],
  },
};
test('claude: other keys, events, groups and handlers survive in order, and ours is appended once', () => {
  const text = JSON.stringify(FOREIGN, null, 2) + '\n';
  const r = guard.mergeClaudeSettings(text, ON);
  const s = JSON.parse(r.text);
  assert.deepEqual(s.permissions, FOREIGN.permissions);
  assert.equal(s.someKey, 'human-value');
  assert.deepEqual(s.hooks.SessionEnd, FOREIGN.hooks.SessionEnd);
  const g = groups(s, 'PreToolUse');
  assert.equal(g.length, 3);
  assert.deepEqual(g[0], FOREIGN.hooks.PreToolUse[0]);
  assert.deepEqual(g[1], FOREIGN.hooks.PreToolUse[1]);
  assert.ok(ours(g[2].hooks[0]));
  assert.equal(countOurs(s), 1);
});
test('claude: a second merge changes nothing and returns the same bytes', () => {
  const first = guard.mergeClaudeSettings(JSON.stringify(FOREIGN, null, 2) + '\n', ON);
  const second = guard.mergeClaudeSettings(first.text, ON);
  assert.equal(second.changed, false);
  assert.equal(second.text, first.text);
});
test('claude: duplicates of ours collapse to one', () => {
  const dup = {
    hooks: { PreToolUse: [
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'node x/' + MARK + ' --old' }] },
      { matcher: 'Read', hooks: [{ type: 'command', command: 'echo keep' }, { type: 'command', command: 'node y/' + MARK }] },
    ] },
  };
  const r = guard.mergeClaudeSettings(JSON.stringify(dup, null, 2), ON);
  const s = JSON.parse(r.text);
  assert.equal(countOurs(s), 1);
  const flat = [].concat(...groups(s, 'PreToolUse').map((g) => g.hooks.map((h) => h.command)));
  assert.ok(flat.includes('echo keep'));
});
test('claude: our handler is updated in place; the matcher follows only when it is alone in its group', () => {
  const alone = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node a/' + MARK + ' --in-place-edits=allow', timeout: 3 }] }] } };
  const a = JSON.parse(guard.mergeClaudeSettings(JSON.stringify(alone), ON).text);
  assert.equal(groups(a, 'PreToolUse').length, 1);
  assert.equal(groups(a, 'PreToolUse')[0].matcher, 'Bash|Monitor|Read|Grep');
  assert.equal(groups(a, 'PreToolUse')[0].hooks[0].timeout, 10);
  assert.match(groups(a, 'PreToolUse')[0].hooks[0].command, /--in-place-edits=refuse$/);

  const shared = { hooks: { PreToolUse: [{ matcher: 'Bash|Edit', hooks: [{ type: 'command', command: 'echo mine' }, { type: 'command', command: 'node a/' + MARK + ' --in-place-edits=allow' }] }] } };
  const b = JSON.parse(guard.mergeClaudeSettings(JSON.stringify(shared), ON).text);
  assert.equal(groups(b, 'PreToolUse').length, 1);
  assert.equal(groups(b, 'PreToolUse')[0].matcher, 'Bash|Edit');
  assert.equal(groups(b, 'PreToolUse')[0].hooks[0].command, 'echo mine');
  assert.match(groups(b, 'PreToolUse')[0].hooks[1].command, /--in-place-edits=refuse$/);
});
test('claude: the file indent is kept when it writes, and bytes are untouched when nothing changed', () => {
  const four = JSON.stringify({ permissions: { allow: [] } }, null, 4) + '\n';
  const r = guard.mergeClaudeSettings(four, ON);
  assert.match(r.text, /\n {4}"permissions"/);
  assert.match(r.text, /\n {8}"PreToolUse"/);
  const again = guard.mergeClaudeSettings(r.text, ON);
  assert.equal(again.changed, false);
  assert.equal(again.text, r.text);
});
test('claude: disabled removes only ours and what its removal emptied', () => {
  const merged = guard.mergeClaudeSettings(JSON.stringify(FOREIGN, null, 2) + '\n', ON).text;
  const r = guard.mergeClaudeSettings(merged, OFF);
  assert.equal(r.changed, true);
  assert.deepEqual(JSON.parse(r.text), FOREIGN);

  const onlyOurs = guard.mergeClaudeSettings(JSON.stringify({ permissions: { allow: ['x'] } }), ON).text;
  const back = guard.mergeClaudeSettings(onlyOurs, OFF);
  assert.deepEqual(JSON.parse(back.text), { permissions: { allow: ['x'] } });

  const shared = { hooks: { PreToolUse: [{ matcher: 'Bash|Edit', hooks: [{ type: 'command', command: 'echo mine' }, { type: 'command', command: 'node a/' + MARK }] }] } };
  const kept = JSON.parse(guard.mergeClaudeSettings(JSON.stringify(shared), OFF).text);
  assert.deepEqual(kept.hooks.PreToolUse, [{ matcher: 'Bash|Edit', hooks: [{ type: 'command', command: 'echo mine' }] }]);
});
test('claude: disabled with nothing of ours present writes nothing', () => {
  const text = JSON.stringify(FOREIGN, null, 2) + '\n';
  const r = guard.mergeClaudeSettings(text, OFF);
  assert.equal(r.changed, false);
  assert.equal(r.text, text);
  const none = guard.mergeClaudeSettings(null, OFF);
  assert.equal(none.changed, false);
  assert.ok(none.text == null || none.text === '');
});
test('claude: a file that is not a JSON object, or has hooks of an unexpected type, is an error and no text', () => {
  for (const bad of ['{not json', '[]', '"x"', '5', 'null', JSON.stringify({ hooks: [] }), JSON.stringify({ hooks: { PreToolUse: {} } }), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'x', hooks: 'no' }] } })]) {
    const r = guard.mergeClaudeSettings(bad, ON);
    assert.ok(r.error, 'expected an error for ' + bad);
    assert.equal(r.text, undefined);
    const off = guard.mergeClaudeSettings(bad, OFF);
    assert.ok(off.error || off.changed === false, 'disable must not rewrite ' + bad);
  }
});

// ---------- Codex hooks file ---------------------------------------------------
test('codex: a fresh hooks file has our Bash handler with the git-root command', () => {
  const r = guard.mergeCodexHooks(null, ON);
  const s = JSON.parse(r.text);
  const g = groups(s, 'PreToolUse');
  assert.equal(g.length, 1);
  assert.equal(g[0].matcher, 'Bash');
  assert.equal(g[0].hooks[0].command, 'node "$(git rev-parse --show-toplevel)/scripts/concertino/agent-guard.cjs" --in-place-edits=allow');
});
test('codex: merge keeps foreign hooks, is idempotent, and removal deletes an emptied file', () => {
  const foreign = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo x' }] }], Stop: [{ hooks: [{ type: 'command', command: 'echo s' }] }] } };
  const a = guard.mergeCodexHooks(JSON.stringify(foreign, null, 2) + '\n', ON);
  assert.equal(countOurs(JSON.parse(a.text)), 1);
  assert.equal(guard.mergeCodexHooks(a.text, ON).changed, false);
  assert.deepEqual(JSON.parse(guard.mergeCodexHooks(a.text, OFF).text), foreign);

  const fresh = guard.mergeCodexHooks(null, ON).text;
  const gone = guard.mergeCodexHooks(fresh, OFF);
  assert.equal(gone.delete, true);
  assert.equal(guard.mergeCodexHooks(null, OFF).delete, undefined);
});
test('codex: a malformed hooks file is an error', () => {
  assert.ok(guard.mergeCodexHooks('{oops', ON).error);
  assert.ok(guard.mergeCodexHooks('[]', ON).error);
});

// ---------- OpenCode plugin ----------------------------------------------------
function pluginProject() {
  const dir = mkTmpDir('con261-oc-');
  fs.mkdirSync(path.join(dir, 'scripts', 'concertino', 'lib'), { recursive: true });
  const src = path.join(REPO, 'core', 'scripts');
  fs.copyFileSync(path.join(src, 'agent-guard.cjs'), path.join(dir, 'scripts', 'concertino', 'agent-guard.cjs'));
  for (const f of fs.readdirSync(path.join(src, 'lib')).filter((n) => n.endsWith('.cjs'))) {
    fs.copyFileSync(path.join(src, 'lib', f), path.join(dir, 'scripts', 'concertino', 'lib', f));
  }
  fs.mkdirSync(path.join(dir, 'backend'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'backend', '.env'), 'DATABASE_URL=invented\n');
  return dir;
}
async function loadPlugin(dir) {
  const text = guard.renderOpencodePlugin(ON);
  assert.ok(guard.isOwnedPlugin(text));
  const file = path.join(dir, 'plugin-under-test.mjs');
  fs.writeFileSync(file, text);
  return (await import(pathToFileURL(file).href)).default;
}
test('opencode: the plugin carries a generated-by header and one default export with both entry points', async () => {
  const dir = pluginProject();
  const mod = await loadPlugin(dir);
  assert.equal(typeof mod.id, 'string');
  assert.equal(typeof mod.server, 'function');
  assert.equal(typeof mod.setup, 'function');
  assert.equal(guard.isOwnedPlugin('// hand written'), false);
});
test('opencode V1: tool.execute.before throws the refusal for an env read and passes an ordinary call', async () => {
  const dir = pluginProject();
  const mod = await loadPlugin(dir);
  const hooks = await mod.server({ directory: dir, worktree: dir });
  const before = hooks['tool.execute.before'];
  await assert.rejects(() => before({ tool: 'bash' }, { args: { command: 'cat backend/.env' } }), /env-file-read/);
  await assert.rejects(() => before({ tool: 'read' }, { args: { filePath: path.join(dir, 'backend', '.env') } }), /env-file-read/);
  await assert.rejects(() => before({ tool: 'grep' }, { args: { pattern: 'X', path: path.join(dir, 'backend', '.env') } }), /env-file-read/);
  await assert.rejects(() => before({ tool: 'bash' }, { args: { command: 'printenv' } }), /env-dump/);
  await before({ tool: 'bash' }, { args: { command: 'ls backend' } });
  await before({ tool: 'read' }, { args: { filePath: path.join(dir, 'backend', '.env.example') } });
  await before({ tool: 'edit' }, { args: { filePath: path.join(dir, 'backend', '.env') } });
});
test('opencode V1: the in-place rule is off, because OpenCode gives the hook no role', async () => {
  const dir = pluginProject();
  const hooks = await (await loadPlugin(dir)).server({ directory: dir });
  await hooks['tool.execute.before']({ tool: 'bash' }, { args: { command: 'sed -i s/a/b/ f' } });
});
test('opencode V2: setup registers execute.before with the documented event shape (event.tool, event.input)', async () => {
  const dir = pluginProject();
  const mod = await loadPlugin(dir);
  const seen = {};
  // The documented V2 context: ctx.location.directory (not ctx.directory), and
  // ctx.tool.hook returns a promise that setup awaits.
  const ctx = { location: { directory: dir }, tool: { hook: async (name, fn) => { seen[name] = fn; } } };
  await mod.setup(ctx);
  assert.equal(typeof seen['execute.before'], 'function');
  await assert.rejects(() => seen['execute.before']({ tool: 'bash', input: { command: 'cat backend/.env' } }), /env-file-read/);
  await assert.rejects(() => seen['execute.before']({ tool: 'read', input: { filePath: path.join(dir, 'backend', '.env') } }), /env-file-read/);
  await assert.rejects(() => seen['execute.before']({ tool: 'grep', input: { pattern: 'X', path: path.join(dir, 'backend', '.env') } }), /env-file-read/);
  await seen['execute.before']({ tool: 'bash', input: { command: 'ls' } });
  await seen['execute.before']({ tool: 'read', input: { filePath: path.join(dir, 'backend', '.env.example') } });
});
test('opencode V2: setup awaits ctx.tool.hook', async () => {
  const dir = pluginProject();
  const mod = await loadPlugin(dir);
  let finished = false;
  await mod.setup({ location: { directory: dir }, tool: { hook: () => new Promise((res) => setTimeout(() => { finished = true; res(); }, 30)) } });
  assert.equal(finished, true);
});
test('opencode: a call whose arguments are not the documented shape is logged and goes ahead', async () => {
  // The vendor docs do not promise that a bash call always carries a string command, so the plugin does not invent a refusal.
  const dir = pluginProject();
  const mod = await loadPlugin(dir);
  const hooks = await mod.server({ directory: dir });
  await hooks['tool.execute.before']({ tool: 'bash' }, { args: {} });
  await hooks['tool.execute.before']({ tool: 'read' }, { args: { filePath: 42 } });
});
// The plugin runs inside OpenCode, where process.execPath is the compiled opencode
// binary and not node. Each case runs in a child process so the override is real.
function runPluginChild(dir, body, env) {
  const file = path.join(dir, 'plugin-under-test.mjs');
  fs.writeFileSync(file, guard.renderOpencodePlugin(ON));
  const script = path.join(dir, 'child.mjs');
  fs.writeFileSync(script, body.split('PLUGIN').join(JSON.stringify(pathToFileURL(file).href)));
  return spawnSync(process.execPath, [script], { encoding: 'utf8', env });
}
test('opencode: the plugin spawns node, not process.execPath', () => {
  const dir = pluginProject();
  const r = runPluginChild(dir, [
    'Object.defineProperty(process, "execPath", { value: "/nonexistent/opencode" });',
    'const mod = (await import(PLUGIN)).default;',
    `const hooks = await mod.server({ directory: ${JSON.stringify(dir)} });`,
    'try { await hooks["tool.execute.before"]({ tool: "bash" }, { args: { command: "cat backend/.env" } }); console.log("ALLOWED"); }',
    'catch (e) { console.log("REFUSED " + e.message.split("\\n")[1]); }',
  ].join('\n'), process.env);
  assert.match(r.stdout, /REFUSED Rule: env-file-read/, r.stderr);
});
test('opencode: node absent from PATH is logged and the call goes ahead', () => {
  const dir = pluginProject();
  const empty = path.join(dir, 'emptybin');
  fs.mkdirSync(empty);
  const r = runPluginChild(dir, [
    'const mod = (await import(PLUGIN)).default;',
    `const hooks = await mod.server({ directory: ${JSON.stringify(dir)} });`,
    'try { await hooks["tool.execute.before"]({ tool: "bash" }, { args: { command: "cat backend/.env" } }); console.log("ALLOWED"); }',
    'catch (e) { console.log("REFUSED"); }',
  ].join('\n'), Object.assign({}, process.env, { PATH: empty }));
  assert.match(r.stdout, /ALLOWED/);
  assert.match(r.stderr, /did not run/);
});
test('opencode: a missing guard script is logged and the call goes ahead', async () => {
  const dir = pluginProject();
  fs.rmSync(path.join(dir, 'scripts', 'concertino', 'agent-guard.cjs'));
  const hooks = await (await loadPlugin(dir)).server({ directory: dir });
  await hooks['tool.execute.before']({ tool: 'bash' }, { args: { command: 'cat backend/.env' } });
});

// ---------- a real sync, diff and doctor --------------------------------------
function run(args) {
  const r = spawnSync(process.execPath, [BIN].concat(args), { encoding: 'utf8' });
  return { out: r.stdout || '', err: r.stderr || '', status: r.status };
}
function project(mutate) {
  const dir = mkTmpDir('con261-sync-');
  const cfg = JSON.parse(fs.readFileSync(EXAMPLE, 'utf8'));
  cfg.harnesses = ['claude-code', 'codex', 'opencode'];
  if (mutate) mutate(cfg);
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg, null, 2));
  return dir;
}
function sync(dir, extra) { return run(['sync', '--out=' + dir].concat(extra || [])); }
const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));

test('sync wires all three harnesses by default, and a second sync changes no bytes', () => {
  const dir = project();
  const first = sync(dir);
  assert.equal(first.status, 0, first.err + first.out);
  assert.equal(countOurs(JSON.parse(rd(dir, '.claude/settings.json'))), 1);
  assert.equal(countOurs(JSON.parse(rd(dir, '.codex/hooks.json'))), 1);
  assert.ok(guard.isOwnedPlugin(rd(dir, '.opencode/plugins/concertino-agent-guard.js')));
  assert.ok(has(dir, 'scripts/concertino/agent-guard.cjs'));
  assert.ok(has(dir, 'scripts/concertino/lib/shell-words.cjs'));
  assert.ok(has(dir, 'scripts/concertino/env-keys.cjs'));
  assert.ok(has(dir, 'scripts/concertino/redact-secrets.cjs'));
  const files = ['.claude/settings.json', '.codex/hooks.json', '.opencode/plugins/concertino-agent-guard.js'];
  const before = files.map((f) => rd(dir, f));
  const second = sync(dir);
  assert.equal(second.status, 0, second.err);
  assert.deepEqual(files.map((f) => rd(dir, f)), before);
});
test('sync lists the guard files in the render manifest so worktrees receive them', () => {
  const dir = project();
  sync(dir);
  const m = JSON.parse(rd(dir, 'scripts/concertino/.instrumentation-manifest.json'));
  for (const f of ['.claude/settings.json', '.codex/hooks.json', '.opencode/plugins/concertino-agent-guard.js']) {
    assert.ok(m.rendered.includes(f), f);
  }
  // An unchanged settings file is still listed on the second run.
  sync(dir);
  const m2 = JSON.parse(rd(dir, 'scripts/concertino/.instrumentation-manifest.json'));
  assert.ok(m2.rendered.includes('.claude/settings.json'));
});
test('sync merges into a project that already has hooks and keeps them', () => {
  const dir = project((c) => { c.costTracking = { tokens: false }; });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  const foreign = JSON.stringify(FOREIGN, null, 2) + '\n';
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), foreign);
  assert.equal(sync(dir).status, 0);
  const s = JSON.parse(rd(dir, '.claude/settings.json'));
  assert.deepEqual(groups(s, 'PreToolUse').slice(0, 2), FOREIGN.hooks.PreToolUse);
  assert.deepEqual(s.hooks.SessionEnd, FOREIGN.hooks.SessionEnd);
  assert.equal(countOurs(s), 1);
});
test('diff reports the same result as sync: unchanged after a sync, changed when the entry is gone', () => {
  const dir = project();
  sync(dir);
  const clean = run(['diff', '--out=' + dir]);
  assert.equal(clean.status, 0, clean.err);
  assert.match(clean.out, /0 changed/);
  assert.match(clean.out, /0 new/);
  const p = path.join(dir, '.claude/settings.json');
  const s = JSON.parse(fs.readFileSync(p, 'utf8'));
  s.hooks.PreToolUse = [];
  fs.writeFileSync(p, JSON.stringify(s, null, 2) + '\n');
  fs.rmSync(path.join(dir, '.codex/hooks.json'));
  const dirty = run(['diff', '--out=' + dir]);
  assert.doesNotMatch(dirty.out, /0 changed/);
  assert.match(dirty.out, /settings\.json/);
  assert.match(dirty.out, /hooks\.json/);
});
test('turning the guard off removes only what sync added', () => {
  const dir = project((c) => { c.costTracking = { tokens: false }; });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), JSON.stringify(FOREIGN, null, 2) + '\n');
  sync(dir);
  const cfgPath = path.join(dir, 'concertino.config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.agentGuard = { enabled: false };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  const r = sync(dir);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(JSON.parse(rd(dir, '.claude/settings.json')), FOREIGN);
  assert.equal(has(dir, '.codex/hooks.json'), false);
  assert.equal(has(dir, '.opencode/plugins/concertino-agent-guard.js'), false);
});
test('a plugin file that is not ours is never deleted on disable', () => {
  const dir = project((c) => { c.agentGuard = { enabled: false }; });
  fs.mkdirSync(path.join(dir, '.opencode/plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.opencode/plugins/concertino-agent-guard.js'), '// written by hand\n');
  sync(dir);
  assert.equal(rd(dir, '.opencode/plugins/concertino-agent-guard.js'), '// written by hand\n');
});
test('a settings file that is not valid JSON is left untouched, with a warning and a non-zero exit', () => {
  const dir = project();
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  const bad = '{ "permissions": { "allow": [ ';
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), bad);
  const r = sync(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.out + r.err, /settings\.json/);
  assert.match(r.out + r.err, /not valid JSON|malformed|unexpected/i);
  assert.equal(rd(dir, '.claude/settings.json'), bad);
  // The rest of the render is complete.
  assert.ok(has(dir, '.claude/agents/concertino-executor.md'));
  assert.ok(has(dir, '.codex/hooks.json'));
  assert.ok(has(dir, 'scripts/concertino/agent-guard.cjs'));
});
test('a malformed settings file is also left alone by the agentMerge and costTracking mergers', () => {
  const dir = project((c) => { c.agentGuard = { enabled: false }; c.agentMerge = { enabled: true, mergeMethod: 'squash' }; c.costTracking = { enabled: true }; });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), '[1, 2');
  const r = sync(dir);
  assert.notEqual(r.status, 0);
  assert.equal(rd(dir, '.claude/settings.json'), '[1, 2');
});
test('diff on a malformed settings file reports it and prints no replacement', () => {
  const dir = project();
  sync(dir);
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), '{ nope');
  const r = run(['diff', '--out=' + dir]);
  assert.match(r.out + r.err, /settings\.json/);
  assert.match(r.out + r.err, /not valid JSON|malformed|unexpected/i);
  assert.doesNotMatch(r.out, /PreToolUse/);
});
test('doctor warns when the hook is wired and the script is missing, and says Codex needs trust', () => {
  const dir = project();
  sync(dir);
  const ok = run(['doctor', '--out=' + dir]);
  assert.match(ok.out, /Agent guard/);
  assert.match(ok.out, /\/hooks/);
  fs.rmSync(path.join(dir, 'scripts/concertino/agent-guard.cjs'));
  const bad = run(['doctor', '--out=' + dir]);
  assert.match(bad.out, /Agent guard/);
  assert.match(bad.out, /agent-guard\.cjs.*(missing|not found)|(missing|not found).*agent-guard\.cjs/i);
});
test('the secrets rule is in every rendered role of every harness, and in the fleet-driver skill', () => {
  const dir = project();
  sync(dir);
  const roles = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
  const files = [];
  for (const r of roles) {
    files.push('.claude/agents/concertino-' + r + '.md', '.codex/roles/concertino-' + r + '.md', '.opencode/agents/concertino-' + r + '.md');
  }
  for (const r of ['executor', 'evaluator', 'auditor']) files.push('.codex/agents/concertino-' + r + '.toml');
  for (const f of files) {
    const t = rd(dir, f);
    assert.match(t, /Never read, search or print a secrets file/, f);
    assert.match(t, /env-keys\.cjs/, f);
    assert.doesNotMatch(t, /\{\{block:/, f);
  }
  const skill = fs.readFileSync(path.join(REPO, 'skills/concertino-fleet-driver/SKILL.md'), 'utf8');
  assert.match(skill, /Never read, search or print a secrets file/);
});

// ---------- review round 2 (evaluation-1) ----------------------------------------
test('agentMerge on: a wrongly typed permissions value is left untouched, with a warning and a non-zero exit', () => {
  for (const bad of ['{"permissions":{"allow":"Bash(x)"}}', '{"permissions":["Bash(x)"]}', '{"permissions":null}']) {
    const dir = project((c) => { c.agentGuard = { enabled: false }; c.agentMerge = { enabled: true, mergeMethod: 'squash' }; });
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude/settings.json'), bad);
    const r = sync(dir);
    assert.notEqual(r.status, 0, bad);
    assert.match(r.out + r.err, /permissions/, bad);
    assert.equal(rd(dir, '.claude/settings.json'), bad);
  }
});
test('agentMerge off: a wrongly typed permissions value is not our business', () => {
  const dir = project((c) => { c.agentGuard = { enabled: true }; });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), '{"permissions":["Bash(x)"]}');
  const r = sync(dir);
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual(JSON.parse(rd(dir, '.claude/settings.json')).permissions, ['Bash(x)']);
});
test('a hand-written plugin file with no header of ours is not overwritten on enable: left, warned, non-zero exit', () => {
  const dir = project();
  fs.mkdirSync(path.join(dir, '.opencode/plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.opencode/plugins/concertino-agent-guard.js'), '// written by hand\n');
  const r = sync(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.out + r.err, /concertino-agent-guard\.js/);
  assert.equal(rd(dir, '.opencode/plugins/concertino-agent-guard.js'), '// written by hand\n');
  const d = run(['diff', '--out=' + dir]);
  assert.match(d.out + d.err, /concertino-agent-guard\.js/);
});

// ---- final gate round 1, note 1: a disabled guard writes nothing it did not write ----
test('final gate: disabling the guard leaves an empty hooks object alone, in both formats', () => {
  const claude = JSON.stringify({ hooks: {} }, null, 2) + '\n';
  const r = guard.mergeClaudeSettings(claude, OFF);
  assert.equal(r.changed, false);
  assert.equal(r.text, claude);
  const codex = guard.mergeCodexHooks(claude, OFF);
  assert.equal(codex.changed, false);
  assert.notEqual(codex.delete, true);
});
test('final gate: disabling the guard still removes an empty hooks object after removing a handler of ours', () => {
  const on = guard.mergeCodexHooks(null, ON);
  const off = guard.mergeCodexHooks(on.text, OFF);
  assert.equal(off.delete, true);
  const c = guard.mergeClaudeSettings(guard.mergeClaudeSettings(null, ON).text, OFF);
  assert.deepEqual(JSON.parse(c.text), {});
});

// ---------- CON-295: the follow-up filing rules widen the Claude Code matcher -------------
const L = require('../core/scripts/lib/linear-tools.cjs');
const FILING_MATCHER = '^(Bash|Monitor|Read|Grep)$|^' + L.FILING_MATCHER_SOURCE + '$';
const withPolicy = (kind) => (cfg) => {
  cfg.ticketProvider = { kind: kind || 'linear', idExample: 'CON-1', followUpLabel: 'Follow-up', followUpPolicy: { parkedLabel: 'parked', neverParkLabels: ['Bug'] } };
};
const matcherOf = (dir) => groups(JSON.parse(rd(dir, '.claude/settings.json')), 'PreToolUse').find((g) => g.hooks.some(ours)).matcher;

test('policy off: the matcher is Bash|Monitor|Read|Grep', () => {
  const dir = project();
  assert.equal(sync(dir).status, 0);
  assert.equal(matcherOf(dir), 'Bash|Monitor|Read|Grep');
});
test('policy on with Linear: the matcher also matches the filing calls, the guard appears once, a second sync changes nothing', () => {
  const dir = project(withPolicy('linear'));
  assert.equal(sync(dir).status, 0);
  assert.equal(matcherOf(dir), FILING_MATCHER);
  const re = new RegExp(matcherOf(dir)); // unanchored search, as Claude Code does it
  for (const name of ['Bash', 'Monitor', 'Read', 'Grep'].concat(L.SAMPLE_FILING_NAMES)) assert.ok(re.test(name), name);
  for (const name of ['BashOutput', 'ReadFile', 'mcp__github__CreateIssue', 'mcp__linear__RetrieveEntities', 'mcp__linear__CreateIssueLabel', 'xmcp__linear__CreateIssue']) assert.ok(!re.test(name), name);
  assert.equal(countOurs(JSON.parse(rd(dir, '.claude/settings.json'))), 1);
  const before = rd(dir, '.claude/settings.json');
  assert.equal(sync(dir).status, 0);
  assert.equal(rd(dir, '.claude/settings.json'), before);
});
test('policy on with GitHub: the matcher is unchanged, and Codex and OpenCode are unchanged', () => {
  for (const kind of ['github']) {
    const off = project((c) => { c.ticketProvider = { kind, idExample: 'CON-1' }; });
    const on = project(withPolicy(kind));
    sync(off); sync(on);
    assert.equal(matcherOf(on), 'Bash|Monitor|Read|Grep', kind);
  }
  const off = project(); const on = project(withPolicy('linear'));
  sync(off); sync(on);
  assert.equal(rd(on, '.codex/hooks.json'), rd(off, '.codex/hooks.json'));
  assert.equal(rd(on, '.opencode/plugins/concertino-agent-guard.js'), rd(off, '.opencode/plugins/concertino-agent-guard.js'));
});
test('the policy removed from the config: the next sync puts the matcher back', () => {
  const dir = project(withPolicy('linear'));
  sync(dir);
  const cfgPath = path.join(dir, 'concertino.config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  delete cfg.ticketProvider.followUpPolicy;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));
  assert.equal(sync(dir).status, 0);
  assert.equal(matcherOf(dir), 'Bash|Monitor|Read|Grep');
});
test('the guard agrees with the config: with the policy on, the rendered guard refuses a mislabelled filing call', () => {
  const dir = project(withPolicy('linear'));
  sync(dir);
  const call = (labels) => spawnSync(process.execPath, [path.join(dir, 'scripts/concertino/agent-guard.cjs'), '--in-place-edits=refuse'], {
    input: JSON.stringify({ tool_name: 'mcp__linear__save_issue', tool_input: { title: 't', priority: 4, labels }, cwd: dir }), encoding: 'utf8',
  });
  assert.equal(call(['Follow-up']).status, 2);
  assert.equal(call(['Follow-up', 'parked']).status, 0);
});
test('a handler in a group the project owns keeps that group\'s matcher, and doctor warns that filing calls are not checked', () => {
  const dir = project(withPolicy('linear'));
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  const shared = { hooks: { PreToolUse: [{ matcher: 'Bash|Edit', hooks: [{ type: 'command', command: 'echo mine' }, { type: 'command', timeout: 10, command: 'node "$CLAUDE_PROJECT_DIR"/scripts/concertino/agent-guard.cjs --in-place-edits=refuse' }] }] } };
  fs.writeFileSync(path.join(dir, '.claude/settings.json'), JSON.stringify(shared, null, 2) + '\n');
  assert.equal(sync(dir).status, 0);
  assert.equal(groups(JSON.parse(rd(dir, '.claude/settings.json')), 'PreToolUse')[0].matcher, 'Bash|Edit');
  const d = run(['doctor', '--out=' + dir]);
  assert.match(d.out, /lacks mcp__linear__CreateIssue, mcp__linear__UpdateIssue, /);
  assert.match(d.out, /mcp__claude_ai_Linear__CreateIssue/);
  assert.match(d.out, /ticket-filing calls are not checked/);
});
test('doctor does not warn when the matcher covers the names, or when the policy is off', () => {
  const on = project(withPolicy('linear'));
  sync(on);
  assert.doesNotMatch(run(['doctor', '--out=' + on]).out, /ticket-filing calls are not checked/);
  const off = project();
  sync(off);
  assert.doesNotMatch(run(['doctor', '--out=' + off]).out, /ticket-filing calls are not checked/);
});
test('doctor warns when the guard\'s follow-up-rules module is missing from scripts/concertino/lib', () => {
  const dir = project();
  sync(dir);
  fs.rmSync(path.join(dir, 'scripts/concertino/lib/follow-up-rules.cjs'));
  assert.match(run(['doctor', '--out=' + dir]).out, /agent-guard\.cjs is missing its lib\/ files/);
});
