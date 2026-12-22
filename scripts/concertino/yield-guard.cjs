#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/yield-guard.cjs (the next sync overwrites local edits)
'use strict';
// CON-146: the yield guard, a Claude Code hook that stops an orchestrator
// sub-agent from ending its turn while an agent it launched or resumed in the
// background is still running. Such a turn is never resumed: the child's result
// goes to the root session and the run stalls. See docs/yield-guard.md.
//
// One program, two hook events (it switches on hook_event_name):
//   PostToolUse (Agent|SendMessage)  records the child this orchestrator started
//   SubagentStop                     blocks while one of those is still running
//
// Fail open: unreadable input, a payload without the fields it needs, or any
// error exits 0 and blocks nothing. A defect here must not wedge a run.
//
// Run as a program: reads the hook payload on stdin, and to block prints
// {"decision":"block","reason":...} and exits 0. Also exports
// evaluate(payload, opts) for the tests.
//
// Plain `.cjs` with no dependencies, so a consuming repo with "type": "module"
// cannot break it.

const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_WAIT_MINUTES = 240;
// The role, optionally namespaced by a plugin: <plugin>:concertino-orchestrator.
const ORCHESTRATOR_RE = /^(?:[^:]+:)?concertino-orchestrator$/;
// Ids become a file name, so nothing but these characters is accepted.
const ID_RE = /^[A-Za-z0-9_-]+$/;
const STATE_DIR = ['.concertino', 'yield-guard'];

const ALLOW = Object.freeze({ block: false });

function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
const isId = (v) => typeof v === 'string' && ID_RE.test(v);

function note(text) { process.stderr.write('yield-guard: ' + text + '\n'); }

function stateDir(projectDir) { return path.join(projectDir, ...STATE_DIR); }

function stateFile(projectDir, payload) {
  return path.join(stateDir(projectDir), payload.session_id + '--' + payload.agent_id + '.jsonl');
}

// A project that tracks its rendered output need not ignore all of
// .concertino/, so the directory ignores itself.
function ensureStateDir(projectDir) {
  const dir = stateDir(projectDir);
  fs.mkdirSync(dir, { recursive: true });
  try { fs.writeFileSync(path.join(dir, '.gitignore'), '*\n', { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return dir;
}

// The child a tool call started or resumed in the background, or null. A
// blocking Agent call answers without isAsync: the parent cannot yield past it.
function startedChild(payload) {
  const r = payload.tool_response;
  if (!isObject(r)) return null;
  if (payload.tool_name === 'Agent' && r.isAsync === true) return r.agentId;
  if (payload.tool_name === 'SendMessage') return r.resumedAgentId;
  return null;
}

function record(payload, opts) {
  const child = startedChild(payload);
  if (!isId(child)) return ALLOW;
  ensureStateDir(opts.projectDir);
  // Appended, never rewritten: parallel tool calls cannot lose each other's line.
  fs.appendFileSync(stateFile(opts.projectDir, payload), JSON.stringify({ t: opts.now, id: child }) + '\n');
  return ALLOW;
}

// id -> time of its latest launch or resume. A broken line is skipped.
function latestRecords(file) {
  const latest = new Map();
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return latest; throw e; }
  for (const line of text.split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (isObject(e) && isId(e.id) && Number.isFinite(e.t)) latest.set(e.id, Math.max(e.t, latest.get(e.id) || 0));
  }
  return latest;
}

// So a person can see the guard acted. Never changes the decision.
function logDecision(opts, payload, decision, children) {
  try {
    const dir = ensureStateDir(opts.projectDir);
    fs.appendFileSync(path.join(dir, 'decisions.log'), JSON.stringify({
      time: new Date(opts.now).toISOString(), decision, agent_id: payload.agent_id, children,
    }) + '\n');
  } catch (e) { note('could not write decisions.log: ' + e.message); }
}

function blockReason(ids) {
  return 'Yield guard: do not end your turn. Still running, launched or resumed by you: ' + ids.join(', ') + '. '
    + 'If you end your turn now you will not be woken again: the result is delivered elsewhere, you lose it, and the run stalls. '
    + 'Run the Bash command `sleep 540` in the foreground (not in the background), with the Bash timeout set to 600000, '
    + 'and only then try to finish. The result reaches you as a notification after a tool call. '
    + 'If you are blocked again, do the same again.';
}

function judgeStop(payload, opts) {
  if (!Array.isArray(payload.background_tasks)) {
    note('the SubagentStop payload has no background_tasks (older Claude Code?), so this stop is not checked');
    return ALLOW;
  }
  const file = stateFile(opts.projectDir, payload);
  const latest = latestRecords(file);
  if (!latest.size) return ALLOW;
  // background_tasks is session-wide: only the ids this agent recorded count.
  const running = payload.background_tasks
    .filter((b) => isObject(b) && b.status === 'running' && latest.has(b.id))
    .map((b) => b.id);
  if (!running.length) {
    fs.rmSync(file, { force: true });
    return ALLOW;
  }
  const limit = opts.maxWaitMinutes * 60000;
  const blocking = running.filter((id) => opts.now - latest.get(id) <= limit);
  if (!blocking.length) {
    logDecision(opts, payload, 'give-up', running);
    return ALLOW;
  }
  logDecision(opts, payload, 'block', blocking);
  return { block: true, reason: blockReason(blocking) };
}

// The decision for one hook payload. opts: { projectDir, maxWaitMinutes, now }.
function evaluate(payload, opts) {
  if (!isObject(payload) || typeof payload.agent_type !== 'string' || !ORCHESTRATOR_RE.test(payload.agent_type)) return ALLOW;
  if (!isId(payload.session_id) || !isId(payload.agent_id)) return ALLOW;
  if (!opts || !opts.projectDir) {
    note('CLAUDE_PROJECT_DIR is not set, so nothing is checked');
    return ALLOW;
  }
  const o = {
    projectDir: opts.projectDir,
    maxWaitMinutes: opts.maxWaitMinutes || DEFAULT_MAX_WAIT_MINUTES,
    now: opts.now === undefined ? Date.now() : opts.now,
  };
  if (payload.hook_event_name === 'PostToolUse') return record(payload, o);
  if (payload.hook_event_name === 'SubagentStop') return judgeStop(payload, o);
  return ALLOW;
}

function maxWaitFromArgs(argv) {
  for (const a of argv) {
    const m = /^--max-wait-minutes=([1-9][0-9]*)$/.exec(a);
    if (m) return Number(m[1]);
  }
  return DEFAULT_MAX_WAIT_MINUTES;
}

function main() {
  try {
    const payload = JSON.parse(fs.readFileSync(0, 'utf8'));
    const verdict = evaluate(payload, {
      projectDir: process.env.CLAUDE_PROJECT_DIR,
      maxWaitMinutes: maxWaitFromArgs(process.argv.slice(2)),
    });
    if (verdict.block) process.stdout.write(JSON.stringify({ decision: 'block', reason: verdict.reason }) + '\n');
  } catch (e) {
    note('failed, so nothing is blocked: ' + (e && e.message));
  }
}

if (require.main === module) main();

module.exports = { evaluate, maxWaitFromArgs, blockReason, DEFAULT_MAX_WAIT_MINUTES };
