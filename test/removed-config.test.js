'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { findRemoved, findRemovedInWrite } = require('../lib/removed');
const { collectConfigIssues } = require('../lib/config');

// CON-330: a config that names a removed harness or provider is refused with
// the file, the line and what to delete, and nothing is written.

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');

const find = (text) => findRemoved(JSON.parse(text), { text, cfgPath: 'c.json' });
const messages = (text) => find(text).map((f) => f.message);
const WHY = ' (Concertino runs on Claude Code only)';

test('a harnesses entry on its own line is named with its line', () => {
  const text = '{\n  "harnesses": [\n    "claude-code",\n    "codex",\n    "x"\n  ]\n}\n';
  assert.deepEqual(messages(text), ['c.json:4: delete "codex" from "harnesses"' + WHY]);
  assert.equal(find(text)[0].line, 4);
});

test('deleting the last entries also names the dangling comma, once', () => {
  const text = '{\n  "harnesses": [\n    "claude-code",\n    "codex",\n    "opencode"\n  ]\n}\n';
  assert.deepEqual(messages(text), [
    'c.json:4: delete "codex" from "harnesses"' + WHY,
    'c.json:5: delete "opencode" from "harnesses"; also remove the comma at the end of line 3' + WHY,
  ]);
});

test('an entry that shares its line names the text to delete, not the line', () => {
  assert.deepEqual(messages('{\n  "harnesses": ["claude-code", "codex"]\n}\n'),
    ['c.json:2: delete "codex" from "harnesses" on this line, not the whole line' + WHY]);
});

test('harnesses that would be left empty, or is a string, is deleted whole', () => {
  for (const [value, why] of [['["codex"]', 'it names only "codex"'], ['"opencode"', 'it names "opencode"']]) {
    assert.deepEqual(messages('{\n  "harnesses": ' + value + ',\n  "a": 1\n}\n'),
      ['c.json:2: delete line 2 ("harnesses"); ' + why + WHY]);
  }
});

