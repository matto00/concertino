'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

// `eject` and the `--harness` flag (CON-330: claude-code only). Exercised as
// real subprocesses (pattern: test/cli-help-flags.test.js's execFileSync
// against bin/concertino) since cmdEject/cmdSync/cmdDiff call process.exit()
// on several paths, which would kill the test runner's own process if invoked
// in-process.

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');
const EXAMPLE_CONFIG = path.resolve(__dirname, '..', 'config', 'examples', 'generic.json');

// spawnSync (not execFileSync) so stderr is captured on both success and
// failure.
function run(args) {
  const r = spawnSync('node', [BIN].concat(args), { encoding: 'utf8' });
  return { out: r.stdout || '', err: r.stderr || '', status: r.status };
}

function newRoot() {
  const dir = mkTmpDir('concertino-eject-');
  fs.copyFileSync(EXAMPLE_CONFIG, path.join(dir, 'concertino.config.json'));
  return dir;
}

function withRoot(fn) {
  const root = newRoot();
  try { fn(root); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

test('eject --role=executor with no --harness and with --harness=claude-code produce identical stdout', () => {
  withRoot((root) => {
    const bare = run(['eject', '--role=executor', '--out=' + root]);
    const explicit = run(['eject', '--role=executor', '--harness=claude-code', '--out=' + root]);
    assert.equal(bare.status, 0, bare.err);
    assert.equal(explicit.status, 0, explicit.err);
    assert.equal(bare.out, explicit.out);
    assert.match(bare.out, /^---\n# concertino:sync v/);
  });
});

test('eject --role=bogus prints exactly one "unknown role" error, no stdout, exits non-zero', () => {
  withRoot((root) => {
    const { out, err, status } = run(['eject', '--role=bogus', '--out=' + root]);
    assert.notEqual(status, 0);
    assert.equal(out, '');
    assert.equal((err.match(/unknown role/g) || []).length, 1, err);
  });
});

test('eject --harness=bogus rejects with the bad value named, exits non-zero, prints no rendered output', () => {
  withRoot((root) => {
    const { out, err, status } = run(['eject', '--role=executor', '--harness=bogus', '--out=' + root]);
    assert.notEqual(status, 0);
    assert.equal(out, '');
    assert.match(err, /unknown harness "bogus"/);
    assert.match(err, /valid: claude-code/);
  });
});

test('sync --harness=codex rejects, exits non-zero, and writes no rendered files', () => {
  withRoot((root) => {
    const { err, status } = run(['sync', '--harness=codex', '--out=' + root]);
    assert.notEqual(status, 0);
    assert.match(err, /unknown harness "codex"/);
    assert.ok(!fs.existsSync(path.join(root, 'scripts', 'concertino', '.concertino.env')),
      'a rejected --harness must produce no sync side effect');
    assert.ok(!fs.existsSync(path.join(root, '.claude')), 'no output directory should be written');
  });
});

test('diff --harness=bogus rejects, exits non-zero, and names the bad value', () => {
  withRoot((root) => {
    const { err, status } = run(['diff', '--harness=bogus', '--out=' + root]);
    assert.notEqual(status, 0);
    assert.match(err, /unknown harness "bogus"/);
  });
});
