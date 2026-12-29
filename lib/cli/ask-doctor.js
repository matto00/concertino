'use strict';

// CON-335: doctor's check of the form hook. It fails when no installed and
// enabled concertino plugin registers the hook, and warns about any other hook
// on AskUserQuestion (one could answer the form in the owner's place). Output
// names a file and an event, never anything a settings file holds.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { section } = require('./shared');
const { TOOL } = require('../ask/common');

const EVENTS = ['PreToolUse', 'PostToolUse'];
const OTHER_EVENTS = ['PreToolUse', 'PostToolUse', 'PermissionRequest'];
const SCRIPT = 'hooks/ask-record/hook.cjs';

const configDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

// { value } or { value: null, broken } — never the parse error, which can quote the file.
function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return { value: null, broken: false }; }
  try { return { value: JSON.parse(text), broken: false }; } catch (_) { return { value: null, broken: true }; }
}

const realOrSelf = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };

// The matcher rules of Claude Code: empty or "*" is every tool, a plain list is
// exact names, anything else is a regular expression.
function matchesTool(matcher) {
  if (matcher === undefined || matcher === null || matcher === '' || matcher === '*') return true;
  const m = String(matcher);
  if (/^[A-Za-z0-9_|, -]+$/.test(m)) return m.split(/[|,]/).some((n) => n.trim() === TOOL);
  try { return new RegExp(m).test(TOOL); } catch (_) { return false; }
}

// Every hook command of `events` whose matcher covers the tool.
function hooksOn(hooks, events) {
  const found = [];
  for (const event of events) {
    for (const group of (hooks && Array.isArray(hooks[event]) ? hooks[event] : [])) {
      if (!group || !matchesTool(group.matcher)) continue;
      for (const h of (Array.isArray(group.hooks) ? group.hooks : [])) {
        found.push({ event, command: String((h && h.command) || '') });
      }
    }
  }
  return found;
}

const isOurs = (command) => command.includes('${CLAUDE_PLUGIN_ROOT}/' + SCRIPT);

// Installed plugins that apply to `out`: [{ key, dir }].
function installedPlugins(dir, out) {
  const file = readJson(path.join(dir, 'plugins', 'installed_plugins.json')).value;
  const list = [];
  for (const [key, entries] of Object.entries((file && file.plugins) || {})) {
    for (const e of (Array.isArray(entries) ? entries : [])) {
      if (!e || typeof e.installPath !== 'string') continue;
      if (e.projectPath && realOrSelf(e.projectPath) !== realOrSelf(out)) continue;
      list.push({ key, dir: e.installPath });
    }
  }
  return list;
}

// The hook declarations of one installed plugin.
function pluginHooks(dir) {
  const files = [path.join(dir, 'hooks', 'hooks.json')];
  const manifest = readJson(path.join(dir, '.claude-plugin', 'plugin.json')).value;
  const declared = manifest && manifest.hooks;
  const found = [];
  for (const extra of [].concat(declared || [])) {
    if (typeof extra === 'string') files.push(path.join(dir, extra));
    else found.push({ file: path.join(dir, '.claude-plugin', 'plugin.json'), hooks: extra.hooks || extra });
  }
  for (const file of files) {
    const json = readJson(file).value;
    if (json && json.hooks) found.push({ file, hooks: json.hooks });
  }
  return found;
}

// { fail: string|null, warnings: string[] }
function inspect(out) {
  const dir = configDir();
  const settings = [
    path.join(dir, 'settings.json'),
    path.join(out, '.claude', 'settings.json'),
    path.join(out, '.claude', 'settings.local.json'),
  ];
  const warnings = [];
  const enabled = {};
  let disabledIn = null; // the last file that sets disableAllHooks wins
  for (const file of settings) {
    const { value, broken } = readJson(file);
    if (broken) warnings.push(file + ' is not valid JSON, so its hooks could not be checked');
    if (!value || typeof value !== 'object') continue;
    if (typeof value.disableAllHooks === 'boolean') disabledIn = value.disableAllHooks ? file : null;
    Object.assign(enabled, value.enabledPlugins);
    for (const h of hooksOn(value.hooks, OTHER_EVENTS)) warnings.push('another ' + h.event + ' hook on ' + TOOL + ' in ' + file);
  }

  let registered = false;
  for (const plugin of installedPlugins(dir, out)) {
    if (enabled[plugin.key] !== true) continue;
    const ours = plugin.key.split('@')[0] === 'concertino';
    const seen = new Set();
    for (const { file, hooks } of pluginHooks(plugin.dir)) {
      for (const h of hooksOn(hooks, OTHER_EVENTS)) {
        if (ours && isOurs(h.command)) seen.add(h.event);
        else warnings.push('another ' + h.event + ' hook on ' + TOOL + ' in ' + file);
      }
    }
    if (ours && EVENTS.every((e) => seen.has(e)) && fs.existsSync(path.join(plugin.dir, SCRIPT))) registered = true;
  }

  let fail = null;
  if (disabledIn) fail = 'the form hook cannot run: disableAllHooks is set in ' + disabledIn;
  else if (!registered) {
    fail = 'the form hook is missing: no installed and enabled concertino plugin in ' + dir
      + ' registers it on ' + TOOL + '. Update the plugin to 0.1.2 or later and restart sessions (docs/form-answers.md)';
  }
  return { fail, warnings: [...new Set(warnings)] };
}

function checkFormHook(out, cfg, r) {
  if (!Array.isArray(cfg.harnesses) || !cfg.harnesses.includes('claude-code')) return;
  section('Form answers');
  const { fail, warnings } = inspect(out);
  if (fail) r.fail(fail);
  else r.ok('form hook', 'registered by the concertino plugin');
  for (const w of warnings) r.warn(w);
}

module.exports = { checkFormHook, inspect, matchesTool };
