'use strict';
// CON-313: `concertino sync` renders scripts into a consuming repo whose own
// `eslint .` lints them, so a finding there fails that repo's pre-commit hook.
// This repo has no ESLint; see test/support/rendered-lint.js for what stands in.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const fixtures = require('./support/rendered-lint-fixtures');

const ROOT = path.join(__dirname, '..');
const CHECKER = path.join(__dirname, 'support', 'rendered-lint.js');
const JS_FILE = /\.[cm]?js$/;

function lint(files) {
  return JSON.parse(execFileSync(process.execPath, ['--expose-internals', CHECKER, ...files], { encoding: 'utf8' }));
}

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return JS_FILE.test(entry.name) ? [full] : [];
  });
}

// One checker process for all cases; findings are grouped back by file.
function lintSources(sources) {
  const dir = mkTmpDir('rendered-lint-fixtures-');
  const files = sources.map((source, i) => {
    const file = path.join(dir, `case-${i}.cjs`);
    fs.writeFileSync(file, `${source}\n`);
    return file;
  });
  const findings = lint(files);
  return files.map((file) => findings.filter((f) => f.file === file));
}

test('the checker reports each unused binding', () => {
  const results = lintSources(fixtures.unused.map(([source]) => source));
  fixtures.unused.forEach(([source, names], i) => {
    assert.deepStrictEqual(results[i].map((f) => f.name).sort(), names, source);
  });
});

test('the checker accepts bindings that are used', () => {
  const results = lintSources(fixtures.used);
  fixtures.used.forEach((source, i) => assert.deepStrictEqual(results[i], [], source));
});

test('the checker reports control characters and useless escapes', () => {
  const results = lintSources(fixtures.patterns.map(([source]) => source));
  fixtures.patterns.forEach(([source, rules], i) => {
    assert.deepStrictEqual(results[i].map((f) => f.rule), rules, source);
  });
});

test('every rendered JavaScript file is free of those findings', () => {
  const out = mkTmpDir('rendered-lint-sync-');
  execFileSync(process.execPath, [
    path.join(ROOT, 'bin', 'concertino'), 'sync',
    `--out=${out}`, `--config=${path.join(ROOT, 'config', 'examples', 'helio.json')}`,
  ], { stdio: 'pipe' });

  const files = jsFiles(out);
  // An empty or partial render must not pass by having nothing to report.
  const core = path.join(ROOT, 'core', 'scripts');
  const missing = jsFiles(core)
    .map((f) => path.join(out, 'scripts', 'concertino', path.relative(core, f)))
    .filter((f) => !files.includes(f));
  assert.deepStrictEqual(missing, [], 'core/scripts JavaScript that sync did not render');

  const findings = lint(files).map((f) => `${path.relative(out, f.file)}:${f.line} ${f.rule} ${f.name}`);
  assert.deepStrictEqual(findings, []);
});
