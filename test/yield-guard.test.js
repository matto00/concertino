'use strict';
// CON-146: the yield guard hook. The decision function first, then the script
// run as a process. Payload fixtures are the shapes Claude Code 2.1.355 sent
// (openspec/changes/subagent-yield-guard/spike-findings.md), cut to the fields
// that exist there.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const SCRIPT = path.join(__dirname, '..', 'core', 'scripts', 'yield-guard.cjs');
const { evaluate, maxWaitFromArgs } = require(SCRIPT);

const SESSION = 'fb4b4ba7-f65e-4769-b706-f72f88834c92';
const ORCH = 'ad608978f2f3af5b5';
const CHILD = 'afa87a9fd50990aa4';
const OTHER = 'b0000000000000001';
const MIN = 60000;

const common = (over) => Object.assign({
  session_id: SESSION, cwd: '/x', permission_mode: 'default', agent_id: ORCH, agent_type: 'concertino-orchestrator',
}, over);

const launched = (child = CHILD, over) => common(Object.assign({
  hook_event_name: 'PostToolUse',
  tool_name: 'Agent',
  tool_input: { description: 'd', prompt: 'p', subagent_type: 'concertino-executor', run_in_background: true },
  tool_response: { isAsync: true, status: 'async_launched', agentId: child, description: 'd', prompt: 'p' },
}, over));

const resumed = (child = CHILD, over) => common(Object.assign({
  hook_event_name: 'PostToolUse',
  tool_name: 'SendMessage',
  tool_input: { to: child, summary: 's', message: 'm' },
  tool_response: { success: true, message: 'Resuming agent', resumedAgentId: child, revivedAgentId: child },
}, over));

const blockingCall = common({
  hook_event_name: 'PostToolUse',
  tool_name: 'Agent',
  tool_input: { description: 'd', prompt: 'p', subagent_type: 'concertino-executor', run_in_background: false },
  tool_response: { status: 'completed', prompt: 'p', agentId: CHILD, agentType: 'concertino-executor', content: [{ type: 'text', text: 'OK' }] },
});

const task = (id, status = 'running') => ({ id, type: 'subagent', status, description: 'd', agent_type: 'concertino-executor' });

const stop = (tasks = [task(CHILD)], over) => common(Object.assign({
  hook_event_name: 'SubagentStop', stop_hook_active: false, last_assistant_message: 'Waiting.', background_tasks: tasks, session_crons: [],
}, over));

function project() {
  const projectDir = mkTmpDir('concertino-yield-');
  const run = (payload, atMin = 0, maxWaitMinutes = 240) => evaluate(payload, { projectDir, maxWaitMinutes, now: 1000 + atMin * MIN });
  const dir = path.join(projectDir, '.concertino', 'yield-guard');
  const stateFile = path.join(dir, SESSION + '--' + ORCH + '.jsonl');
  const log = () => (fs.existsSync(path.join(dir, 'decisions.log'))
    ? fs.readFileSync(path.join(dir, 'decisions.log'), 'utf8').trim().split('\n').map(JSON.parse) : []);
  return { projectDir, run, dir, stateFile, log };
}

test('an async Agent launch is recorded and its running child blocks the stop', () => {
  const p = project();
  assert.equal(p.run(launched()).block, false);
  assert.ok(fs.existsSync(p.stateFile));
  const v = p.run(stop(), 1);
  assert.equal(v.block, true);
  assert.ok(v.reason.includes(CHILD));
  assert.match(v.reason, /`sleep 540`/);
  assert.match(v.reason, /600000/);
  assert.deepEqual(p.log().map((l) => [l.decision, l.agent_id, l.children]), [['block', ORCH, [CHILD]]]);
});

test('a SendMessage resume is recorded and blocks the stop', () => {
  const p = project();
  p.run(resumed());
  assert.equal(p.run(stop(), 1).block, true);
});

test('a blocking Agent call and a SendMessage that resumed nobody are not recorded', () => {
  const p = project();
  p.run(blockingCall);
  p.run(resumed(CHILD, { tool_response: { success: true, message: 'Message queued' } }));
  assert.equal(fs.existsSync(p.stateFile), false);
  assert.equal(p.run(stop(), 1).block, false);
});

test('only this orchestrator\'s own children count', () => {
  const p = project();
  p.run(launched(CHILD, { agent_id: 'otherparent' }));
  assert.equal(p.run(stop()).block, false, 'another parent launched it');
  p.run(launched(CHILD));
  assert.equal(p.run(stop([task(OTHER)])).block, false, 'the running agent is someone else\'s');
});

test('another role is neither recorded nor blocked; the root session has no agent_id', () => {
  const p = project();
  p.run(launched(CHILD, { agent_type: 'concertino-executor' }));
  p.run(launched(CHILD, { agent_id: undefined, agent_type: undefined }));
  assert.equal(fs.existsSync(p.dir), false);
  p.run(launched());
  assert.equal(p.run(stop(undefined, { agent_type: 'concertino-executor' })).block, false);
  assert.equal(p.run(stop(undefined, { agent_type: 'my-concertino-orchestrator' })).block, false);
});

