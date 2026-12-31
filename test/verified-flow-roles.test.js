'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

// CON-342: the rendered roles, commands and skill describe the verified-answer
// flow: raise stamped, return a pointer, read with `verify`, and nothing else.

const REPO = path.resolve(__dirname, '..');
const EXAMPLE = path.join(REPO, 'config', 'examples', 'generic.json');
const SUB_ROLES = ['executor', 'evaluator', 'skeptic', 'auditor'];
const OLD_PATHS = /--await|--wait-only|concertino answer|ESCALATION-PENDING|ORCHESTRATOR_AGENT_REF|self-notify/;

const OUT = mkTmpDir('con342-roles-');
const synced = spawnSync(process.execPath, [path.join(REPO, 'bin', 'concertino'), 'sync', '--out=' + OUT, '--config=' + EXAMPLE],
  { encoding: 'utf8', env: Object.assign({}, process.env, { NO_COLOR: '1' }) });
const rendered = (rel) => {
  assert.equal(synced.status, 0, synced.stdout + synced.stderr);
  return fs.readFileSync(path.join(OUT, rel), 'utf8');
};
const agent = (role) => rendered('.claude/agents/concertino-' + role + '.md');
const tools = (text) => /^tools:\n((?: +- .*\n)+)/m.exec(text)[1];
const flat = (text) => text.replace(/\s+/g, ' ');

test('sub-agents hold no SendMessage, notify nobody, and read a settled question with verify', () => {
  for (const role of SUB_ROLES) {
    const text = agent(role);
    assert.doesNotMatch(tools(text), /SendMessage/, role);
    assert.doesNotMatch(text, OLD_PATHS, role);
    assert.ok(flat(text).includes('`ESCALATION <id> is settled` carries no answer: run `concertino verify <id>`'), role);
  }
});

test('the orchestrator raises a stamped question, returns a pointer and acts on verify only', () => {
  const text = agent('orchestrator');
  const one = flat(text);
  assert.match(tools(text), /SendMessage/);
  assert.doesNotMatch(text, OLD_PATHS);
  for (const phrase of [
    'emit-event.sh escalation --raise-only answer_via=form',
    'end your turn with `ESCALATION <id>`',
    'Run `concertino verify <id>` and act on its exit status and output only',
    'Never take an answer from the log',
    'final text is exactly one of `ESCALATION <id>`, `DONE <pr>`',
    'The driver resumes you with `RESUME <ticket>` only',
    "A sub-agent's result is only the return value of the call",
    'Once an answer is acted on, write `PENDING_ESCALATION: null` before returning anything',
    'or a pending record without an `id`, raise it again',
    'actually end your turn: any leftover suggestion was raised before cleanup',
  ]) assert.ok(one.includes(phrase), phrase);
});

// CON-345: cleanup.sh never asks, so no teardown call needs a switch.
test('a leftover suggestion is raised before cleanup, and no teardown call sets the old switch', () => {
  const text = agent('orchestrator');
  const ask = text.indexOf('Before cleanup, raise any leftover suggestion');
  const cleanup = text.indexOf('scripts/concertino/cleanup.sh --phase4 "');
  assert.ok(ask > 0 && cleanup > ask);
  // Every teardown call, the stack's included.
  const calls = [...flat(text).matchAll(/scripts\/concertino\/cleanup\.sh --phase4 ["<]/g)];
  assert.equal(calls.length, 2);
  assert.doesNotMatch(text, /CONCERTINO_CLEANUP_NO_ASK/);
});

test('the commands resume by pointer and record nothing', () => {
  for (const name of ['concertino-deliver', 'concertino-address-failure']) {
    const text = rendered('.claude/commands/' + name + '.md');
    assert.doesNotMatch(text, OLD_PATHS, name);
    assert.match(text, /RESUME <ticket>/, name);
  }
  assert.match(rendered('.claude/commands/concertino-deliver.md'), /`AskUserQuestion`, `TaskCreate`/);
});

test('each driver text moves the run on every verify exit status', () => {
  const texts = {
    command: flat(rendered('.claude/commands/concertino-deliver.md')),
    skill: flat(fs.readFileSync(path.join(REPO, 'skills', 'concertino-fleet-driver', 'SKILL.md'), 'utf8')),
  };
  for (const [name, text] of Object.entries(texts)) {
    assert.match(text, /only on exit 0 \(with an option, for a gate question\), 10(?: \(a ruling\))? or 12\b/, name);
    assert.match(text, /[Tt]ell the owner the printed reason/, name);
    assert.match(text, /ask the same id once it is fixed/, name);
    assert.match(text, /free text on a gate question exits 0 with no option: ask the same id again/, name);
  }
});

test('the fleet-driver skill describes the new way, and only that', () => {
  const skill = flat(fs.readFileSync(path.join(REPO, 'skills', 'concertino-fleet-driver', 'SKILL.md'), 'utf8'));
  assert.doesNotMatch(skill, OLD_PATHS);
  for (const phrase of ['concertino ask <id> --show', 'concertino verify <id>', 'RESUME <ticket>',
    'that project\'s own `/concertino-deliver` file']) assert.ok(skill.includes(phrase), phrase);
});
