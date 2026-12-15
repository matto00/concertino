#!/usr/bin/env node
'use strict';
// CON-261: the agent guard, a PreToolUse hook.
//
// It refuses calls that would read an env file (.env, .env.*, .concertino.env,
// except *.example), read a process environment, print the whole environment,
// or, for the executor and evaluator, rewrite a file in place from the shell.
//
// This is a guardrail against careless reads, not a sandbox. docs/agent-guard.md
// lists what it cannot catch.
//
// Run as a program: reads the hook payload on stdin, exits 0 to allow and 2 to
// refuse with the reason on stderr. Also exports evaluate(payload, opts) for the
// tests and for anything that wants the verdict without a process.
//
// It never opens a file it judges. It lists directory names and resolves
// symlinks, and that is all.
//
// Plain `.cjs` with no dependencies, so a consuming repo with "type": "module"
// cannot break it.

const fs = require('fs');
const path = require('path');
const P = require('./lib/guard-paths.cjs');
const { judgeShell, fallbackText, ENV_ROUTE, PROC_ROUTE } = require('./lib/guard-shell.cjs');
const { braceExpand } = require('./lib/shell-words.cjs');

const PARK = 'Park this step and report it to your caller. Do not retry it in another shape, with another tool, or through another agent.';

// The rules whose refusal names a route (env-keys, git grep, Write/Edit, a config endpoint).
const ROUTED = new Set(['env-file-read', 'proc-environ', 'env-dump', 'in-place-edit']);

function refuse(rule, name, detail) { return { allow: false, rule, name, detail }; }
function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

// The text written to stderr. It names the rule and the matched name, never the whole command.
function refusalText(r) {
  const lines = ['Agent guard refused this call.', 'Rule: ' + r.rule];
  if (r.name) lines.push('Matched: ' + r.name);
  if (r.detail) lines.push(r.detail);
  if (ROUTED.has(r.rule)) lines.push('Using that route is not a retry.');
  lines.push(PARK);
  return lines.join('\n') + '\n';
}

// A path from a Read or Grep call: judged by its name, and by the name of the
// file it resolves to, so a symlink under another name is caught.
function judgePath(p, cwd) {
  if (P.procEnviron(p)) return refuse('proc-environ', 'environ', PROC_ROUTE);
  const seg = P.lastSegment(p);
  if (P.isProtectedName(seg)) return refuse('env-file-read', seg, ENV_ROUTE); // guard-mutation:env-file-read-tool
  let real = null;
  try { real = fs.realpathSync(path.resolve(cwd, p)); } catch (_) { real = null; }
  if (real && P.isProtectedName(P.lastSegment(real))) return refuse('env-file-read', P.lastSegment(real), ENV_ROUTE); // guard-mutation:symlink-target
  return null;
}

function judgeGlob(g) {
  if (g.startsWith('!')) return null;
  // Braces are expanded first: "*.{env,js}" is two globs.
  for (const alt of braceExpand(g)) {
    const seg = P.lastSegment(alt);
    const name = P.isProtectedName(seg) ? seg : (P.hasGlob(seg) && P.wordGlobMatchesProtected(seg) ? seg : null);
    if (name) return refuse('env-file-read', name, ENV_ROUTE);
  }
  return null;
}

function evaluateInner(payload, opts) {
  if (!isObject(payload) || typeof payload.tool_name !== 'string') return refuse('bad-payload', null, 'The hook payload is not an object with a string tool_name, so the call cannot be judged.'); // guard-mutation:failure-path
  const input = isObject(payload.tool_input) ? payload.tool_input : {};
  const cwd = typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : process.cwd();
  const ctx = { cwd, opts, agentType: typeof payload.agent_type === 'string' ? payload.agent_type : '' };
  const tool = payload.tool_name;

  if (tool === 'Bash' || tool === 'Monitor') {
    if (tool === 'Monitor' && input.command === undefined) return { allow: true };
    if (typeof input.command !== 'string') return refuse('bad-payload', null, 'The ' + tool + ' call has no command string, so it cannot be judged.');
    return judgeShell(input.command, ctx) || { allow: true };
  }
  if (tool === 'Read') {
    const key = ['file_path', 'path', 'filePath'].find((k) => input[k] !== undefined);
    if (key === undefined || typeof input[key] !== 'string') return refuse('bad-payload', null, 'The Read call has no path string, so it cannot be judged.');
    return judgePath(input[key], cwd) || { allow: true };
  }
  if (tool === 'Grep') {
    if (typeof input.path === 'string') { const r = judgePath(input.path, cwd); if (r) return r; }
    if (typeof input.glob === 'string') { const r = judgeGlob(input.glob); if (r) return r; }
    return { allow: true };
  }
  return { allow: true };
}

function evaluate(payload, opts) {
  const o = Object.assign({ refuseInPlaceEdits: false }, opts || {});
  try {
    return evaluateInner(payload, o);
  } catch (e) {
    return refuse('guard-error', null, 'The agent guard failed while judging this call, and a call it cannot judge is refused. If this repeats, report it. A project can turn the guard off with agentGuard.enabled set to false in concertino.config.json.');
  }
}

function main() {
  const args = process.argv.slice(2);
  const flag = args.find((a) => a.startsWith('--in-place-edits='));
  const opts = { refuseInPlaceEdits: flag === '--in-place-edits=refuse' };
  let payload;
  try { payload = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (_) { payload = undefined; }
  const r = evaluate(payload, opts);
  if (r.allow) process.exit(0);
  process.stderr.write(refusalText(r));
  process.exit(2);
}

if (require.main === module) main();

module.exports = { evaluate, refusalText, fallbackText };
