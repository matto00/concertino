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

function doctor(configDir, project, searchPath) {
  const out = project || mkTmpDir('con335-doc-');
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
  cfg.harnesses = ['claude-code'];
  cfg.ui = { enabled: false }; // no `npx playwright` lookup from a temp HOME
  write(path.join(out, 'concertino.config.json'), cfg);
  const env = { PATH: searchPath || STUBS + path.delimiter + process.env.PATH, HOME: mkTmpDir('con335-home-'), CLAUDE_CONFIG_DIR: configDir, NO_COLOR: '1' };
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

test('doctor verifies a sample answer, and warns on an unchecked Claude Code version (CON-339)', () => {
  const { sampleStatus, versionWarning } = require('../lib/cli/ask-doctor');
  assert.strictEqual(sampleStatus({}), 'owner');
  assert.strictEqual(sampleStatus({ afkTimeoutMs: 1 }), 'mismatch');
  for (const version of ['2.1.355 (Claude Code)', '2.1.358']) assert.strictEqual(versionWarning(version), null, version);
  for (const version of ['2.1.354', '2.1.359', '2.2.356', '3.0.0', '', 'nonsense']) {
    assert.match(versionWarning(version), /not checked with this version .*concertino verify/, version);
  }
  // The stub is 0.0.0: a warning, never a failure.
  const r = doctor(config());
  assert.strictEqual(r.status, 0, r.out);
  assert.match(r.section, /the sample record verifies/);
  assert.match(r.section, /not checked with this version of Claude Code \(0\.0\.0\)/);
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

// CON-354: which copy of the plugin is checked.
const KEY = 'concertino@concertino';
const FULL = fs.readFileSync(path.join(REPO, 'hooks', 'hooks.json'), 'utf8');

// A copy of the plugin in `dir`, with or without the form hook.
function copy(dir, has, extra) {
  const hooks = has ? JSON.parse(FULL) : { hooks: {} };
  if (extra) hooks.hooks.PermissionRequest = [hook];
  write(path.join(dir, 'hooks', 'hooks.json'), hooks);
  write(path.join(dir, 'hooks', 'ask-record', 'hook.cjs'), '');
  return dir;
}

const manifest = (source, more) => Object.assign({ name: 'concertino', plugins: [{ name: 'concertino', source }] }, more);

// An installed copy, a folder marketplace holding another, and the config
// directory that knows both.
function machine({ installed, folder, extra }) {
  const inst = copy(mkTmpDir('con354-installed-'), installed, extra);
  const root = copy(mkTmpDir('con354-folder-'), folder, extra);
  write(path.join(root, '.claude-plugin', 'marketplace.json'), manifest('./'));
  const dir = config({ installPath: inst });
  const known = path.join(dir, 'plugins', 'known_marketplaces.json');
  const market = (source) => write(known, { concertino: { source } });
  market({ source: 'directory', path: root });
  return { dir, inst, root, known, market };
}

const entry = (m, more) => Object.assign({ id: KEY, installPath: m.inst }, more);

// PATH with a stub `claude` in front. `calls` exists once the plugins were listed.
function claude({ list = [], version = '2.1.289 (Claude Code)', onList, onVersion } = {}) {
  const bin = mkTmpDir('con354-bin-');
  const listed = path.join(bin, 'list.json');
  const calls = path.join(bin, 'calls');
  write(listed, typeof list === 'string' ? list : JSON.stringify(list));
  fs.writeFileSync(path.join(bin, 'claude'), [
    '#!/bin/sh',
    'if [ "$1" = plugin ]; then',
    '  echo "$*" >> "' + calls + '"',
    '  ' + (onList || 'cat "' + listed + '"'),
    'else',
    '  ' + (onVersion || 'echo "' + version + '"'),
    'fi',
  ].join('\n') + '\n', { mode: 0o755 });
  return { path: bin + path.delimiter + process.env.PATH, calls };
}

const check = (m, stub) => doctor(m.dir, undefined, stub.path);
const has = (text, part) => assert.ok(text.includes(part), part + '\n' + text);

function passes(r) {
  assert.strictEqual(r.status, 0, r.out);
  assert.match(r.section, /form hook\s+registered/);
  assert.doesNotMatch(r.section, /cannot tell/);
}

function warnsUnsure(r, m, folder) {
  has(r.section, 'cannot tell whether Claude Code reads ' + KEY);
  has(r.section, m.inst);
  has(r.section, folder || m.root);
  assert.doesNotMatch(r.section, /registered|is missing/);
}

test('a plugin read from a folder is checked there', () => {
  const good = machine({ installed: false, folder: true });
  passes(check(good, claude({ list: [entry(good, { readFromFolder: good.root })] })));

  const bad = machine({ installed: true, folder: false });
  const r = check(bad, claude({ list: [entry(bad, { readFromFolder: bad.root })] }));
  failed(r);
  has(r.section, 'reads ' + KEY + ' from the folder ' + bad.root);
  has(r.section, 'start a new session');
  assert.doesNotMatch(r.section, /claude plugin|cannot tell/);
});

test('a plugin read from the installed copy is checked there, whatever a folder holds', () => {
  const bad = machine({ installed: false, folder: true });
  const r = check(bad, claude({ list: [entry(bad)] }));
  failed(r);
  has(r.section, 'the installed copy ' + bad.inst);
  assert.doesNotMatch(r.section, /cannot tell|registered/);

  const good = machine({ installed: true, folder: false });
  passes(check(good, claude({ list: [entry(good)], version: '2.2.0 (Claude Code)' })));
});

test('of several listed entries, the one with the same installPath counts', () => {
  const m = machine({ installed: false, folder: true });
  passes(check(m, claude({ list: [entry(m, { installPath: m.root }), entry(m, { readFromFolder: m.root })] })));
});

test('when claude cannot settle the copy, doctor warns and names both', () => {
  for (const [reason, stub] of [
    ['older than 2.1.289', (m) => ({ list: [entry(m)], version: '2.1.288 (Claude Code)' })],
    ['version could not be read', (m) => ({ list: [entry(m)], version: 'unknown' })],
    ['`claude --version` failed', (m) => ({ list: [entry(m)], onVersion: 'exit 1' })],
    ['list --json` failed', () => ({ onList: 'exit 1' })],
    ['did not print a plugin list', () => ({ list: 'not json' })],
    ['did not print a plugin list', () => ({ list: '{}' })],
    ['does not list the plugin', () => ({ list: [] })],
    ['entries disagree', (m) => ({ list: [entry(m, { installPath: '/a', readFromFolder: m.root }), entry(m, { installPath: '/b' })] })],
  ]) {
    for (const installed of [true, false]) {
      const m = machine({ installed, folder: !installed });
      const r = check(m, claude(stub(m)));
      warnsUnsure(r, m);
      has(r.section, reason);
      has(r.section, 'only the ' + (installed ? 'installed' : 'folder') + ' copy has the form hook');
      if (!reason.includes('--version')) assert.strictEqual(r.status, 0, r.out);
    }
  }
});

test('without a claude binary, doctor cannot tell', () => {
  const m = machine({ installed: false, folder: true });
  const r = doctor(m.dir, undefined, mkTmpDir('con354-nopath-'));
  warnsUnsure(r, m);
  has(r.section, '`claude` is not on PATH');
});

test('a claude that hangs is given up on', () => {
  const { inspect } = require('../lib/cli/ask-doctor');
  const before = { PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
  try {
    for (const [reason, opts] of [
      ['list --json` timed out', { onList: 'exec sleep 30' }],
      ['`claude --version` timed out', { onVersion: 'exec sleep 30' }],
    ]) {
      const m = machine({ installed: false, folder: true });
      if (opts.onVersion) opts.list = [entry(m)];
      Object.assign(process.env, { PATH: claude(opts).path, CLAUDE_CONFIG_DIR: m.dir });
      const started = Date.now();
      const r = inspect(mkTmpDir('con354-doc-'), { timeoutMs: 1000 });
      assert.ok(Date.now() - started < 15000);
      assert.strictEqual(r.fail, null);
      assert.strictEqual(r.registered, false);
      has(r.warnings.join('\n'), reason);
    }
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('when both copies agree, the result stands and doctor still says it cannot tell', () => {
  const both = machine({ installed: true, folder: true });
  const good = check(both, claude({ onList: 'exit 1' }));
  assert.strictEqual(good.status, 0, good.out);
  assert.match(good.section, /form hook\s+registered/);
  for (const part of ['cannot tell', both.inst, both.root]) has(good.section, part);

  const none = machine({ installed: false, folder: false });
  const bad = check(none, claude({ onList: 'exit 1' }));
  failed(bad);
  for (const part of ['cannot tell', none.inst, none.root]) has(bad.section, part);
});

test('the folder of a file marketplace, and of a bare name under pluginRoot, is found', () => {
  for (const at of [['.claude-plugin', 'marketplace.json'], ['market.json']]) {
    const m = machine({ installed: false, folder: true });
    const file = path.join(m.root, ...at);
    write(file, manifest('./'));
    m.market({ source: 'file', path: file });
    const r = check(m, claude({ onList: 'exit 1' }));
    warnsUnsure(r, m);
    has(r.section, 'only the folder copy');
  }

  const m = machine({ installed: false, folder: false });
  const nested = copy(path.join(m.root, 'plugins', 'concertino'), true);
  write(path.join(m.root, '.claude-plugin', 'marketplace.json'), manifest('concertino', { metadata: { pluginRoot: './plugins' } }));
  const r = check(m, claude({ onList: 'exit 1' }));
  warnsUnsure(r, m, nested);
  has(r.section, 'only the folder copy');
});

test('a plugin that is always copied is checked in the installed copy, without asking claude', () => {
  for (const change of [
    (m) => write(path.join(m.root, '.claude-plugin', 'marketplace.json'), manifest({ source: 'github', repo: 'a/b' })),
    (m) => m.market({ source: 'github', repo: 'a/b' }),
  ]) {
    const m = machine({ installed: false, folder: true });
    change(m);
    const stub = claude({ list: [entry(m, { readFromFolder: m.root })] });
    const r = check(m, stub);
    failed(r);
    has(r.section, 'the installed copy ' + m.inst);
    assert.ok(!fs.existsSync(stub.calls));
  }
});

test('a folder copy that cannot be located is neither present nor missing', () => {
  for (const [change, namesRoot] of [
    [(m) => fs.rmSync(path.join(m.root, '.claude-plugin', 'marketplace.json')), true],
    [(m) => write(path.join(m.root, '.claude-plugin', 'marketplace.json'), { plugins: [] }), true],
    [(m) => fs.rmSync(m.known), false],
    [(m) => write(m.known, 'not json'), false],
    [(m) => write(m.known, {}), false],
  ]) {
    for (const installed of [true, false]) {
      const m = machine({ installed, folder: true });
      change(m);
      const r = check(m, claude({ onList: 'exit 1' }));
      assert.strictEqual(r.status, 0, r.out);
      warnsUnsure(r, m, 'could not be located');
      has(r.section, 'the installed copy ' + (installed ? 'has' : 'lacks') + ' the form hook');
      assert.strictEqual(r.section.includes(m.root), namesRoot, r.section);
    }
  }
});

test('other hooks are read from the copy used, or from both when that is unknown', () => {
  const m = machine({ installed: true, folder: true, extra: true });
  const warning = (dir) => 'another PermissionRequest hook on AskUserQuestion in ' + path.join(dir, 'hooks', 'hooks.json');
  const read = check(m, claude({ list: [entry(m, { readFromFolder: m.root })] })).section;
  has(read, warning(m.root));
  assert.ok(!read.includes(warning(m.inst)), read);

  const unknown = check(m, claude({ onList: 'exit 1' })).section;
  has(unknown, warning(m.root));
  has(unknown, warning(m.inst));
});

test('what claude prints when it fails is never shown', () => {
  const m = machine({ installed: false, folder: true });
  const r = check(m, claude({ onList: 'echo do-not-print-me; echo do-not-print-me >&2; exit 1' }));
  warnsUnsure(r, m);
  assert.doesNotMatch(r.out, /do-not-print-me/);
});

test('an entry that passes does not hide another that cannot be told', () => {
  for (const [folder, result] of [[true, 'only the folder copy has the form hook'], [false, 'Neither registers it']]) {
    const m = machine({ installed: false, folder });
    const key = 'concertino@remote';
    const list = path.join(m.dir, 'plugins', 'installed_plugins.json');
    const plugins = JSON.parse(fs.readFileSync(list, 'utf8'));
    plugins.plugins[key] = [{ scope: 'user', installPath: REPO }];
    write(list, plugins);
    write(m.known, { concertino: { source: { source: 'directory', path: m.root } }, remote: { source: { source: 'github' } } });
    write(path.join(m.dir, 'settings.json'), { enabledPlugins: { [KEY]: true, [key]: true } });
    const r = check(m, claude({ onList: 'exit 1' }));
    assert.strictEqual(r.status, 0, r.out);
    assert.match(r.section, /form hook\s+registered/);
    for (const part of ['cannot tell', result, m.inst, m.root]) has(r.section, part);
  }
});
