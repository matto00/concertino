'use strict';
// CON-264: the rules behind gate reuse, their config, and what sync renders.
// The script's behaviour is in test/scripts/gate-reuse.test.sh.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const records = require('../core/scripts/lib/gate-records.cjs');
const configLib = require('../lib/config');
const { renderGatesJson } = require('../lib/cli/render');
const { mkTmpDir } = require('./support/tmp');

const ROOT = path.join(__dirname, '..');
const example = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
const gateList = (config) => JSON.parse(renderGatesJson(configLib.withDefaults(config)));
const errorPaths = (config) => configLib.collectConfigIssues(config, { out: __dirname }).errors
  .map((e) => e.path).filter((p) => /gateReuse|\.reuse$/.test(p));

test('the default ignored folder is the fixed part of changeDir, in whole folders', () => {
  const cases = {
    'openspec/changes/<CHANGE_NAME>': ['openspec/changes'],
    'specs/change-<NAME>': ['specs'],
    'notes/changes/': ['notes/changes'],
    '<root>/changes/<NAME>': [],
    'change-<NAME>': [],
    '../outside/<NAME>': [],
  };
  for (const [changeDir, want] of Object.entries(cases)) {
    assert.deepStrictEqual(records.defaultIgnorePaths(changeDir), want, changeDir);
  }
  const config = example();
  config.specProvider = { kind: 'none', changeDir: 'spec/changes/<CHANGE_NAME>' };
  assert.deepStrictEqual(gateList(config).reuse.ignorePaths, ['spec/changes']);
});

test('an ignored folder covers its files and never a neighbour with the same prefix', () => {
  assert.ok(records.isIgnored('openspec/changes/x', ['openspec/changes']));
  assert.ok(records.isIgnored('openspec/changes/x', ['openspec/changes/']));
  assert.ok(!records.isIgnored('openspec/changes-x/y', ['openspec/changes']));
  assert.ok(!records.isIgnored('openspec/changes', ['openspec/changes']));
});

test('each refused ignorePaths shape fails validation, a plain folder does not', () => {
  const refused = ['', '.', './', '/abs', '~/x', 'C:/x', '..', 'a/../b', 'a/./b', 'a//b',
    'a/*', 'a?', 'a[1]', ':(exclude)a', 'a\\b', 'a/<NAME>', 7];
  for (const entry of refused) {
    const config = example();
    config.gateReuse = { ignorePaths: [entry] };
    assert.deepStrictEqual(errorPaths(config), ['gateReuse.ignorePaths[0]'], JSON.stringify(entry));
  }
  const config = example();
  config.gateReuse = { ignorePaths: ['openspec/changes', 'docs/', '.plans'] };
  assert.deepStrictEqual(errorPaths(config), []);
});

test('env entries that name, or can only match, a secret variable are refused', () => {
  for (const entry of ['API_TOKEN', 'SIGNING_KEY_*', 'PASSWD', 'MY_SECRET*', 'aws_credential', 'A B', '*X']) {
    const config = example();
    config.gateReuse = { env: [entry] };
    assert.deepStrictEqual(errorPaths(config), ['gateReuse.env[0]'], entry);
  }
  const config = example();
  config.gateReuse = { env: ['TZ', 'VITE_*', '*'], maxAgeHours: 1, versionCommand: 'java -version', enabled: false };
  config.gates[0].reuse = false;
  assert.deepStrictEqual(errorPaths(config), []);
});

test('wrongly typed reuse settings are refused', () => {
  const config = example();
  config.gateReuse = { enabled: 'no', env: 'CI', maxAgeHours: 0, versionCommand: 1 };
  config.gates[0].reuse = 'false';
  assert.deepStrictEqual(errorPaths(config).sort(), [
    'gateReuse.enabled', 'gateReuse.env', 'gateReuse.maxAgeHours', 'gateReuse.versionCommand', 'gates[0].reuse',
  ]);
});

test('gates.json carries the defaulted reuse object, and reuse: false only where set', () => {
  const plain = gateList(example());
  assert.deepStrictEqual(plain.reuse, { enabled: true, ignorePaths: ['spec/changes'], env: [], maxAgeHours: 24 });
  assert.ok(plain.gates.every((g) => !('reuse' in g)));
  const config = example();
  config.gates[1].reuse = false;
  config.gateReuse = { enabled: false, versionCommand: 'node -v', ignorePaths: [] };
  const list = gateList(config);
  assert.deepStrictEqual(list.gates.map((g) => g.reuse), [undefined, false, undefined]);
  assert.deepStrictEqual(list.reuse,
    { enabled: false, ignorePaths: [], env: [], maxAgeHours: 24, versionCommand: 'node -v' });
});

