'use strict';
// CON-242: the full-run settings and what sync renders about them. The
// script's behaviour is in test/scripts/full-run-limit.test.sh.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const configLib = require('../lib/config');
const { renderGatesJson } = require('../lib/cli/render');
const { mkTmpDir } = require('./support/tmp');

const ROOT = path.join(__dirname, '..');
const example = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
const gatesJson = (config) => JSON.parse(renderGatesJson(configLib.withDefaults(config)));
const errorPaths = (config) => configLib.collectConfigIssues(config, { out: __dirname }).errors
  .map((e) => e.path).filter((p) => /fullRun/.test(p));

test('gates.json carries fullRun and fullRunLimit only where set', () => {
  const plain = gatesJson(example());
  assert.ok(!('fullRunLimit' in plain));
  assert.ok(plain.gates.every((g) => !('fullRun' in g)));
  const config = example();
  config.fullRunLimit = 2;
  config.gates[0].fullRun = false;
  config.gates[1].fullRun = true;
  const marked = gatesJson(config);
  assert.strictEqual(marked.fullRunLimit, 2);
  assert.deepStrictEqual(marked.gates.map((g) => g.fullRun), [undefined, true, undefined]);
});

test('validation refuses a fullRun that is no boolean and a limit below one or not whole', () => {
  const good = example();
  good.fullRunLimit = 3;
  good.gates[0].fullRun = true;
  assert.deepStrictEqual(errorPaths(good), []);
  for (const limit of [0, -1, 1.5, '2', null]) {
    const config = example();
    config.fullRunLimit = limit;
    assert.deepStrictEqual(errorPaths(config), ['fullRunLimit'], String(limit));
  }
  const config = example();
  config.gates[0].fullRun = 'yes';
  assert.deepStrictEqual(errorPaths(config), ['gates[0].fullRun']);
});

test('the rendered roles say how to run heavy checks and what a wait means', () => {
  const out = mkTmpDir('full-run-roles-');
  fs.writeFileSync(path.join(out, 'concertino.config.json'), JSON.stringify(example()));
  execFileSync(process.execPath, [path.join(ROOT, 'bin', 'concertino'), 'sync', '--out=' + out], { stdio: 'pipe' });
  const role = (name) => fs.readFileSync(path.join(out, '.claude', 'agents', `concertino-${name}.md`), 'utf8')
    .replace(/\s+/g, ' ');
  for (const name of ['executor', 'evaluator', 'skeptic']) {
    assert.match(role(name), /Run gates and other heavy checks with `nice -n 19`/, name);
    assert.match(role(name), /waiting for a full-run slot has run nothing yet: it is neither a pass nor a fail/, name);
  }
  assert.match(role('auditor'), /Run it with `nice -n 19`\. While it says it is waiting for a full-run slot/);
  assert.match(role('auditor'), /neither a pass nor a fail/);
  for (const name of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
    assert.match(role(name),
      /waiting for a full-run slot and has not yet said `slot taken`, that time does not count: the 30 minutes start at the `slot taken` line/,
      name);
  }
});
