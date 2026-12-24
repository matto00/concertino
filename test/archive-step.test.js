'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const configLib = require('../lib/config');
const renderLib = require('../lib/cli/render');

// CON-226: the Delivery archive step keeps every file of the change directory,
// the executor's handoff included.

const template = fs.readFileSync(
  path.join(__dirname, '..', 'core', 'roles', 'orchestrator.md'),
  'utf8',
);

function archiveStep() {
  const config = configLib.withDefaults({
    harnesses: ['claude-code'],
    project: { name: 'fixture-project', baseBranch: 'main' },
    ticketProvider: { kind: 'linear', idExample: 'ABC-123' },
    specProvider: { kind: 'openspec', archiveCmd: 'openspec archive "<CHANGE_NAME>" --yes' },
    worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
    gates: [{ name: 'test', when: 'always', command: 'true' }],
  });
  const rendered = renderLib.renderBody(template, config, 'claude-code');
  const start = rendered.indexOf('**Archive the planned change');
  const end = rendered.indexOf('**Push the branch:**', start);
  assert.ok(start !== -1 && end !== -1, 'archive step not found in the rendered role');
  return rendered.slice(start, end);
}

test('rendered archive step runs the openspec archive command', () => {
  assert.match(archiveStep(), /openspec archive/);
});

test('rendered archive step deletes nothing in the change directory', () => {
  assert.doesNotMatch(archiveStep(), /\b(rm|unlink|rmdir|shred)\b|git clean/);
});
