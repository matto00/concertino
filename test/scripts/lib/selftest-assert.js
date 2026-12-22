'use strict';

// CON-142: assertions on what a real `concertino sync` of the bundled helio
// example wrote. Run by test/scripts/selftest.test.sh, never on its own.
//
//   node selftest-assert.js <out-dir> <core-under-test> <config-under-test>
//
// Prints one `FAIL [<id>] <detail>` line per failed assertion and exits 1, or
// prints a summary and exits 0.
//
// Every expectation is pinned here or read from the repo's own core/ and
// config/examples/helio.json, never from the input under test: otherwise a
// removed source or config key would remove its own expectation.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const { loadConfig } = require(path.join(REPO, 'lib', 'config'));
const { renderBody, renderEnv } = require(path.join(REPO, 'lib', 'cli', 'render'));
const { listFilesRecursive } = require(path.join(REPO, 'lib', 'cli', 'shared'));

const [out, coreUnderTest, configUnderTest] = process.argv.slice(2);

const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
const CODEX_AGENT_ROLES = ['executor', 'evaluator', 'auditor'];
const PROJECT = 'helio';
const TICKET_ID = 'HEL-26';
const TRAILER = 'Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>';
const BUDGETS = { executionCycles: 3, skepticDesignRounds: 3, skepticFinalRounds: 2, debugAttempts: 2 };
// Files a full helio sync writes today. Raise it when the render grows; lower
// it only when a file is removed on purpose.
const FILE_FLOOR = 81;
// Minimum body sizes in bytes, generated frontmatter and header excluded.
const MIN_ROLE_BODY = 5000;
const MIN_ENTRY_BODY = 1500;
// Lines the helio example must give the scripts' env file.
const PINNED_ENV = [
  "CONCERTINO_BASE_BRANCH='main'",
  "CONCERTINO_WORKTREE_BASE='.claude/worktrees'",
  'CONCERTINO_FRONTEND_PORT_BASE=5173',
  'CONCERTINO_BACKEND_PORT_BASE=8080',
];
// The guard wiring each harness's hook file must hold for this config.
const HOOK_FILES = {
  '.claude/settings.json': {
    matcher: 'Bash|Monitor|Read|Grep',
    command: 'node "$CLAUDE_PROJECT_DIR"/scripts/concertino/agent-guard.cjs --in-place-edits=refuse',
  },
  '.codex/hooks.json': {
    matcher: 'Bash',
    command: 'node "$(git rev-parse --show-toplevel)/scripts/concertino/agent-guard.cjs" --in-place-edits=allow',
  },
};
// Text that looks like an unrendered token and is literal in its source.
const LITERAL_TOKENS = {
  // Documentation in a law, which sync copies and does not render.
  '.concertino/laws/verification-before-completion.md': ['<base>'],
  // A comment describing the var syntax, in a file sync copies verbatim.
  '.concertino/workflow-state.template.md': ['{{var:budgets.X}}'],
};

const failures = [];
const fail = (id, detail) => failures.push('FAIL [' + id + '] ' + detail);

const abs = (rel) => path.join(out, rel);
function text(rel) {
  try { return fs.readFileSync(abs(rel), 'utf8'); } catch (_) {
    fail('missing', rel + ' was not written');
    return null;
  }
}