test('the spot-check draw favours cheap gates and reaches every candidate', () => {
  const candidates = [{ id: 'cheap', seconds: 1 }, { id: 'middle', seconds: 9 }, { id: 'long', seconds: 99 }];
  const drawn = {};
  const steps = 610;
  for (let i = 0; i < steps; i++) {
    const { id } = records.pick(candidates, () => (i + 0.5) / steps);
    drawn[id] = (drawn[id] || 0) + 1;
  }
  // Weights 1/2, 1/10 and 1/100 of 0.61.
  assert.deepStrictEqual(drawn, { cheap: 500, middle: 100, long: 10 });
  assert.strictEqual(records.pick(candidates, () => 0.9999999).id, 'long');
  assert.strictEqual(records.pick([candidates[2]]).id, 'long');
});

test('a stored command is cut by its size in JSON, not by its length', () => {
  assert.strictEqual(records.boundCommand('npm test'), 'npm test');
  for (const long of ['é'.repeat(5000), '"'.repeat(5000), '\u0001'.repeat(5000), '😀'.repeat(5000)]) {
    const size = Buffer.byteLength(JSON.stringify(records.boundCommand(long))) - 2;
    assert.ok(size <= 1200 && size > 1190, String(size));
  }
});

test('the key names no path or ticket, and follows the command, gate and platform inputs', () => {
  const repo = () => {
    const dir = mkTmpDir('gate-key-');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    for (const args of [['init', '-q'], ['add', '-A'],
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'i']]) {
      execFileSync('git', args, { cwd: dir, env });
    }
    return dir;
  };
  const gate = { id: 'test', command: 'npm test' };
  const [one, two] = [repo(), repo()];
  const key = records.computeKey(one, gate, null).key;
  assert.match(key, /^v1:[0-9a-f]{64}$/);
  assert.strictEqual(records.computeKey(two, gate, null).key, key, 'another folder, same code');
  assert.notStrictEqual(records.computeKey(one, { id: 'test-2', command: 'npm test' }, null).key, key);
  assert.notStrictEqual(records.computeKey(one, { id: 'test', command: 'npm t' }, null).key, key);
  assert.strictEqual(records.computeKey(mkTmpDir('gate-nogit-'), gate, null).key, '', 'no repository, no key');
});

test('every role that decides on gates gets them, and the spot check, on all harnesses', () => {
  const out = mkTmpDir('gate-roles-');
  const config = example();
  config.harnesses = ['claude-code', 'codex', 'opencode'];
  fs.writeFileSync(path.join(out, 'concertino.config.json'), JSON.stringify(config));
  execFileSync(process.execPath, [path.join(ROOT, 'bin', 'concertino'), 'sync', '--out=' + out], { stdio: 'pipe' });
  const files = {
    executor: ['.claude/agents/concertino-executor.md', '.codex/roles/concertino-executor.md', '.opencode/agents/concertino-executor.md'],
    evaluator: ['.claude/agents/concertino-evaluator.md', '.codex/roles/concertino-evaluator.md', '.opencode/agents/concertino-evaluator.md'],
    skeptic: ['.claude/agents/concertino-skeptic.md', '.codex/roles/concertino-skeptic.md', '.opencode/agents/concertino-skeptic.md'],
    auditor: ['.claude/agents/concertino-auditor.md', '.codex/roles/concertino-auditor.md', '.opencode/agents/concertino-auditor.md'],
  };
  const wanted = {
    executor: [/Commit first, then run the gates/, /run-gate\.sh" "\$TICKET_ID" 'test'/, /answer\s+`REUSED`/],
    evaluator: [/run-gate\.sh" "\$TICKET_ID" 'test'/, /open the log it names/],
    skeptic: [/run-gate\.sh" "\$TICKET_ID" 'test'/, /run-gate\.sh" --spot-check "\$TICKET_ID"/, /SPOT-CHECK NONE/],
    auditor: [/run-gate\.sh --spot-check "\$TICKET_ID"/, /run-gate\.sh --fresh "\$TICKET_ID"/, /SPOT-CHECK NONE/],
  };
  for (const [role, list] of Object.entries(files)) {
    for (const file of list) {
      const text = fs.readFileSync(path.join(out, file), 'utf8');
      for (const pattern of wanted[role]) assert.match(text, pattern, file);
      assert.doesNotMatch(text, /\{\{/, file);
    }
  }
  for (const file of files.evaluator) {
    assert.doesNotMatch(fs.readFileSync(path.join(out, file), 'utf8'), /--spot-check/, file);
  }
  assert.match(fs.readFileSync(path.join(out, '.concertino/laws/verification-before-completion.md'), 'utf8'), /`REUSED` answer/);
  const orchestrator = fs.readFileSync(path.join(out, '.claude/commands/concertino-deliver.md'), 'utf8');
  const agents = path.join(out, '.claude/agents/concertino-orchestrator.md');
  assert.match(fs.existsSync(agents) ? fs.readFileSync(agents, 'utf8') : orchestrator, /run-gate\.sh --status "\$TICKET_ID"/);
});
