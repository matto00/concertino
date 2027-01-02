'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

// CON-85 per-subcommand-help-flags: every `concertino <subcommand>` accepts
// `--help`/`-h`, printing that subcommand's own usage block (sourced from
// the same lib/cli/help.js lookup `concertino help` itself renders from) and
// exiting 0 — taking precedence over the subcommand's own argument
// validation/side effects. Exercised as real subprocesses: several of the
// `cmd*` functions call `process.exit()` on other paths, which would kill the
// test runner's own process if invoked in-process.

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');

function run(args) {
  try {
    const out = execFileSync('node', [BIN].concat(args), { encoding: 'utf8' });
    return { out, status: 0 };
  } catch (e) {
    return { out: (e.stdout || '') + (e.stderr || ''), status: e.status };
  }
}

function newOut() {
  return mkTmpDir('concertino-help-flags-');
}

// ---------------------------------------------------------------------------
// 6.1 — representative command from each argument-shape family: sync
// (flag-only), update (positional key=value).
// ---------------------------------------------------------------------------

test('sync --help prints sync\'s own usage, exits 0, performs no sync', () => {
  const out = newOut();
  try {
    const { out: text, status } = run(['sync', '--help', '--out=' + out]);
    assert.equal(status, 0, text);
    assert.match(text, /concertino sync \[--config=PATH\]/);
    assert.match(text, /Render the Claude Code files/);
    assert.ok(!fs.existsSync(path.join(out, 'scripts', 'concertino', '.concertino.env')),
      '--help must not perform the sync side effect');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('sync -h behaves identically to --help', () => {
  const out = newOut();
  try {
    const { out: text, status } = run(['sync', '-h', '--out=' + out]);
    assert.equal(status, 0, text);
    assert.match(text, /concertino sync \[--config=PATH\]/);
    assert.ok(!fs.existsSync(path.join(out, 'scripts', 'concertino', '.concertino.env')));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('update --help prints update\'s own usage instead of the key=value validation error, exits 0, writes nothing', () => {
  const out = newOut();
  try {
    const { out: text, status } = run(['update', '--help', '--out=' + out]);
    assert.equal(status, 0, text);
    assert.match(text, /concertino update <key=value>/);
    assert.doesNotMatch(text, /usage: concertino update <key=value>/,
      'must print the usage BLOCK, not the positional-argument validation error');
    assert.ok(!fs.existsSync(path.join(out, 'concertino.config.json')), '--help must not write a config');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('update -h takes precedence over the missing key=value positional error', () => {
  const out = newOut();
  try {
    const { out: text, status } = run(['update', '-h', '--out=' + out]);
    assert.equal(status, 0, text);
    assert.match(text, /concertino update <key=value>/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 6.2 — normal invocation (no --help/-h) is unaffected.
// ---------------------------------------------------------------------------

test('a normal `gates --run=<gate>` invocation still executes the gate (unaffected by the --help check)', () => {
  const out = newOut();
  try {
    fs.writeFileSync(path.join(out, 'concertino.config.json'), JSON.stringify({
      gates: [{ name: 'ok', when: 'always', command: 'echo hello-from-gate' }],
    }));
    const { out: text, status } = run(['gates', '--run=ok', '--out=' + out]);
    assert.equal(status, 0, text);
    assert.match(text, /hello-from-gate/);
    assert.match(text, /ok passed/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('a normal `update <key=value>` invocation still writes the config (unaffected by the --help check)', () => {
  const out = newOut();
  const EXAMPLE_CONFIG = path.resolve(__dirname, '..', 'config', 'examples', 'generic.json');
  try {
    fs.copyFileSync(EXAMPLE_CONFIG, path.join(out, 'concertino.config.json'));
    // --dry-run avoids needing a real render target for this fixture; the
    // config write itself happens before cmdSync is invoked either way.
    const { out: text, status } = run(['update', 'project.name=demo', '--out=' + out, '--dry-run']);
    assert.equal(status, 0, text);
    const cfg = JSON.parse(fs.readFileSync(path.join(out, 'concertino.config.json'), 'utf8'));
    assert.equal(cfg.project.name, 'demo');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 6.3 — concertino help's aggregate output lists every subcommand's section in
// order, followed by --version/help/Docs.
// ---------------------------------------------------------------------------

test('concertino help lists the subcommands in order, with no removed one, and the Docs footer last', () => {
  const { out: text, status } = run(['help']);
  assert.equal(status, 0, text);
  const order = ['init', 'sync', 'update', 'validate', 'diff', 'doctor', 'prune',
    'upgrade', 'gates', 'eject', 'migrate', 'ask', 'rule', 'completion'];
  let lastIndex = -1;
  for (const name of order) {
    const idx = text.indexOf('concertino ' + name + ' ', lastIndex + 1);
    assert.ok(idx > lastIndex, `expected "concertino ${name}" to appear after the previous command's section`);
    lastIndex = idx;
  }
  const versionIdx = text.indexOf('concertino --version', lastIndex + 1);
  const helpIdx = text.indexOf('concertino help', versionIdx + 1);
  const docsIdx = text.indexOf('Docs:', helpIdx + 1);
  assert.ok(versionIdx > lastIndex, '--version must come after the last subcommand section');
  assert.ok(helpIdx > versionIdx, 'help must come after --version');
  assert.ok(docsIdx > helpIdx, 'Docs footer must come last');
  assert.doesNotMatch(text, /concertino watch|concertino answer|dashboard TUI/);
});

// ---------------------------------------------------------------------------
// 6.4 — bare `concertino --help` / bare `concertino -h` (no subcommand
// token): both print the same aggregate help output and exit 0.
// ---------------------------------------------------------------------------

test('bare `concertino --help` prints the same aggregate output as `concertino help` and exits 0', () => {
  const bare = run(['--help']);
  const aggregate = run(['help']);
  assert.equal(bare.status, 0, bare.out);
  assert.equal(bare.out, aggregate.out);
});

test('bare `concertino -h` prints the same aggregate output as `concertino help` and exits 0', () => {
  const bare = run(['-h']);
  const aggregate = run(['help']);
  assert.equal(bare.status, 0, bare.out);
  assert.equal(bare.out, aggregate.out);
});
