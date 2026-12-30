'use strict';

// CON-335: doctor's check of the form hook. It fails when no installed and
// enabled concertino plugin registers the hook, and warns about any other hook
// on AskUserQuestion (one could answer the form in the owner's place). Output
// names a file and an event, never anything a settings file holds.
// CON-354: the copy checked is the one Claude Code uses. A relative-path plugin
// of a local marketplace can be read in place from that folder, so `claude` is
// asked. When that cannot be settled, both copies are checked and named.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { section } = require('./shared');
const { TOOL } = require('../ask/common');
const { verify, questionCode } = require('../../core/scripts/lib/answer-verify.cjs');

// The Claude Code versions the transcript's format was checked with (CON-339).
const CHECKED_VERSIONS = { from: [2, 1, 355], to: [2, 1, 358] };

const EVENTS = ['PreToolUse', 'PostToolUse'];
const OTHER_EVENTS = ['PreToolUse', 'PostToolUse', 'PermissionRequest'];
const SCRIPT = 'hooks/ask-record/hook.cjs';
const CLAUDE_TIMEOUT_MS = 15000;
const IN_PLACE_FIELD = [2, 1, 289]; // the Claude Code version that reports readFromFolder
const SETTLES = '`claude plugin list --json` on Claude Code ' + IN_PLACE_FIELD.join('.')
  + ' or later reports readFromFolder for a plugin read from a folder (docs/form-answers.md)';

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

// The hook declarations of one copy of a plugin.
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

// Runs `claude`, at most once for each set of arguments. Its output and errors
// are only parsed, never printed.
function claudeAsker(cwd, timeout) {
  const answers = new Map();
  return (...args) => {
    const key = args.join(' ');
    if (!answers.has(key)) {
      answers.set(key, spawnSync('claude', args, {
        cwd, timeout, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
      }));
    }
    return answers.get(key);
  };
}

// Why a `claude` call gave no answer, in our own words, or null.
function noAnswer(r, call) {
  if (r.error && r.error.code === 'ENOENT') return '`claude` is not on PATH';
  if (r.error && r.error.code === 'ETIMEDOUT') return call + ' timed out';
  return r.error || r.status !== 0 ? call + ' failed' : null;
}

const olderThan = (version, wanted) => {
  const at = wanted.findIndex((n, i) => version[i] !== n);
  return at !== -1 && version[at] < wanted[at];
};

// What `claude` says is used: { folder }, { installed: true } or { reason }.
function askClaude(ask, key, installPath) {
  const call = '`claude plugin list --json`';
  const listed = ask('plugin', 'list', '--json');
  const failed = noAnswer(listed, call);
  if (failed) return { reason: failed };
  let all = null;
  try { all = JSON.parse(listed.stdout); } catch (_) { /* reported below */ }
  if (!Array.isArray(all)) return { reason: call + ' did not print a plugin list' };
  const ofId = all.filter((p) => p && p.id === key);
  if (!ofId.length) return { reason: '`claude` does not list the plugin' };
  const same = ofId.filter((p) => typeof p.installPath === 'string' && realOrSelf(p.installPath) === realOrSelf(installPath));
  const folders = new Set((same.length ? same : ofId).map((p) => (typeof p.readFromFolder === 'string' ? p.readFromFolder : '')));
  if (folders.size > 1) return { reason: '`claude` lists it more than once and the entries disagree' };
  const [folder] = folders;
  if (folder) return { folder };

  const asked = ask('--version');
  const silent = noAnswer(asked, '`claude --version`');
  if (silent) return { reason: silent };
  const version = /(\d+)\.(\d+)\.(\d+)/.exec(asked.stdout);
  if (!version) return { reason: 'the Claude Code version could not be read' };
  if (olderThan(version.slice(1).map(Number), IN_PLACE_FIELD)) {
    return { reason: 'Claude Code is older than ' + IN_PLACE_FIELD.join('.') };
  }
  return { installed: true };
}

