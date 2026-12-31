'use strict';

// CON-261: wiring the agent guard into Claude Code.
//
// The guard script (core/scripts/agent-guard.cjs) reaches a project through
// copyAssets like every other script. This module wires it in as a PreToolUse
// entry in .claude/settings.json.
//
// The merge never overwrites. It keeps every other event, group and handler,
// updates its own handler in place, collapses duplicates of it, and removes only
// what it added. A file it cannot understand is left untouched and reported
// (see noteProblem), so a default-on feature never destroys a project's file.
// The merge functions here are pure (text in, text out) so `sync` and `diff`
// share them and cannot disagree.

const fs = require('fs');
const path = require('path');
const { exists, read, write, noteRendered, green, dim, yellow } = require('./shared');
const { filingWanted } = require('./follow-up');
const linearTools = require('../../core/scripts/lib/linear-tools.cjs');

const GUARD_MARK = 'scripts/concertino/agent-guard.cjs';
const CLAUDE_MATCHER = 'Bash|Monitor|Read|Grep';
// CON-295: added to the matcher only when the follow-up policy is set and the provider is Linear.
// CON-324: the filing calls are matched by a regular expression, anchored because
// Claude Code searches for it anywhere in the tool name.
const claudeMatcher = (opts) => (opts.filing ? '^(' + CLAUDE_MATCHER + ')$|^' + linearTools.FILING_MATCHER_SOURCE + '$' : CLAUDE_MATCHER);

// ---------- config ----------------------------------------------------------------
function guardSettings(c) {
  const g = (c && c.agentGuard) || {};
  const enabled = g.enabled !== false;
  return { enabled, refuseInPlaceEdits: g.refuseInPlaceEdits !== false, filing: enabled && filingWanted(c) };
}

// ---------- problems: files sync would not touch ------------------------------------
const problems = [];
function noteProblem(file, reason) {
  const msg = file + ' ' + reason + '. It was left untouched. Fix it by hand, then run `concertino sync` again.';
  if (!problems.includes(msg)) {
    problems.push(msg);
    console.error('  ' + yellow('warning:') + ' ' + msg);
  }
}
function takeProblems() { return problems.splice(0, problems.length); }

// ---------- JSON files ---------------------------------------------------------------
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

// Parses a settings-style file. Returns { obj, indent } or { error }.
function parseJsonObject(text) {
  if (text == null) return { obj: {}, indent: '  ', trailingNewline: true, fresh: true };
  let obj;
  try { obj = JSON.parse(text); } catch (_) { return { error: 'is not valid JSON' }; }
  if (!isPlainObject(obj)) return { error: 'is not a JSON object' };
  const m = /^([ \t]+)"/m.exec(text);
  return { obj, indent: m ? m[1] : '  ', trailingNewline: text.endsWith('\n') };
}

function serialize(obj, indent, trailingNewline) {
  return JSON.stringify(obj, null, indent) + (trailingNewline ? '\n' : '');
}

function validateHooks(obj) {
  if (obj.hooks === undefined) return null;
  if (!isPlainObject(obj.hooks)) return 'has a "hooks" value that is not an object';
  for (const ev of Object.keys(obj.hooks)) {
    const groups = obj.hooks[ev];
    if (!Array.isArray(groups)) return 'has hooks.' + ev + ' that is not an array';
    for (const g of groups) {
      if (!isPlainObject(g)) return 'has an entry in hooks.' + ev + ' that is not an object';
      if (g.hooks !== undefined && !Array.isArray(g.hooks)) return 'has a hooks.' + ev + ' group whose "hooks" is not an array';
    }
  }
  return null;
}

const isOurs = (h) => isPlainObject(h) && typeof h.command === 'string' && h.command.includes(GUARD_MARK);

function claudeCommand(refuse) {
  return 'node "$CLAUDE_PROJECT_DIR"/' + GUARD_MARK + ' --in-place-edits=' + (refuse ? 'refuse' : 'allow');
}

// Adds or updates one handler of a feature (`ours` recognises it) under `event`,
// in place. No matcher means the group has none. Also used by yield-guard.js.
function setHandler(obj, event, ours, matcher, handler) {
  obj.hooks = obj.hooks === undefined ? {} : obj.hooks;
  const groups = Array.isArray(obj.hooks[event]) ? obj.hooks[event] : (obj.hooks[event] = []);
  const spots = [];
  groups.forEach((g, gi) => (g.hooks || []).forEach((h, hi) => { if (ours(h)) spots.push([gi, hi]); }));
  const own = matcher === undefined ? {} : { matcher };
  if (!spots.length) { groups.push(Object.assign(own, { hooks: [handler] })); return; }
  const [gi0, hi0] = spots[0];
  const keep = groups[gi0].hooks[hi0];
  Object.assign(keep, handler);
  for (const k of Object.keys(keep)) if (!(k in handler)) delete keep[k]; // our own handler: no stray keys
  // Remove the duplicates, last first so indexes stay valid.
  for (let s = spots.length - 1; s >= 1; s--) {
    const [gi, hi] = spots[s];
    groups[gi].hooks.splice(hi, 1);
    if (groups[gi].hooks.length === 0) groups.splice(gi, 1);
  }
  // Alone in its group: the matcher is ours. In a shared group it belongs to the project.
  const home = groups.find((g) => (g.hooks || []).includes(keep));
  if (home.hooks.length !== 1) return;
  if (matcher === undefined) delete home.matcher;
  else home.matcher = matcher;
}

