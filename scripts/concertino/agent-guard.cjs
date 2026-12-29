#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/agent-guard.cjs (the next sync overwrites local edits)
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
const { judgeShell, fallbackText, ENV_ROUTE, SETTINGS_ROUTE, GLOB_ROUTE, PROC_ROUTE } = require('./lib/guard-shell.cjs');
const { braceExpand } = require('./lib/shell-words.cjs');
const F = require('./lib/follow-up-rules.cjs');
const L = require('./lib/linear-tools.cjs');

const PARK = 'Park this step and report it to your caller. Do not retry it in another shape, with another tool, or through another agent.';

// The rules whose refusal names a route (env-keys, git grep, Write/Edit, a config endpoint, the right labels).
// The two filing rules name one only in some refusals, which say so with `route`.
const ROUTED = new Set(['env-file-read', 'proc-environ', 'env-dump', 'in-place-edit']);

function refuse(rule, name, detail) { return { allow: false, rule, name, detail }; }
// A refusal that names the right way to do it (the labels to send): only these say "not a retry".
const withRoute = (r) => Object.assign(r, { route: true });
function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

// The text written to stderr. It names the rule and the matched name, never the whole command.
function refusalText(r) {
  const lines = ['Agent guard refused this call.', 'Rule: ' + r.rule];
  if (r.name) lines.push('Matched: ' + r.name);
  if (r.detail) lines.push(r.detail);
  if (ROUTED.has(r.rule) || r.route) lines.push('Using that route is not a retry.');
  lines.push(PARK);
  return lines.join('\n') + '\n';
}

const settingsRefusal = () => refuse('env-file-read', P.SETTINGS_LABEL, SETTINGS_ROUTE);

// A path from a Read or Grep call: judged by its name, and by the name of the
// file it resolves to, so a symlink under another name is caught.
function judgePath(given, cwd) {
  const p = P.homed(given);
  if (P.procEnviron(p)) return refuse('proc-environ', 'environ', PROC_ROUTE);
  const seg = P.lastSegment(p);
  if (P.isProtectedName(seg)) return refuse('env-file-read', seg, ENV_ROUTE); // guard-mutation:env-file-read-tool
  if (P.isSettingsFile(p, cwd)) return settingsRefusal(); // guard-mutation:settings-read
  let real = null;
  try { real = fs.realpathSync(path.resolve(cwd, p)); } catch { real = null; }
  if (real && P.isProtectedName(P.lastSegment(real))) return refuse('env-file-read', P.lastSegment(real), ENV_ROUTE); // guard-mutation:symlink-target
  if (real && P.isSettingsFile(real, '/')) return settingsRefusal(); // guard-mutation:settings-read-target
  return null;
}

// CON-315: a Grep reads the settings file when its target is a .claude directory
// that holds it, or when a positive glob (which overrides ignore rules) can match
// it anywhere below the target. A negated glob after it leaves it out.
function judgeSearch(target, glob, cwd) {
  const globs = P.splitGlob(typeof glob === 'string' ? glob : '').map((p) => (p.startsWith('!') ? { g: p.slice(1), neg: true } : { g: p, neg: false }));
  if (P.searchesSettings(P.homed(target), cwd, globs, true)) return refuse('env-file-read', P.SETTINGS_LABEL, SETTINGS_ROUTE + ' ' + GLOB_ROUTE); // guard-mutation:settings-dir-tool
  return null;
}

function judgeGlob(glob, base) {
  // Split as the tool does; braces are expanded first: "*.{env,js}" is two globs.
  let parts = [glob];
  if (glob) parts = P.splitGlob(glob); // guard-mutation:grep-split
  for (const alt of parts.filter((p) => !p.startsWith('!')).flatMap(braceExpand)) {
    const seg = P.lastSegment(alt);
    const name = P.isProtectedName(seg) ? seg : (P.hasGlob(seg) && P.wordGlobMatchesProtected(seg) ? seg : null);
    if (name) return refuse('env-file-read', name, ENV_ROUTE);
    if (P.namesSettings(alt, base)) return settingsRefusal(); // guard-mutation:settings-glob
  }
  return null;
}