// What the config directory's files say about the folder copy of `key`:
// { copied: true } when the plugin cannot be read in place, else { dir, root },
// each null when it is not known.
function folderCopy(config, key) {
  const [name, market] = key.split('@');
  const known = readJson(path.join(config, 'plugins', 'known_marketplaces.json')).value;
  const source = (known && known[market] && known[market].source) || {};
  const local = source.source === 'directory' || source.source === 'file';
  if (typeof source.source === 'string' && !local) return { copied: true };
  if (!local || typeof source.path !== 'string') return { dir: null, root: null };

  let root = source.path;
  let file = path.join(root, '.claude-plugin', 'marketplace.json');
  if (source.source === 'file') {
    file = source.path;
    root = path.dirname(file);
    if (path.basename(root) === '.claude-plugin') root = path.dirname(root);
  }

  const manifest = readJson(file).value;
  const plugins = manifest && Array.isArray(manifest.plugins) ? manifest.plugins : [];
  const entry = plugins.find((p) => p && p.name === name);
  if (entry && entry.source && typeof entry.source === 'object') return { copied: true };
  if (!entry || typeof entry.source !== 'string') return { dir: null, root };
  const bare = !entry.source.startsWith('.') && !path.isAbsolute(entry.source);
  const pluginRoot = manifest.metadata && manifest.metadata.pluginRoot;
  const base = bare && typeof pluginRoot === 'string' ? pluginRoot : '';
  return { dir: path.resolve(root, base, entry.source), root };
}

// The copy of an installed concertino plugin that Claude Code uses:
// { dir, fromFolder }, or when that cannot be told { reason, installed, folder, root }.
function usedCopy(config, { key, dir }, ask) {
  const local = folderCopy(config, key);
  if (local.copied) return { dir, fromFolder: false };
  const said = askClaude(ask, key, dir);
  if (said.folder) return { dir: said.folder, fromFolder: true };
  if (said.installed) return { dir, fromFolder: false };
  return { reason: said.reason, installed: dir, folder: local.dir, root: local.root };
}

// { fail: string|null, registered: boolean, warnings: string[] }. With neither
// a failure nor `registered`, a warning says why doctor cannot tell.
function inspect(out, { timeoutMs = CLAUDE_TIMEOUT_MS } = {}) {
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

  // Warns about the other hooks of one copy; true when it registers ours.
  const scan = (pluginDir, ours) => {
    const seen = new Set();
    for (const { file, hooks } of pluginHooks(pluginDir)) {
      for (const h of hooksOn(hooks, OTHER_EVENTS)) {
        if (ours && isOurs(h.command)) seen.add(h.event);
        else warnings.push('another ' + h.event + ' hook on ' + TOOL + ' in ' + file);
      }
    }
    return ours && EVENTS.every((e) => seen.has(e)) && fs.existsSync(path.join(pluginDir, SCRIPT));
  };

  const ask = claudeAsker(out, timeoutMs);
  let registered = false;
  let unsure = false; // the used copy is unknown and may or may not have the hook
  const lacking = []; // the used copy is known and has no hook
  const neither = []; // the used copy is unknown, and no copy has the hook
  for (const plugin of installedPlugins(dir, out)) {
    if (enabled[plugin.key] !== true) continue;
    if (plugin.key.split('@')[0] !== 'concertino') {
      scan(plugin.dir, false);
      continue;
    }
    const copy = usedCopy(dir, plugin, ask);
    if (copy.dir) {
      if (scan(copy.dir, true)) registered = true;
      else if (copy.fromFolder) {
        lacking.push('Claude Code reads ' + plugin.key + ' from the folder ' + copy.dir + ', which does not register it on '
          + TOOL + '. Update that folder and start a new session');
      } else {
        lacking.push('the installed copy ' + copy.dir + ' of ' + plugin.key + ' does not register it on ' + TOOL
          + '. Update the plugin to 0.1.2 or later and restart sessions');
      }
      continue;
    }

    const installed = scan(copy.installed, true);
    const folder = copy.folder ? scan(copy.folder, true) : null; // null: not located
    const where = copy.folder ? 'the folder ' + copy.folder
      : 'a folder copy that could not be located' + (copy.root ? ' in the marketplace folder ' + copy.root : '');
    const cannotTell = 'cannot tell whether Claude Code reads ' + plugin.key + ' from its installed copy '
      + copy.installed + ' or from ' + where + ' (' + copy.reason + ')';
    if (installed && folder) {
      registered = true;
      warnings.push(cannotTell + '. Both have the form hook');
    } else if (!installed && folder === false) {
      neither.push(cannotTell + '. Neither registers it on ' + TOOL
        + '. Update the folder and the plugin to 0.1.2 or later, then restart sessions');
    } else {
      unsure = true;
      const has = folder === null
        ? 'the installed copy ' + (installed ? 'has' : 'lacks') + ' the form hook and the folder copy could not be checked'
        : 'only the ' + (installed ? 'installed' : 'folder') + ' copy has the form hook';
      warnings.push(cannotTell + '; ' + has + '. ' + SETTLES);
    }
  }

  let fail = null;
  if (disabledIn) fail = 'the form hook cannot run: disableAllHooks is set in ' + disabledIn;
  else if (!registered && !unsure) {
    const why = [...new Set([...lacking, ...neither])];
    fail = 'the form hook is missing: ' + (why.length ? why.join('; ')
      : 'no installed and enabled concertino plugin in ' + dir + ' registers it on ' + TOOL
        + '. Update the plugin to 0.1.2 or later and restart sessions') + ' (docs/form-answers.md)';
  }
  // When the failure does not already say it, still say that doctor cannot tell.
  if (disabledIn || registered || unsure) warnings.push(...neither);
  return { fail, registered: !fail && registered, warnings: [...new Set(warnings)] };
}