// Removes every handler `ours` recognises, and any group, event or hooks object that removal emptied.
function removeHandlers(obj, ours) {
  if (!isPlainObject(obj.hooks)) return;
  let removed = false;
  for (const ev of Object.keys(obj.hooks)) {
    let touched = false;
    obj.hooks[ev] = obj.hooks[ev].filter((g) => {
      const had = (g.hooks || []).length;
      if (!Array.isArray(g.hooks)) return true;
      g.hooks = g.hooks.filter((h) => !ours(h));
      if (g.hooks.length !== had) { touched = true; removed = true; return g.hooks.length > 0; }
      return true;
    });
    if (touched && obj.hooks[ev].length === 0) delete obj.hooks[ev];
  }
  if (removed && Object.keys(obj.hooks).length === 0) delete obj.hooks;
}

// Applies the guard to an already-parsed settings object, in place.
function applyGuardToObject(obj, opts) {
  if (opts.enabled) {
    setHandler(obj, 'PreToolUse', isOurs, claudeMatcher(opts), { type: 'command', timeout: 10, command: claudeCommand(opts.refuseInPlaceEdits) });
  } else {
    removeHandlers(obj, isOurs);
  }
}

// Text in, text out. Result: { text, changed } | { error }.
function mergeClaudeSettings(existing, opts) {
  const p = parseJsonObject(existing);
  if (p.error) return opts.enabled ? { error: p.error } : { text: existing, changed: false };
  const bad = validateHooks(p.obj);
  if (bad) return opts.enabled ? { error: bad } : { text: existing, changed: false };
  const before = JSON.stringify(p.obj);
  applyGuardToObject(p.obj, opts);
  if (JSON.stringify(p.obj) === before) {
    return { text: existing == null ? null : existing, changed: false };
  }
  return { text: serialize(p.obj, p.indent, p.trailingNewline), changed: true };
}

// ---------- sync-side file I/O (sync writes, diff reads the same plan) -----------------------
function applyPlan(plan, dry) {
  if (plan.kind === 'malformed') { noteProblem(plan.path, plan.reason); return; }
  if (plan.kind === 'write') write(plan.path, plan.text, dry);
  else if (plan.kind === 'same') { if (!dry) noteRendered(plan.path); }
  else if (plan.kind === 'delete') {
    if (dry) { console.log('  ' + dim('would remove') + ' ' + plan.path); return; }
    fs.rmSync(plan.path, { force: true });
    console.log('  ' + green('removed') + ' ' + plan.path);
  }
}

// ---------- doctor ---------------------------------------------------------------------
// What is wired, and whether the script it calls exists.
// Returns [{ level: 'ok' | 'warn', label, message }]; empty when the guard is off.
function checkGuardWiring(cfg, out) {
  const opts = guardSettings(cfg);
  if (!opts.enabled) return [];
  const res = [];
  const hasOurs = (file) => {
    if (!exists(file)) return false;
    const p = parseJsonObject(read(file));
    if (p.error || validateHooks(p.obj)) return false;
    return Object.values(p.obj.hooks || {}).some((groups) => groups.some((g) => (g.hooks || []).some(isOurs)));
  };
  const settings = path.join(out, '.claude', 'settings.json');
  hasOurs(settings) ? res.push({ level: 'ok', label: 'claude-code', message: 'PreToolUse hook present in .claude/settings.json' })
    : res.push({ level: 'warn', label: 'claude-code', message: 'the guard hook is missing from .claude/settings.json (or the file is not valid JSON); run `concertino sync`' });
  // CON-295: a group the project shares with its own handlers keeps its own matcher,
  // so the filing rules would never run. Say so.
  if (opts.filing) {
    const f = path.join(out, '.claude', 'settings.json');
    const p = exists(f) ? parseJsonObject(read(f)) : null;
    if (p && !p.error && !validateHooks(p.obj)) {
      const covers = (matcher, name) => {
        if (matcher === undefined || matcher === '' || matcher === '*') return true;
        try { return new RegExp('^(?:' + matcher + ')$').test(name); } catch (_) { return false; }
      };
      const homes = (p.obj.hooks && p.obj.hooks.PreToolUse || []).filter((g) => (g.hooks || []).some(isOurs));
      const lacking = linearTools.SAMPLE_FILING_NAMES.filter((n) => homes.length > 0 && !homes.some((g) => covers(g.matcher, n)));
      if (lacking.length) res.push({ level: 'warn', label: 'claude-code', message: 'the follow-up policy is set, but the matcher of the group that holds the guard hook ("' + homes[0].matcher + '") lacks ' + lacking.join(', ') + ', so ticket-filing calls are not checked; add the names to that matcher or give the guard its own group' });
    }
  }
  const script = path.join(out, 'scripts', 'concertino', 'agent-guard.cjs');
  const libs = ['shell-words.cjs', 'guard-paths.cjs', 'guard-shell.cjs', 'follow-up-rules.cjs', 'linear-tools.cjs'].filter((f) => !exists(path.join(out, 'scripts', 'concertino', 'lib', f)));
  if (!exists(script) || libs.length) {
    res.push({ level: 'warn', label: 'script', message: 'scripts/concertino/agent-guard.cjs ' + (exists(script) ? 'is missing its lib/ files' : 'is missing') + ', so the hook is wired but checks nothing; run `concertino sync`' });
  } else {
    res.push({ level: 'ok', label: 'script', message: 'scripts/concertino/agent-guard.cjs present' });
  }
  return res;
}

module.exports = {
  checkGuardWiring, GUARD_MARK, guardSettings, noteProblem, takeProblems,
  parseJsonObject, serialize, validateHooks, applyGuardToObject, setHandler, removeHandlers,
  mergeClaudeSettings, applyPlan, claudeCommand,
};