// ---------- CON-295: the follow-up filing rules ------------------------------------
// They run only when a follow-up policy file is rendered beside this script. The
// refusal names the labels to send; docs/agent-guard.md lists what this does not catch.
const present = (v) => v !== undefined && v !== null && v !== '';
const isNames = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const quoted = (labels) => labels.map((l) => JSON.stringify(l)).join(', ');

function judgeUpdate(input, policy) {
  if (input.removeLabels === undefined || input.removeLabels === null) return null;
  if (!isNames(input.removeLabels)) return refuse('parked-label-removal', null, 'removeLabels is not a list of strings, so the call cannot be judged.');
  if (input.removeLabels.some((l) => l === policy.parkedLabel || F.nearMiss(l, [policy.parkedLabel]))) return refuse('parked-label-removal', policy.parkedLabel, 'Only the owner takes the label "' + policy.parkedLabel + '" off a ticket, in the tracker.'); // guard-mutation:parked-removal
  return null;
}

function judgeCreate(input, policy) {
  const lists = [input.labels, input.addLabels].filter((v) => v !== undefined && v !== null);
  if (!lists.every(isNames)) return refuse('follow-up-filing', null, 'The labels of this call are not a list of strings, so it cannot be judged.');
  const priority = input.priority === undefined || input.priority === null ? 'none' : F.priorityWord(input.priority);
  return judgeFollowUp(input, policy, [].concat(...lists), { unnamed: false, parent: ['parentId', input.parentId], priority });
}

// The follow-up rules, on what a create call was read to say.
function judgeFollowUp(input, policy, labels, call) {
  const own = [policy.followUpLabel, policy.parkedLabel];
  const named = labels.some((l) => own.includes(l) || F.nearMiss(l, own));
  const described = typeof input.description === 'string' && F.ORIGIN_NEEDLE.test(input.description);
  // CON-324: before the detection below, because an id may be a policy label.
  if (call.unnamed) return withRoute(refuse('follow-up-filing', 'labels', 'A label given by id cannot be compared with the policy labels. Send the labels by name, as [{"name": "<label>"}].')); // guard-mutation:follow-up-label-ids
  if (!named && !described) return null; // guard-mutation:follow-up-detect
  const misses = F.nearMisses(policy, labels);
  if (misses.length) return withRoute(refuse('follow-up-filing', misses[0].given, 'Label names match exactly: case and white space around a name count. ' + misses.map((m) => '"' + m.given + '" is spelled "' + m.right + '"').join('; ') + '.')); // guard-mutation:follow-up-case
  const [parentField, parent] = call.parent;
  if (present(parent)) return withRoute(refuse('follow-up-filing', parentField, 'A follow-up is a standalone ticket and has no parent. Remove ' + parentField + '; the filer picks the project by the placement ladder of the project.')); // guard-mutation:follow-up-parent
  const priority = call.priority;
  if (priority === null) return withRoute(refuse('follow-up-filing', 'priority', 'The priority is not one of 0 to 4 (or none, low, medium, high, urgent), so the labels cannot be worked out.'));
  const want = F.labelsFor(policy, priority, labels).labels;
  const have = own.filter((l) => labels.includes(l));
  if (want.length !== have.length || want.some((l) => !have.includes(l))) return withRoute(refuse('follow-up-filing', quoted(have) || 'no policy label', 'For priority "' + priority + '" send the policy labels ' + quoted(want) + ' and no parent. Keep your other labels. Set the same priority on the ticket.')); // guard-mutation:follow-up-labels
  return null;
}

// ---------- CON-324: the call shapes of the renamed tools ----------------------------
// A label is {name} or {id}. An id cannot be compared with a policy label.
const isRef = (x) => isObject(x) && (typeof x.name === 'string' || typeof x.id === 'string');
const byName = (x) => x.id === undefined && typeof x.name === 'string';

