'use strict';

// `.claude/settings.json`, the one file four features merge into:
//   - agentMerge:   the permission grant the auditor's merge needs (CON-88)
//   - costTracking: SessionEnd and SubagentStop hooks (track-per-run-cost-spend)
//   - agentGuard:   the PreToolUse guard (CON-261)
//   - yieldGuard:   PostToolUse and SubagentStop hooks (CON-146)
//
// Each feature edits the same parsed object, so the file is read once, written
// once, and `diff` computes exactly what `sync` will write (planClaudeSettings).
// Every other key and entry survives. A file that is not a JSON object is left
// untouched and reported, not replaced.

const path = require('path');
const { agentMergePermissionRules, MERGE_SCRIPT_RULE, STACK_SCRIPT_RULE } = require('../config');
const { read, exists } = require('./shared');
const G = require('./agent-guard');
const Y = require('./yield-guard');

// Reads and parses `<out>/.claude/settings.json`, degrading to `{}` on a missing
// or malformed file. Kept for callers that only want a best-effort view; the
// planner below does not use it, because it must tell "malformed" from "absent".
function readSettingsJson(settingsPath) {
  let settings = {};
  if (exists(settingsPath)) {
    try { settings = JSON.parse(read(settingsPath)); } catch (_) { settings = {}; }
  }
  return (settings == null || typeof settings !== 'object') ? {} : settings;
}

// CON-88: when agentMerge.enabled is true, additively merges the Claude Code
// permission grant it requires into `permissions.allow` — the one place Claude
// Code's auto-mode permission classifier actually reads. Pure mutate-and-return.
// Never removes a rule a previous sync added (append-only; see
// agentMergePermissionRules()'s own header comment in lib/config.js).
//
// CON-236: the one exception is the merge script rule. With agent-merge off,
// exactly that string is removed from `permissions.allow` and nothing else:
// the two older rules stay, since an owner may have written them by hand. No
// file or structure is created for it, and a `permissions` or `allow` of the
// wrong type is left as it is. A repo that turns agent-merge on only per run
// keeps its rule in `.claude/settings.local.json`, which sync never writes.
// CON-323: the stack merge rule follows the same way, on only with
// agentMerge.stacks too.
function dropRule(settings, unwanted) {
  const perms = settings.permissions;
  if (perms && typeof perms === 'object' && !Array.isArray(perms) && Array.isArray(perms.allow) && perms.allow.includes(unwanted)) {
    perms.allow = perms.allow.filter((rule) => rule !== unwanted);
  }
}

function applyAgentMergeSettings(c, settings) {
  if (!c.agentMerge || !c.agentMerge.enabled) {
    dropRule(settings, MERGE_SCRIPT_RULE);
    dropRule(settings, STACK_SCRIPT_RULE);
    return settings;
  }
  const stacks = c.agentMerge.stacks === true;
  if (!stacks) dropRule(settings, STACK_SCRIPT_RULE);
  settings.permissions = (settings.permissions && typeof settings.permissions === 'object') ? settings.permissions : {};
  const existingAllow = Array.isArray(settings.permissions.allow) ? settings.permissions.allow : [];
  const allow = existingAllow.slice();
  for (const rule of agentMergePermissionRules().concat(stacks ? [STACK_SCRIPT_RULE] : [])) {
    if (!allow.includes(rule)) allow.push(rule);
  }
  settings.permissions.allow = allow;
  return settings;
}

// track-per-run-cost-spend, design.md Decision 3: when `costTracking.enabled`
// is true, additively appends the SAME `report-cost.sh` hook entry into BOTH
// `settings.hooks.SessionEnd` AND `settings.hooks.SubagentStop` (SessionEnd
// alone only ever reports the orchestrator role; every other role's cost is
// observable only via SubagentStop). Append-only, like the grant above.
function applyCostHookSettings(c, settings) {
  if (!c.costTracking || !c.costTracking.enabled) return settings;
  settings.hooks = (settings.hooks && typeof settings.hooks === 'object') ? settings.hooks : {};

  const hookEntry = { matcher: '', hooks: [{ type: 'command', command: 'scripts/concertino/report-cost.sh' }] };
  const hasReportCostEntry = (arr) => arr.some((entry) =>
    entry && Array.isArray(entry.hooks) &&
    entry.hooks.some((h) => h && h.command === 'scripts/concertino/report-cost.sh'));

  for (const eventName of ['SessionEnd', 'SubagentStop']) {
    const existing = Array.isArray(settings.hooks[eventName]) ? settings.hooks[eventName] : [];
    settings.hooks[eventName] = hasReportCostEntry(existing) ? existing : existing.concat([hookEntry]);
  }
  return settings;
}

