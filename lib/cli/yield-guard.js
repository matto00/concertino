'use strict';

// CON-146: rendering the yield guard into Claude Code.
//
// The guard script (core/scripts/yield-guard.cjs) reaches a project through
// copyAssets like every other script, opted in or not. Only the wiring is
// opt-in: two entries in .claude/settings.json, added when
// `yieldGuard.enabled` is true and removed when it is not. Codex and OpenCode
// get nothing. The merge is agent-guard.js's, so the two features keep each
// other's handlers and every handler of the project's.

const path = require('path');
const { exists, read } = require('./shared');
const G = require('./agent-guard');

const YIELD_MARK = 'scripts/concertino/yield-guard.cjs';
const POST_TOOL_MATCHER = 'Agent|SendMessage';
const DEFAULT_MAX_WAIT_MINUTES = 240;

function yieldSettings(c) {
  const y = (c && c.yieldGuard) || {};
  const max = y.maxWaitMinutes;
  return {
    enabled: y.enabled === true,
    maxWaitMinutes: Number.isInteger(max) && max >= 1 ? max : DEFAULT_MAX_WAIT_MINUTES,
  };
}

const isOurs = (h) => h !== null && typeof h === 'object' && typeof h.command === 'string' && h.command.includes(YIELD_MARK);

function yieldCommand(maxWaitMinutes) {
  return 'node "$CLAUDE_PROJECT_DIR"/' + YIELD_MARK + ' --max-wait-minutes=' + maxWaitMinutes;
}

// Applies the guard to an already-parsed settings object, in place.
function applyYieldToObject(obj, opts) {
  if (!opts.enabled) { G.removeHandlers(obj, isOurs); return; }
  const handler = () => ({ type: 'command', timeout: 10, command: yieldCommand(opts.maxWaitMinutes) });
  G.setHandler(obj, 'PostToolUse', isOurs, POST_TOOL_MATCHER, handler());
  G.setHandler(obj, 'SubagentStop', isOurs, undefined, handler());
}

// ---------- doctor ---------------------------------------------------------------------
// Returns [{ level: 'ok' | 'warn', label, message }]; empty when the guard is
// off or claude-code is not a configured harness.
function checkYieldWiring(cfg, out) {
  if (!yieldSettings(cfg).enabled) return [];
  if (!Array.isArray(cfg.harnesses) || !cfg.harnesses.includes('claude-code')) return [];
  const res = [];
  const file = path.join(out, '.claude', 'settings.json');
  const parsed = exists(file) ? G.parseJsonObject(read(file)) : null;
  const obj = parsed && !parsed.error && !G.validateHooks(parsed.obj) ? parsed.obj : null;
  const homes = (event) => ((obj && obj.hooks && obj.hooks[event]) || []).filter((g) => (g.hooks || []).some(isOurs));
  const missing = ['PostToolUse', 'SubagentStop'].filter((ev) => homes(ev).length === 0);
  if (missing.length) {
    res.push({ level: 'warn', label: 'claude-code', message: 'yieldGuard is enabled but its ' + missing.join(' and ') + ' hook is missing from .claude/settings.json (or the file is not valid JSON); run `concertino sync`' });
  } else {
    res.push({ level: 'ok', label: 'claude-code', message: 'PostToolUse + SubagentStop hooks present in .claude/settings.json' });
  }
  if (!exists(path.join(out, 'scripts', 'concertino', 'yield-guard.cjs'))) {
    res.push({ level: 'warn', label: 'script', message: YIELD_MARK + ' is missing, so nothing is checked; run `concertino sync`' });
  } else {
    res.push({ level: 'ok', label: 'script', message: YIELD_MARK + ' present' });
  }
  return res;
}

module.exports = { yieldSettings, yieldCommand, applyYieldToObject, checkYieldWiring, YIELD_MARK };