// {type:"add"|"remove", labels:[{name}|{id}]} or {type, ids:[...]}, for one issue or many.
function judgeLabelOps(input, policy) {
  if (input.labels === undefined || input.labels === null) return null;
  const unread = (detail) => withRoute(refuse('parked-label-removal', null, detail + ' Add and remove labels by name, as labels: [{"type": "add" or "remove", "labels": [{"name": "<label>"}]}].'));
  if (!Array.isArray(input.labels)) return unread('labels is not a list of label operations, so the call cannot be judged.');
  for (const op of input.labels) {
    if (!isObject(op) || (op.type !== 'add' && op.type !== 'remove')) return unread('A label operation is neither "add" nor "remove", so the call cannot be judged.'); // guard-mutation:label-op-type
    if (op.type === 'add') continue;
    if (op.ids !== undefined || !Array.isArray(op.labels) || !op.labels.every((x) => isRef(x) && byName(x))) return unread('This remove operation does not name its labels, so the call cannot be judged.'); // guard-mutation:remove-by-id
    if (op.labels.some((x) => x.name === policy.parkedLabel || F.nearMiss(x.name, [policy.parkedLabel]))) return refuse('parked-label-removal', policy.parkedLabel, 'Only the owner takes the label "' + policy.parkedLabel + '" off a ticket, in the tracker.'); // guard-mutation:parked-removal-op
  }
  return null;
}

// The priority word of the create call: 0 to 4, {value} or {type}. null is unreadable.
function createPriority(given) {
  if (given === undefined || given === null) return 'none';
  if (!isObject(given)) return F.priorityWord(given);
  if (given.value !== undefined) return F.priorityWord(given.value);
  if (typeof given.type !== 'string') return null;
  return F.priorityWord(given.type === 'No priority' ? 'none' : given.type.toLowerCase());
}

function judgeNewIssue(input, policy) {
  const given = input.labels === undefined || input.labels === null ? [] : input.labels;
  if (!Array.isArray(given) || !given.every(isRef)) return refuse('follow-up-filing', null, 'The labels of this call are not a list of {"name"} or {"id"}, so it cannot be judged.');
  const names = given.filter((x) => typeof x.name === 'string').map((x) => x.name);
  return judgeFollowUp(input, policy, names, {
    unnamed: !given.every(byName),
    parent: ['parent', input.parent],
    priority: createPriority(input.priority),
  });
}

function judgeFiling(tool, input, opts) {
  const loaded = F.loadPolicy(opts.scriptDir || __dirname);
  if (loaded.state !== 'on') return loaded.state === 'off' ? null : refuse('follow-up-filing', null, 'The follow-up policy is wired but cannot be read (' + loaded.reason + '), so a ticket-filing call cannot be judged. Run `concertino sync`.'); // guard-mutation:policy-state
  if (tool === L.TOOLS.create) return judgeNewIssue(input, loaded.policy);
  if (tool !== 'save_issue') return judgeLabelOps(input, loaded.policy);
  return present(input.id) ? judgeUpdate(input, loaded.policy) : judgeCreate(input, loaded.policy);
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
    const target = typeof input.path === 'string' ? input.path : '.';
    if (typeof input.glob === 'string') { const r = judgeGlob(input.glob, path.resolve(cwd, P.homed(target))); if (r) return r; }
    const d = judgeSearch(target, input.glob, cwd);
    if (d) return d;
    return { allow: true };
  }
  const filing = L.filingTool(tool);
  if (filing) return judgeFiling(filing, input, opts) || { allow: true };
  return { allow: true };
}

function evaluate(payload, opts) {
  const o = Object.assign({ refuseInPlaceEdits: false }, opts || {});
  try {
    return evaluateInner(payload, o);
  } catch {
    return refuse('guard-error', null, 'The agent guard failed while judging this call, and a call it cannot judge is refused. If this repeats, report it. A project can turn the guard off with agentGuard.enabled set to false in concertino.config.json.');
  }
}

function main() {
  const args = process.argv.slice(2);
  const flag = args.find((a) => a.startsWith('--in-place-edits='));
  const opts = { refuseInPlaceEdits: flag === '--in-place-edits=refuse' };
  let payload;
  try { payload = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { payload = undefined; }
  const r = evaluate(payload, opts);
  if (r.allow) process.exit(0);
  process.stderr.write(refusalText(r));
  process.exit(2);
}

if (require.main === module) main();

module.exports = { evaluate, refusalText, fallbackText };