function settingsPathOf(out) { return path.join(out, '.claude', 'settings.json'); }

// What sync would do to settings.json:
//   { kind: 'skip' }                  nothing to do, touch nothing
//   { kind: 'malformed', path, reason }  leave it, report it
//   { kind: 'write', path, text }     write this text
//   { kind: 'same', path, text }      bytes stay, but record the path as rendered
//
// `only` limits the plan to some features ('merge', 'cost', 'guard', 'yield'); the
// default is all four. mergeAgentMergeSettings and mergeCostHookSettings below use it
// to keep their one-feature behavior for callers that want just that.
// agentMerge adds to permissions.allow, so a permissions value of the wrong type
// would lose the user's value or drop the grant. Report it instead.
function validatePermissions(obj) {
  if (obj.permissions === undefined) return null;
  if (obj.permissions === null || typeof obj.permissions !== 'object' || Array.isArray(obj.permissions)) return 'has a "permissions" value that is not an object';
  if (obj.permissions.allow !== undefined && !Array.isArray(obj.permissions.allow)) return 'has permissions.allow that is not an array';
  return null;
}

function planClaudeSettings(c, out, only) {
  const use = (f) => !only || only.includes(f);
  const p = settingsPathOf(out);
  const guard = G.guardSettings(c);
  const yg = Y.yieldSettings(c);
  const anyOn = !!((use('merge') && c.agentMerge && c.agentMerge.enabled) || (use('cost') && c.costTracking && c.costTracking.enabled) || (use('guard') && guard.enabled) || (use('yield') && yg.enabled));
  const existing = exists(p) ? read(p) : null;
  const parsed = G.parseJsonObject(existing);
  const mergeOn = use('merge') && c.agentMerge && c.agentMerge.enabled;
  const problem = parsed.error || (parsed.obj && (G.validateHooks(parsed.obj) || (mergeOn ? validatePermissions(parsed.obj) : null)));
  if (problem) {
    if (!anyOn) return { kind: 'skip', path: p };
    return { kind: 'malformed', path: p, reason: problem };
  }
  const before = JSON.stringify(parsed.obj);
  if (use('merge')) applyAgentMergeSettings(c, parsed.obj);
  if (use('cost')) applyCostHookSettings(c, parsed.obj);
  if (use('guard')) G.applyGuardToObject(parsed.obj, guard, 'claude');
  if (use('yield')) Y.applyYieldToObject(parsed.obj, yg);
  if (JSON.stringify(parsed.obj) === before) {
    return anyOn && existing !== null ? { kind: 'same', path: p, text: existing } : { kind: 'skip', path: p };
  }
  return { kind: 'write', path: p, text: G.serialize(parsed.obj, parsed.indent, parsed.trailingNewline) };
}

function renderClaudeSettings(c, out, dry) {
  G.applyPlan(planClaudeSettings(c, out), dry);
}

// One-feature writers, kept for callers (and tests) that want only that merge.
// Like the full render they leave a malformed file alone and say so.
function mergeAgentMergeSettings(c, out, dry) { G.applyPlan(planClaudeSettings(c, out, ['merge']), dry); }
function mergeCostHookSettings(c, out, dry) { G.applyPlan(planClaudeSettings(c, out, ['cost']), dry); }

module.exports = {
  readSettingsJson, applyAgentMergeSettings, applyCostHookSettings,
  planClaudeSettings, renderClaudeSettings, settingsPathOf,
  mergeAgentMergeSettings, mergeCostHookSettings,
};