test('models, modelTiers and providers.ollama keys are named with their line range', () => {
  const text = [
    '{',
    '  "models": {',
    '    "claude-code": {},',
    '    "codex": {',
    '      "executor": "x"',
    '    }',
    '  },',
    '  "modelTiers": {',
    '    "opencode": {},',
    '    "claude-code": {}',
    '  },',
    '  "providers": {',
    '    "ollama": {',
    '      "baseUrl": "u"',
    '    }',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(messages(text), [
    'c.json: delete lines 4-6 ("models.codex"); also remove the comma at the end of line 3' + WHY,
    'c.json:9: delete line 9 ("modelTiers.opencode")' + WHY,
    'c.json: delete lines 13-15 ("providers.ollama")' + WHY,
  ]);
});

test('a key on a shared line, or in a minified config, is not deleted by the line', () => {
  assert.deepEqual(messages('{\n  "models": { "claude-code": {}, "codex": {} }\n}\n'),
    ['c.json:2: delete "codex": {...} on this line, not the whole line' + WHY]);
  assert.deepEqual(messages('{"providers":{"ollama":{"baseUrl":"u"}},"a":1}'),
    ['c.json:1: delete "ollama": {...} on this line, not the whole line' + WHY]);
});

test('a dashboard.launchCommand that starts a removed CLI is a finding', () => {
  const text = '{\n  "dashboard": {\n    "launchCommand": "/opt/bin/codex \\"x\\""\n  }\n}\n';
  assert.deepEqual(messages(text), ['c.json:3: delete line 3 ("dashboard.launchCommand"); it starts codex' + WHY]);
  assert.deepEqual(messages('{"dashboard":{"launchCommand":"claude x"}}'), []);
});

test('a claude-only config, no harnesses key, and an empty providers have no finding', () => {
  for (const text of ['{}', '{"harnesses":["claude-code"]}', '{"providers":{}}', '{"models":{"claude-code":{}}}']) {
    assert.deepEqual(messages(text), [], text);
  }
});

test('collectConfigIssues (the settings save) reports them without line numbers', () => {
  const { errors } = collectConfigIssues({ harnesses: ['claude-code', 'codex'] }, { out: mkTmpDir('removed-collect-') });
  const found = errors.filter((e) => e.path === 'harnesses');
  assert.equal(found.length, 1);
  assert.match(found[0].message, /delete "codex" from "harnesses"/);
});

test('harnesses: absent and claude-code pass; empty and unknown values still fail', () => {
  const errorsFor = (cfg) => collectConfigIssues(cfg, { out: mkTmpDir('removed-h-') }).errors
    .filter((e) => e.path === 'harnesses').map((e) => e.message);
  assert.deepEqual(errorsFor({}), []);
  assert.deepEqual(errorsFor({ harnesses: ['claude-code'] }), []);
  assert.match(errorsFor({ harnesses: [] })[0], /must not be empty/);
  assert.match(errorsFor({ harnesses: ['claude-code', 'gemini'] })[0], /unknown harnesses: gemini/);
});

test('findRemovedInWrite reports a value already in the file with its line, and a new one without', () => {
  const text = '{\n  "harnesses": ["claude-code", "codex"]\n}\n';
  const obj = JSON.parse(text);
  assert.match(findRemovedInWrite(obj, { text, obj, cfgPath: 'c.json' })[0].message, /^c\.json:2: /);
  const added = findRemovedInWrite({ harnesses: 'opencode' }, { text: '{}', obj: {}, cfgPath: 'c.json' });
  assert.equal(added[0].message, 'c.json: delete "harnesses"; it names "opencode"' + WHY);
});

// --- the commands -------------------------------------------------------------

const BASE = {
  project: { name: 'fixture', baseBranch: 'main' },
  ticketProvider: { kind: 'github', idExample: '#1' },
  specProvider: { kind: 'none' },
  worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
  gates: [{ name: 'test', when: 'always', command: 'true' }],
};

function project(extra) {
  const dir = mkTmpDir('removed-cli-');
  fs.writeFileSync(path.join(dir, 'concertino.config.json'),
    JSON.stringify(Object.assign({}, extra, BASE), null, 2) + '\n');
  return dir;
}
function cli(dir, args) {
  const r = spawnSync(process.execPath, [BIN].concat(args, '--out=' + dir), { encoding: 'utf8' });
  return { out: (r.stdout || '') + (r.stderr || ''), status: r.status };
}
const configText = (dir) => fs.readFileSync(path.join(dir, 'concertino.config.json'), 'utf8');
const wroteNothing = (dir) => assert.deepEqual(fs.readdirSync(dir), ['concertino.config.json']);

test('sync, diff, eject, validate, migrate, doctor and init refuse and write no file', () => {
  const dir = project({ harnesses: ['claude-code', 'codex'] });
  const before = configText(dir);
  for (const args of [['sync'], ['diff'], ['eject', '--role=executor'], ['validate'], ['migrate'], ['doctor'], ['init']]) {
    const r = cli(dir, args);
    assert.notEqual(r.status, 0, args[0] + ':\n' + r.out);
    assert.match(r.out, /concertino\.config\.json:\d+: delete "codex" from "harnesses"/, args[0]);
    assert.equal(configText(dir), before, args[0]);
    wroteNothing(dir);
  }
});

test('update cannot add a removed value', () => {
  const dir = project({});
  const before = configText(dir);
  for (const pair of ['harnesses=codex', 'models.codex.executor=x', 'providers.ollama.baseUrl=u', 'dashboard.launchCommand=opencode']) {
    const r = cli(dir, ['update', pair]);
    assert.notEqual(r.status, 0, pair + ':\n' + r.out);
    assert.match(r.out, /delete "/, pair);
    assert.equal(configText(dir), before, pair);
    wroteNothing(dir);
  }
});

test('update that removes the offending value goes through', () => {
  const dir = project({ harnesses: ['codex'] });
  const r = cli(dir, ['update', 'harnesses=claude-code']);
  assert.equal(JSON.parse(configText(dir)).harnesses, 'claude-code', r.out);
});

test('migrate adds no harnesses, providers or other-CLI model keys', () => {
  const dir = project({});
  const r = cli(dir, ['migrate']);
  assert.equal(r.status, 0, r.out);
  const cfg = JSON.parse(configText(dir));
  assert.equal('harnesses' in cfg, false);
  assert.equal('providers' in cfg, false);
  assert.deepEqual(Object.keys(cfg.models), ['claude-code']);
  assert.deepEqual(Object.keys(cfg.modelTiers), ['claude-code']);
});

test('a config with harnesses ["claude-code"] or none syncs, with no harness setting rendered', () => {
  for (const extra of [{ harnesses: ['claude-code'] }, {}]) {
    const dir = project(extra);
    const r = cli(dir, ['sync']);
    assert.equal(r.status, 0, r.out);
    const env = fs.readFileSync(path.join(dir, 'scripts', 'concertino', '.concertino.env'), 'utf8');
    assert.doesNotMatch(env, /HARNESS|PROVIDER|ANTHROPIC/);
    for (const gone of ['.codex', '.opencode', 'opencode.json', 'AGENTS.md']) {
      assert.equal(fs.existsSync(path.join(dir, gone)), false, gone);
    }
  }
});