// ---------- prompt files: present, substantive, no unrendered token ---------
const stripFrontmatter = (s) => s.replace(/^---\n[\s\S]*?\n---\n/, '');
const stripMarker = (s) => s.replace(/^<!--.*concertino:sync.*-->\n/i, '');
const codexRoleBody = (s) => stripMarker(s).replace(/^# Concertino .*\n\n/, '');
const tomlBody = (s) => {
  const m = /developer_instructions = """\n([\s\S]*)\n"""/.exec(s);
  return m ? m[1] : '';
};
const agentsBody = (s) => {
  const m = /<!-- CONCERTINO:BEGIN.*-->\n([\s\S]*)<!-- CONCERTINO:END -->/.exec(s);
  return m ? m[1] : '';
};

const prompts = [];
for (const role of ROLES) {
  prompts.push(['.claude/agents/concertino-' + role + '.md', stripFrontmatter, MIN_ROLE_BODY]);
  prompts.push(['.codex/roles/concertino-' + role + '.md', codexRoleBody, MIN_ROLE_BODY]);
}
for (const role of CODEX_AGENT_ROLES) {
  prompts.push(['.codex/agents/concertino-' + role + '.toml', tomlBody, MIN_ROLE_BODY]);
}
prompts.push(['.claude/commands/concertino-deliver.md', stripFrontmatter, MIN_ENTRY_BODY]);
prompts.push(['.claude/commands/concertino-address-failure.md', stripFrontmatter, MIN_ENTRY_BODY]);
prompts.push(['.codex/prompts/concertino-deliver.md', stripMarker, MIN_ENTRY_BODY]);
prompts.push(['AGENTS.md', agentsBody, MIN_ENTRY_BODY]);

// The claude-code files are unloadable without their frontmatter, and the body
// strippers above pass a file that has none, so require it here.
function checkFrontmatter(rel, s) {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(s);
  if (!block) return fail('frontmatter', rel + ' does not start with a --- block');
  const agent = /^\.claude\/agents\/(concertino-[a-z]+)\.md$/.exec(rel);
  if (agent && !block[1].split('\n').includes('name: ' + agent[1])) {
    fail('frontmatter', rel + ' frontmatter lacks "name: ' + agent[1] + '"');
  }
}

for (const [rel, body, min] of prompts) {
  const s = text(rel);
  if (s === null) continue;
  if (body === stripFrontmatter) checkFrontmatter(rel, s);
  const size = Buffer.byteLength(body(s).trim());
  if (size < min) fail('size', rel + ': body is ' + size + ' bytes, expected at least ' + min);
}

// ---------- scripts, laws and generated data ---------------------------------
// Copies are the repo source plus a marker, so they are never smaller than it.
function checkCopy(source, rel) {
  const s = text(rel);
  if (s === null) return;
  const min = fs.statSync(source).size;
  const size = Buffer.byteLength(s);
  if (size === 0 || size < min) fail('size', rel + ': ' + size + ' bytes, its source has ' + min);
}
const repoScripts = listFilesRecursive(path.join(REPO, 'core', 'scripts'));
const repoLaws = listFilesRecursive(path.join(REPO, 'core', 'laws'));
if (!repoScripts.length || !repoLaws.length) fail('missing', 'no scripts or laws found in the repo core/');
for (const f of repoScripts) {
  const rel = 'scripts/concertino/' + f;
  checkCopy(path.join(REPO, 'core', 'scripts', f), rel);
  if (f.endsWith('.sh') && fs.existsSync(abs(rel)) && !(fs.statSync(abs(rel)).mode & 0o111)) {
    fail('exec', rel + ' is not executable');
  }
}
for (const f of repoLaws) checkCopy(path.join(REPO, 'core', 'laws', f), '.concertino/laws/' + f);
checkCopy(path.join(REPO, 'core', 'workflow-state.template.md'), '.concertino/workflow-state.template.md');

// The rendered env file is never opened: its name is on the secrets list the
// agent guard enforces. Its values are judged on what the renderer produces for
// this config, and the written file only by its size.
const envRel = 'scripts/concertino/.concertino.env';
const envText = renderEnv(loadConfig({ config: configUnderTest }, REPO));
for (const line of PINNED_ENV) {
  if (!envText.split('\n').includes(line)) fail('pinned', 'the rendered env text lacks ' + line);
}
if (!fs.existsSync(abs(envRel))) fail('missing', envRel + ' was not written');
else if (fs.statSync(abs(envRel)).size !== Buffer.byteLength(envText)) {
  fail('size', envRel + ': ' + fs.statSync(abs(envRel)).size + ' bytes, the renderer produces ' + Buffer.byteLength(envText));
}

// ---------- hook wiring -------------------------------------------------------
for (const [rel, want] of Object.entries(HOOK_FILES)) {
  const s = text(rel);
  if (s === null) continue;
  let groups;
  try { groups = JSON.parse(s).hooks.PreToolUse; } catch (_) { groups = null; }
  const wired = Array.isArray(groups) && groups.some((g) => g.matcher === want.matcher
    && (g.hooks || []).some((h) => h.type === 'command' && h.command === want.command));
  if (!wired) fail('hooks', rel + ' does not wire the guard hook for matcher ' + want.matcher);
}

const speedsText = text('scripts/concertino/speeds.json');
if (speedsText !== null) {
  let speeds = null;
  try { speeds = JSON.parse(speedsText); } catch (e) { fail('speeds', 'speeds.json does not parse: ' + e.message); }
  if (speeds) {
    for (const key of Object.keys(BUDGETS)) {
      const got = speeds.budgets && speeds.budgets[key];
      if (got !== BUDGETS[key]) fail('pinned', 'speeds.json budgets.' + key + ' is ' + got + ', expected ' + BUDGETS[key]);
    }
  }
}

// ---------- config-derived values --------------------------------------------
function pinned(value, files) {
  for (const rel of files) {
    const s = text(rel);
    if (s !== null && !s.includes(value)) fail('pinned', rel + ' does not contain ' + JSON.stringify(value));
  }
}
const roleFiles = (role) => ['.claude/agents/concertino-' + role + '.md', '.codex/roles/concertino-' + role + '.md'];
const commands = ['.claude/commands/concertino-deliver.md', '.claude/commands/concertino-address-failure.md'];
pinned(PROJECT, [].concat(...ROLES.map(roleFiles), commands, ['AGENTS.md'],
  CODEX_AGENT_ROLES.map((r) => '.codex/agents/concertino-' + r + '.toml')));
pinned(TICKET_ID, [].concat(roleFiles('orchestrator'), roleFiles('executor'), commands,
  ['.codex/agents/concertino-executor.toml']));
pinned(TRAILER, [].concat(roleFiles('orchestrator'), roleFiles('executor'),
  ['.codex/agents/concertino-executor.toml']));
for (const role of ROLES) pinned('.codex/roles/concertino-' + role + '.md', ['AGENTS.md']);

// ---------- manifest and file count ------------------------------------------
const written = listFilesRecursive(out).sort();
for (const rel of written) {
  if (fs.statSync(abs(rel)).size === 0) fail('empty', rel + ' is empty');
}
if (written.length < FILE_FLOOR) fail('count', written.length + ' files written, expected at least ' + FILE_FLOOR);
const manifestText = text('scripts/concertino/.instrumentation-manifest.json');
if (manifestText !== null) {
  const listed = JSON.parse(manifestText).rendered || [];
  if (listed.length !== written.length) {
    fail('count', 'manifest lists ' + listed.length + ' files, ' + written.length + ' are on disk');
  }
  for (const rel of listed) {
    if (!written.includes(rel)) fail('manifest', rel + ' is listed but does not exist');
  }
  for (const rel of written) {
    if (!listed.includes(rel)) fail('manifest', rel + ' was written but is not listed');
  }
}

// ---------- unrendered tokens ------------------------------------------------
const scanned = new Set(prompts.map((p) => p[0]).concat(
  repoLaws.map((f) => '.concertino/laws/' + f), ['.concertino/workflow-state.template.md']));
for (const rel of scanned) {
  if (!fs.existsSync(abs(rel))) continue; // reported as missing above
  let s = fs.readFileSync(abs(rel), 'utf8');
  for (const literal of LITERAL_TOKENS[rel] || []) s = s.split(literal).join('');
  const m = /\{\{[^\n]{0,60}|<change-dir(-root)?>|<base>/.exec(s);
  if (m) fail('token', rel + ' has an unrendered token: ' + m[0]);
}

// ---------- empty vars -------------------------------------------------------
// A misspelt {{var:...}} renders to nothing and leaves no token behind. Resolve
// every key the sources use through the renderer itself, against the repo's
// helio example, so this judges the templates and not the config under test.
const reference = loadConfig({ config: path.join(REPO, 'config', 'examples', 'helio.json') }, REPO);
const sources = [];
for (const dir of [path.join(coreUnderTest, 'roles'), path.join(coreUnderTest, 'laws'), path.join(REPO, 'adapters')]) {
  for (const f of listFilesRecursive(dir)) sources.push(path.join(dir, f));
}
let vars = 0;
for (const source of sources) {
  for (const m of fs.readFileSync(source, 'utf8').matchAll(/\{\{var:([a-zA-Z0-9_.]+)\}\}/g)) {
    vars++;
    if (renderBody(m[0], reference, 'claude-code') === '') {
      fail('empty-var', m[0] + ' in ' + path.basename(source) + ' renders to nothing');
    }
  }
}
if (!vars) fail('empty-var', 'no {{var:...}} found in any source, so nothing was checked');

if (failures.length) {
  for (const line of failures) console.log(line);
  process.exit(1);
}
console.log('rendered ' + written.length + ' files, ' + prompts.length + ' prompt files and '
  + vars + ' var uses checked');
