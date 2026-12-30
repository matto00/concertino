'use strict';
// CON-146: wiring the yield guard. The merge through the planner `sync` and
// `diff` share, then a real `sync`, `diff` and `doctor` into a throwaway --out.
//
// SAFETY: nothing here touches this repo's own .claude/, .codex/ or .opencode/.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const configLib = require('../lib/config');
const { planClaudeSettings } = require('../lib/cli/claude-settings');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
// CON-335: doctor reads this fixture, never the real Claude Code config.
process.env.CLAUDE_CONFIG_DIR = require('./support/claude-config').writeClaudeConfig(mkTmpDir('con335-claude-'));
const EXAMPLE = path.join(REPO, 'config', 'examples', 'generic.json');
const MARK = 'scripts/concertino/yield-guard.cjs';
const COMMAND = 'node "$CLAUDE_PROJECT_DIR"/' + MARK + ' --max-wait-minutes=240';

function config(over) {
  return Object.assign(JSON.parse(fs.readFileSync(EXAMPLE, 'utf8')), { harnesses: ['claude-code'] }, over);
}
function cli(cmd, out, cfg) {
  const file = path.join(out, 'concertino.config.json');
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  const env = Object.assign({}, process.env, { NO_COLOR: '1' });
  delete env.FORCE_COLOR;
  return spawnSync(process.execPath, [BIN, cmd, '--out=' + out, '--config=' + file], { encoding: 'utf8', env });
}
function sync(out, cfg) {
  const r = cli('sync', out, cfg);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return r;
}
const settingsPath = (out) => path.join(out, '.claude', 'settings.json');
const settingsText = (out) => fs.readFileSync(settingsPath(out), 'utf8');
const settings = (out) => JSON.parse(settingsText(out));
const oursIn = (s, event) => ((s.hooks && s.hooks[event]) || [])
  .flatMap((g) => (g.hooks || []).filter((h) => h.command.includes(MARK)).map((h) => ({ matcher: g.matcher, handler: h })));

test('default config wires no hook; the script file still ships', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  sync(out, config());
  assert.ok(!settingsText(out).includes('yield-guard'));
  assert.equal(settings(out).hooks.PostToolUse, undefined);
  assert.ok(fs.existsSync(path.join(out, MARK)));
});

test('enabled: both entries are added, and a re-sync changes nothing', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  const cfg = config({ yieldGuard: { enabled: true } });
  sync(out, cfg);
  const s = settings(out);
  const post = oursIn(s, 'PostToolUse');
  const stop = oursIn(s, 'SubagentStop');
  assert.equal(post.length, 1);
  assert.equal(stop.length, 1);
  assert.equal(post[0].matcher, 'Agent|SendMessage');
  assert.equal(stop[0].matcher, undefined);
  for (const e of [post[0], stop[0]]) assert.deepEqual(e.handler, { type: 'command', timeout: 10, command: COMMAND });
  const before = settingsText(out);
  sync(out, cfg);
  assert.equal(settingsText(out), before);
});

test('a new maxWaitMinutes updates our handlers in place', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  sync(out, config({ yieldGuard: { enabled: true } }));
  sync(out, config({ yieldGuard: { enabled: true, maxWaitMinutes: 30 } }));
  for (const event of ['PostToolUse', 'SubagentStop']) {
    const mine = oursIn(settings(out), event);
    assert.equal(mine.length, 1, event);
    assert.match(mine[0].handler.command, /--max-wait-minutes=30$/);
  }
});