// What `verify` says of a made-up owner answer in a temporary folder, with
// `extra` added to the result. It reads no real transcript, so it cannot see a
// Claude Code update: versionWarning is for that.
function sampleStatus(extra) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'concertino-doctor-')));
  try {
    const write = (rel, lines) => {
      const file = path.join(dir, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, lines.map((l) => JSON.stringify(l) + '\n').join(''));
    };
    const id = 'CON-0-1-0';
    const map = { Go: 'go', Stop: 'halt' };
    const question = {
      question: 'Sample? [CON-0 ' + questionCode(id, 0, 'unknown', map) + ']',
      header: 'CON-0',
      options: [{ label: 'Go', description: 'go' }, { label: 'Stop', description: 'halt' }],
      multiSelect: false,
    };
    const runs = path.join('.concertino', 'runs', 'CON-0');
    write(path.join(runs, 'events.jsonl'), [{ t: 1, kind: 'escalation.raised', escalation_id: id, options: 'go,halt' }]);
    write(path.join('.concertino', 'asks', id + '.json'),
      [{ escalationId: id, ticket: 'CON-0', parts: [{ index: 0, headSha: 'unknown', question, map }] }]);
    write(path.join(runs, 'form-answers', id, 'toolu_sample.json'), [{
      escalationId: id, ticket: 'CON-0', session: 'sample', toolUseId: 'toolu_sample',
      parts: [{ question, answer: 'Go', option: 'go' }],
    }]);
    const line = { isSidechain: false, sessionId: 'sample', timestamp: new Date(0).toISOString() };
    const input = { questions: [question], metadata: { source: 'concertino:' + dir } };
    write(path.join('claude', 'projects', 'sample', 'sample.jsonl'), [
      { ...line, type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_sample', name: TOOL, input }] } },
      {
        ...line,
        type: 'user',
        message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_sample', content: 'answered' }] },
        toolUseResult: { questions: [question], answers: { [question.question]: 'Go' }, ...extra },
        permissionDecision: { decision: 'accept', source: 'user_temporary' },
      },
    ]);
    return verify(dir, id, { configDir: path.join(dir, 'claude') }).status;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// null when `claude --version` printed a checked version, else the warning.
function versionWarning(printed) {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(String(printed || ''));
  const version = found && found.slice(1).map(Number);
  if (version && !olderThan(version, CHECKED_VERSIONS.from) && !olderThan(CHECKED_VERSIONS.to, version)) return null;
  return 'gate answers are not checked with this version of Claude Code (' + (found ? found[0] : 'version unknown')
    + '): answer one test form and run `concertino verify` (docs/form-answers.md)';
}

function checkFormHook(out, cfg, r) {
  if (!Array.isArray(cfg.harnesses) || !cfg.harnesses.includes('claude-code')) return;
  section('Form answers');
  const { fail, registered, warnings } = inspect(out);
  if (fail) r.fail(fail);
  else if (registered) r.ok('form hook', 'registered by the concertino plugin');
  for (const w of warnings) r.warn(w);
  const good = sampleStatus({});
  const timedOut = sampleStatus({ afkTimeoutMs: 1 });
  if (good === 'owner' && timedOut === 'mismatch') r.ok('answer check', 'the sample record verifies');
  else r.fail('the answer check is broken: the sample answered "' + good + '" and, timed out, "' + timedOut + '"');
  const asked = claudeAsker(out, CLAUDE_TIMEOUT_MS)('--version');
  const warning = versionWarning(noAnswer(asked, '`claude --version`') ? '' : asked.stdout);
  if (warning) r.warn(warning);
}

module.exports = { checkFormHook, inspect, matchesTool, sampleStatus, versionWarning };