test('a plugin-namespaced orchestrator counts', () => {
  const p = project();
  const over = { agent_type: 'concertino:concertino-orchestrator' };
  p.run(launched(CHILD, over));
  assert.equal(p.run(stop(undefined, over)).block, true);
});

test('a child that is no longer running allows the stop and removes the record', () => {
  const p = project();
  p.run(launched());
  assert.equal(p.run(stop([task(CHILD, 'completed')])).block, false);
  assert.equal(fs.existsSync(p.stateFile), false);
});

test('a child running for over an hour is still blocked on, and nothing is flagged', () => {
  const p = project();
  p.run(launched());
  assert.equal(p.run(stop(), 90).block, true);
  assert.deepEqual(p.log().map((l) => l.decision), ['block']);
});

test('the limit is per child: allowed only when no running child is within it', () => {
  const p = project();
  p.run(launched(CHILD), 0, 60);
  p.run(launched(OTHER), 50, 60);
  const both = [task(CHILD), task(OTHER)];
  const v = p.run(stop(both), 70, 60);
  assert.equal(v.block, true);
  assert.ok(v.reason.includes(OTHER) && !v.reason.includes(CHILD), 'only the child within its limit is named');
  assert.equal(p.run(stop(both), 111, 60).block, false);
  assert.deepEqual(p.log().map((l) => l.decision), ['block', 'give-up']);
  assert.ok(fs.existsSync(p.stateFile), 'records stay while a recorded child is running');
});

test('a resume after the limit expired blocks again', () => {
  const p = project();
  p.run(launched(), 0, 60);
  assert.equal(p.run(stop(), 10, 60).block, true);
  assert.equal(p.run(stop(), 61, 60).block, false);
  p.run(resumed(), 200, 60);
  assert.equal(p.run(stop(), 201, 60).block, true);
});

test('unknown payloads are allowed', () => {
  const p = project();
  p.run(launched());
  for (const bad of [null, [], 'x', {}, stop(undefined, { background_tasks: undefined }), stop(undefined, { background_tasks: 'no' }),
    stop([null, 7]), launched(CHILD, { tool_response: 'text' }), common({ hook_event_name: 'Stop' })]) {
    assert.equal(p.run(bad).block, false, JSON.stringify(bad));
  }
  assert.equal(evaluate(stop(), { projectDir: undefined }).block, false);
});

test('ids that are not plain are never used', () => {
  const p = project();
  p.run(launched(CHILD, { agent_id: '../../escape' }));
  p.run(launched(CHILD, { session_id: 'a/b' }));
  p.run(launched('../evil'));
  p.run(launched(undefined, { tool_response: { isAsync: true } }));
  assert.equal(fs.existsSync(p.dir), false);
});

test('the state directory ignores itself and an existing .gitignore is kept', () => {
  const p = project();
  p.run(launched());
  assert.equal(fs.readFileSync(path.join(p.dir, '.gitignore'), 'utf8'), '*\n');
  fs.writeFileSync(path.join(p.dir, '.gitignore'), 'mine\n');
  p.run(launched(OTHER));
  assert.equal(fs.readFileSync(path.join(p.dir, '.gitignore'), 'utf8'), 'mine\n');
});

test('a broken state line is skipped, not fatal', () => {
  const p = project();
  p.run(launched());
  fs.appendFileSync(p.stateFile, '{half');
  assert.equal(p.run(stop()).block, true);
});

test('--max-wait-minutes takes a positive integer, else the default', () => {
  assert.equal(maxWaitFromArgs(['--max-wait-minutes=15']), 15);
  for (const a of [[], ['--max-wait-minutes=0'], ['--max-wait-minutes=x'], ['--max-wait-minutes=']]) {
    assert.equal(maxWaitFromArgs(a), 240, a.join());
  }
});

// ---------- as a process ----------------------------------------------------
function runScript(projectDir, input, args = []) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: projectDir });
  return spawnSync(process.execPath, [SCRIPT, ...args], { input, env, encoding: 'utf8' });
}

test('as a process: records, then prints the block decision and exits 0', () => {
  const projectDir = mkTmpDir('concertino-yield-');
  const first = runScript(projectDir, JSON.stringify(launched()));
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout, '');
  const r = runScript(projectDir, JSON.stringify(stop()), ['--max-wait-minutes=240']);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  assert.ok(out.reason.includes(CHILD));
});

test('as a process: unreadable input and an internal error exit 0 without blocking', () => {
  const projectDir = mkTmpDir('concertino-yield-');
  const bad = runScript(projectDir, 'not json');
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /yield-guard: failed/);
  // The state path cannot be created under a plain file.
  const file = path.join(projectDir, 'plain');
  fs.writeFileSync(file, '');
  const err = runScript(file, JSON.stringify(launched()));
  assert.equal(err.status, 0);
  assert.equal(err.stdout, '');
  assert.match(err.stderr, /yield-guard: failed/);
});