test('disable removes only ours and coexists with the agent guard, cost hooks and the project\'s own', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  fs.mkdirSync(path.join(out, '.claude'), { recursive: true });
  fs.writeFileSync(settingsPath(out), JSON.stringify({
    someKey: 'kept',
    hooks: {
      PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'echo mine' }] }],
      SubagentStop: [{ hooks: [{ type: 'command', command: 'echo stop' }] }],
    },
  }, null, 2) + '\n');
  const others = { costTracking: { enabled: true } };
  sync(out, config(others));
  const without = settingsText(out);
  sync(out, config(Object.assign({ yieldGuard: { enabled: true } }, others)));
  const on = settings(out);
  assert.equal(oursIn(on, 'PostToolUse').length, 1);
  assert.equal(oursIn(on, 'SubagentStop').length, 1);
  const commands = JSON.stringify(on.hooks);
  for (const c of ['agent-guard.cjs', 'report-cost.sh', 'echo mine', 'echo stop']) assert.ok(commands.includes(c), c);
  sync(out, config(others));
  assert.equal(settingsText(out), without, 'byte for byte what it was without the guard');
});

test('never enabled: an existing settings file with nothing of ours is left byte for byte', () => {
  const out = mkTmpDir('concertino-yield-plan-');
  fs.mkdirSync(path.join(out, '.claude'), { recursive: true });
  const text = '{"hooks":{"SubagentStop":[]},   "a":1}';
  fs.writeFileSync(settingsPath(out), text);
  const c = configLib.withDefaults(config({ agentGuard: { enabled: false }, costTracking: { tokens: false } }));
  assert.equal(planClaudeSettings(c, out).kind, 'skip');
});

test('Codex and OpenCode get nothing', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  sync(out, config({ harnesses: ['codex', 'opencode'], yieldGuard: { enabled: true } }));
  assert.equal(fs.existsSync(settingsPath(out)), false);
  for (const f of ['.codex/hooks.json', '.opencode/plugins/concertino-agent-guard.js']) {
    assert.ok(!fs.readFileSync(path.join(out, f), 'utf8').includes('yield-guard'), f);
  }
});

test('diff agrees with sync before and after', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  sync(out, config());
  const cfg = config({ yieldGuard: { enabled: true } });
  const before = cli('diff', out, cfg);
  assert.ok((before.stdout + before.stderr).includes('yield-guard.cjs --max-wait-minutes=240'), before.stdout);
  sync(out, cfg);
  const c = configLib.withDefaults(config({ yieldGuard: { enabled: true } }));
  assert.equal(planClaudeSettings(c, out).kind, 'same');
  const after = cli('diff', out, cfg);
  assert.ok(!(after.stdout + after.stderr).includes('yield-guard.cjs --max-wait-minutes'), after.stdout);
});

test('doctor: silent when off, ok when wired, warns when unwired or the script is missing', () => {
  const out = mkTmpDir('concertino-yield-sync-');
  sync(out, config());
  const doctor = (cfg) => cli('doctor', out, cfg).stdout;
  assert.ok(!doctor(config()).includes('Yield guard'));
  const on = config({ yieldGuard: { enabled: true } });
  assert.match(doctor(on), /yieldGuard is enabled but its PostToolUse and SubagentStop hook is missing/);
  sync(out, on);
  const wired = doctor(on);
  assert.match(wired, /PostToolUse \+ SubagentStop hooks present/);
  assert.ok(!wired.includes('yield-guard.cjs is missing'));
  fs.rmSync(path.join(out, MARK));
  assert.match(doctor(on), /yield-guard\.cjs is missing, so nothing is checked/);
});

test('validation and schema cover both keys', () => {
  const issues = (yieldGuard) => configLib.collectConfigIssues(config({ yieldGuard }), { out: __dirname }).errors
    .filter((e) => e.path.startsWith('yieldGuard'));
  assert.deepEqual(issues({ enabled: true, maxWaitMinutes: 1 }), []);
  for (const bad of ['on', null, { enabled: 'yes' }, { maxWaitMinutes: 0 }, { maxWaitMinutes: 1.5 }, { maxWaitMinutes: '5' }]) {
    assert.equal(issues(bad).length, 1, JSON.stringify(bad));
  }
  assert.deepEqual(configLib.withDefaults(config()).yieldGuard, { enabled: false, maxWaitMinutes: 240 });
  const flat = configLib.flattenSchema(configLib.loadSchema(), {});
  assert.equal(flat.get('yieldGuard.enabled').default, false);
  assert.equal(flat.get('yieldGuard.maxWaitMinutes').default, 240);
});
