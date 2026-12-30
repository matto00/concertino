'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const configLib = require('../lib/config');
const renderLib = require('../lib/cli/render');

// CON-364: a project's own branch naming rule in the orchestrator's step 3.

const template = fs.readFileSync(
  path.join(__dirname, '..', 'core', 'roles', 'orchestrator.md'),
  'utf8',
);

// The built-in step, as it read before the setting existed.
const BUILT_IN = '3. **Derive a branch name:** `[feature|task|bug]/[3-5-word-description]/[ticket-id]`\n' +
  '   (`feature/` net-new behavior; `task/` tests/tooling/infra; `bug/` regressions).\n';

function raw(project) {
  return {
    harnesses: ['claude-code'],
    project: Object.assign({ name: 'fixture-project', baseBranch: 'main' }, project),
    ticketProvider: { kind: 'linear', idExample: 'ABC-123' },
    specProvider: { kind: 'openspec' },
    worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
    gates: [{ name: 'test', when: 'always', command: 'true' }],
  };
}

function render(project, harness) {
  return renderLib.renderBody(template, configLib.withDefaults(raw(project)), harness || 'claude-code');
}

function step3(rendered) {
  const start = rendered.indexOf('3. **Derive a branch name');
  const end = rendered.indexOf('4. **Create the worktree**', start);
  assert.ok(start !== -1 && end !== -1, 'step 3 not found in the rendered role');
  return rendered.slice(start, end);
}

const RULE = [
  'Use one of:',
  '- [feature|task|bug]/<suite>/<description>/HEL-N',
  '',
  '| docs/<description>/HEL-N | documentation only |',
];

test('no rule: step 3 is the built-in format, byte for byte', () => {
  for (const harness of ['claude-code', 'codex', 'opencode']) {
    const rendered = render({}, harness);
    assert.equal(step3(rendered), BUILT_IN);
    assert.ok(!rendered.includes('BRANCH_PR_NOTE'));
    assert.ok(!rendered.includes('{{block:branchNaming}}'));
  }
});

test('a rule replaces the built-in format and changes nothing outside step 3', () => {
  const without = render({});
  for (const value of [RULE, RULE.join('\n')]) {
    const rendered = render({ branchNaming: value });
    const step = step3(rendered);
    for (const line of RULE.filter(Boolean)) assert.ok(step.includes('   > ' + line + '\n'), line);
    assert.ok(!rendered.includes('[3-5-word-description]'));
    assert.equal(rendered.replace(step, () => BUILT_IN), without);
  }
});

test('a rule comes with the limits that hold under any rule', () => {
  const step = step3(render({ branchNaming: RULE })).replace(/\s+/g, ' ');
  for (const limit of [
    'last part of the name is `$TICKET_ID`',
    'lowercase letters, digits and `-` (a version may also hold single dots)',
    'Never paste ticket text into a command',
    'files the ticket is expected to change, and take the narrowest option',
    'resumed or held run keeps its branch. Never rename a branch',
    'Before you push, check that CI would not refuse',
    '`BLOCKER`',
    '`BRANCH_PR_NOTE`: write it when step 7 creates `workflow-state.md`, keep it on every later rewrite',
    'put it in the PR body and in the body file given to `stack.sh offer`',
  ]) assert.ok(step.includes(limit), limit);
});

test('placeholders and replacement patterns in a rule are inserted unchanged', () => {
  const rule = 'a {{var:project.name}} b <base> c <change-dir> d $& e $1 {{block:branchNaming}}';
  assert.ok(step3(render({ branchNaming: rule })).includes('   > ' + rule + '\n'));
});

function errorsFor(value) {
  return configLib.collectConfigIssues(raw({ branchNaming: value }))
    .errors.filter((e) => e.path === 'project.branchNaming');
}

test('validate accepts a rule and refuses any other value', () => {
  assert.deepEqual(errorsFor('feature/<d>/ID'), []);
  assert.deepEqual(errorsFor(['', 'feature/<d>/ID']), []);
  for (const bad of [7, true, null, {}, [], '', '  \n ', ['', '  '], ['ok', 7]]) {
    assert.equal(errorsFor(bad).length, 1, JSON.stringify(bad));
  }
});
