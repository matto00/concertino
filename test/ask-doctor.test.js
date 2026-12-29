'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { writeClaudeConfig } = require('./support/claude-config');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');

function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}

// The example config declares claude-code, so doctor exits 1 without a `claude`
// on PATH. A stub, so that the exit status here depends on the hook alone.
const STUBS = mkTmpDir('con335-stubs-');
fs.writeFileSync(path.join(STUBS, 'claude'), '#!/bin/sh\necho "0.0.0 (stub)"\n', { mode: 0o755 });

function doctor(configDir, project) {
  const out = project || mkTmpDir('con335-doc-');
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  cfg.harnesses = ['claude-code'];
  cfg.ui = { enabled: false }; // no `npx playwright` lookup from a temp HOME
  write(path.join(out, 'concertino.config.json'), cfg);
  const env = { PATH: STUBS + path.delimiter + process.env.PATH, HOME: mkTmpDir('con335-home-'), CLAUDE_CONFIG_DIR: configDir, NO_COLOR: '1' };
  const r = spawnSync(process.execPath, [BIN, 'doctor', '--out=' + out], { env, encoding: 'utf8', cwd: out });
  const all = r.stdout + r.stderr;
  const section = all.slice(all.indexOf('Form answers'));
  return { status: r.status, out: all, section: section.slice(0, section.indexOf('\n\n') + 1 || undefined) };
}

const config = (opts) => writeClaudeConfig(mkTmpDir('con335-cfg-'), opts);
const failed = (r) => {
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /the form hook is missing/);
};

const hook = { matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: 'echo do-not-print-me' }] };

test('doctor passes with the plugin installed and enabled', () => {
  const r = doctor(config());
  assert.strictEqual(r.status, 0, r.out);
  assert.match(r.out, /form hook\s+registered/);
  assert.doesNotMatch(r.out, /another .* hook on AskUserQuestion/);
});

test('doctor fails when the plugin is missing or disabled', () => {
  failed(doctor(mkTmpDir('con335-empty-')));
  failed(doctor(config({ enabled: false })));
});

test('doctor fails when disableAllHooks is set, and the more specific file wins', () => {
  const project = mkTmpDir('con335-doc-');
  const on = doctor(config({ settings: { disableAllHooks: true } }), project);
  assert.strictEqual(on.status, 1, on.out);
  assert.match(on.out, /cannot run: disableAllHooks is set in .*settings\.json/);
  write(path.join(project, '.claude', 'settings.local.json'), { disableAllHooks: false });
  assert.strictEqual(doctor(config({ settings: { disableAllHooks: true } }), project).status, 0);
});

test('doctor fails on a plugin without the hook, one event, or the script', () => {
  const old = mkTmpDir('con335-old-');
  write(path.join(old, 'hooks', 'hooks.json'), { modules: [] });
  failed(doctor(config({ installPath: old })));

  const half = mkTmpDir('con335-half-');
  const full = JSON.parse(fs.readFileSync(path.join(REPO, 'hooks', 'hooks.json'), 'utf8'));
  write(path.join(half, 'hooks', 'ask-record', 'hook.cjs'), '');
  write(path.join(half, 'hooks', 'hooks.json'), { hooks: { PostToolUse: full.hooks.PostToolUse } });
  failed(doctor(config({ installPath: half })));

  const noScript = mkTmpDir('con335-noscript-');
  write(path.join(noScript, 'hooks', 'hooks.json'), full);
  failed(doctor(config({ installPath: noScript })));
});

test('doctor warns about another hook on the tool, naming only the file and event', () => {
  const project = mkTmpDir('con335-doc-');
  write(path.join(project, '.claude', 'settings.json'), { hooks: { PreToolUse: [hook] } });
  write(path.join(project, '.claude', 'settings.local.json'), { hooks: { PermissionRequest: [Object.assign({}, hook, { matcher: 'Ask.*' })] } });
  const dir = config({ settings: { hooks: { PostToolUse: [{ matcher: '', hooks: hook.hooks }] } } });
  const other = mkTmpDir('con335-other-');
  write(path.join(other, 'hooks', 'hooks.json'), { hooks: { PreToolUse: [hook] } });
  const installed = path.join(dir, 'plugins', 'installed_plugins.json');
  const list = JSON.parse(fs.readFileSync(installed, 'utf8'));
  list.plugins['other@market'] = [{ scope: 'user', installPath: other }];
  write(installed, list);
  const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  settings.enabledPlugins['other@market'] = true;
  write(path.join(dir, 'settings.json'), settings);

  const r = doctor(dir, project);
  assert.strictEqual(r.status, 0, r.out);
  for (const [event, file] of [
    ['PostToolUse', path.join(dir, 'settings.json')],
    ['PreToolUse', path.join(project, '.claude', 'settings.json')],
    ['PermissionRequest', path.join(project, '.claude', 'settings.local.json')],
    ['PreToolUse', path.join(other, 'hooks', 'hooks.json')],
  ]) assert.ok(r.out.includes('another ' + event + ' hook on AskUserQuestion in ' + file), event + ' ' + file + '\n' + r.out);
  assert.doesNotMatch(r.out, /do-not-print-me/);
});

test('a settings file that is not JSON is named, never quoted', () => {
  const project = mkTmpDir('con335-doc-');
  write(path.join(project, '.claude', 'settings.local.json'), '{ "env": do-not-print-me');
  const r = doctor(config(), project);
  assert.match(r.out, /settings\.local\.json is not valid JSON/);
  assert.doesNotMatch(r.out, /do-not-print-me/);
});

test('matchers follow Claude Code\'s rules', () => {
  const { matchesTool } = require('../lib/cli/ask-doctor');
  for (const m of [undefined, '', '*', 'AskUserQuestion', 'Bash|AskUserQuestion', 'Ask.*', '.*']) assert.ok(matchesTool(m), String(m));
  for (const m of ['Bash', 'Edit|Write', 'AskUser', 'mcp__.*', '(']) assert.ok(!matchesTool(m), m);
});
