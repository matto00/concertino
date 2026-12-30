'use strict';

// CON-265: the two costTracking settings, the hooks `sync` writes for them and
// what `init`, `sync` and `migrate` do with a project's config.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const { withDefaults } = require('../lib/config');
const { applyCostHookSettings } = require('../lib/cli/claude-settings');
const { renderEnv } = require('../lib/cli/render');

const REPO = path.join(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const EVENTS = ['Stop', 'SessionEnd', 'SubagentStop'];
const NEW = '"$CLAUDE_PROJECT_DIR"/scripts/concertino/report-cost.sh';
const OLD = 'scripts/concertino/report-cost.sh';
const example = () => JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
const cfg = (costTracking) => withDefaults(Object.assign(example(), costTracking === undefined ? {} : { costTracking }));
const commands = (settings, event) => ((settings.hooks || {})[event] || []).flatMap((e) => e.hooks.map((h) => h.command));

test('tokens are on and dollars off unless the config says otherwise', () => {
  const rows = [
    [undefined, false, true], [{}, false, true], [{ enabled: true }, true, true],
    [{ enabled: false }, false, false], [{ enabled: false, tokens: true }, false, true], [{ tokens: false }, false, false],
  ];
  for (const [given, enabled, tokens] of rows) {
    assert.deepEqual(cfg(given).costTracking, { enabled, tokens }, JSON.stringify(given));
  }
});

test('the dollar flag is rendered only when dollars are on', () => {
  assert.ok(!renderEnv(cfg()).includes('CONCERTINO_COST_USD'));
  assert.ok(renderEnv(cfg({ enabled: true })).includes('CONCERTINO_COST_USD=1\n'));
});

test('one usage hook per event, replacing the old command and keeping the project\'s own hooks', () => {
  const settings = { hooks: {
    Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'mine.sh' }] }],
    SessionEnd: [{ matcher: '', hooks: [{ type: 'command', command: OLD }, { type: 'command', command: 'mine-too.sh' }] }],
    SubagentStop: [{ matcher: '', hooks: [{ type: 'command', command: OLD }] }, { matcher: '', hooks: [{ type: 'command', command: NEW }] }],
  } };
  applyCostHookSettings(cfg(), settings);
  assert.deepEqual(commands(settings, 'Stop'), ['mine.sh', NEW]);
  assert.deepEqual(commands(settings, 'SessionEnd'), [NEW, 'mine-too.sh']);
  assert.deepEqual(commands(settings, 'SubagentStop'), [NEW]);
  const once = JSON.stringify(settings);
  applyCostHookSettings(cfg(), settings);
  assert.equal(JSON.stringify(settings), once);
});

test('switched off, only Concertino\'s usage hooks are removed, alone or sharing an entry', () => {
  const settings = { model: 'x', hooks: {
    Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'mine.sh' }, { type: 'command', command: NEW }] }],
    SessionEnd: [{ matcher: '', hooks: [{ type: 'command', command: OLD }] }],
    SubagentStop: [
      { matcher: '', hooks: [{ type: 'command', command: NEW }] },
      { matcher: '', hooks: [{ type: 'command', command: 'wrapper.sh ' + OLD }] },
    ],
    PreToolUse: [],
  } };
  applyCostHookSettings(cfg({ tokens: false }), settings);
  assert.deepEqual(commands(settings, 'Stop'), ['mine.sh']);
  assert.ok(!('SessionEnd' in settings.hooks));
  assert.deepEqual(commands(settings, 'SubagentStop'), ['wrapper.sh ' + OLD]);
  assert.deepEqual(settings.hooks.PreToolUse, []);

  const ours = { model: 'x' };
  applyCostHookSettings(cfg(), ours);
  applyCostHookSettings(cfg({ tokens: false }), ours);
  assert.deepEqual(ours, { model: 'x' });
  const untouched = { hooks: { Stop: [] } };
  applyCostHookSettings(cfg({ tokens: false }), untouched);
  assert.deepEqual(untouched, { hooks: { Stop: [] } });
});

function cli(args, dir) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  return execFileSync(process.execPath, [BIN, ...args, '--out=' + dir], { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

test('a fresh `concertino init` project is wired with no config edit', () => {
  const dir = mkTmpDir('concertino-usage-init-');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  cli(['init', '--yes', '--no-spec-setup', '--core=' + path.join(REPO, 'core')], dir);
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'concertino.config.json'), 'utf8'));
  assert.equal(config.costTracking, undefined);
  const settings = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
  for (const event of EVENTS) assert.ok(commands(settings, event).includes(NEW), event);
  assert.ok(fs.existsSync(path.join(dir, 'scripts', 'concertino', 'lib', 'usage.cjs')));
});

test('`migrate` writes the derived tokens setting and keeps behaviour', () => {
  for (const [given, tokens] of [[undefined, true], [{ enabled: true }, true], [{ enabled: false }, false]]) {
    const dir = mkTmpDir('concertino-usage-migrate-');
    const file = path.join(dir, 'concertino.config.json');
    fs.writeFileSync(file, JSON.stringify(Object.assign(example(), given ? { costTracking: given } : {})));
    cli(['migrate'], dir);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).costTracking, { enabled: !!(given && given.enabled), tokens });
  }
});
