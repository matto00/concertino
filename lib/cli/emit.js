'use strict';

// The Claude Code file writers plus the shared-asset copier. Extracted from
// bin/concertino verbatim; shared by sync, diff, and eject.

const fs = require('fs');
const path = require('path');

const { resolveModel } = require('../config');
const {
  ADAPTERS, VERSION, green,
  read, write, readRoleFile, listFilesRecursive, noteRendered,
} = require('./shared');
const { markRendered, roleSource, copyMarked } = require('./marker');
const { renderBody } = require('./render');
const { SOURCE: TICKET_SOURCE, ticketFiles } = require('./ticket-command');
const { noteProblem } = require('./agent-guard');
const linearTools = require('../../core/scripts/lib/linear-tools.cjs');
const {
  renderClaudeSettings, readSettingsJson, applyAgentMergeSettings, applyCostHookSettings,
  mergeAgentMergeSettings, mergeCostHookSettings,
} = require('./claude-settings');

// `.claude/settings.json` (agentMerge permissions, cost hooks, the agent guard)
// is planned and written by lib/cli/claude-settings.js, which `diff` shares.

// Writes a file sync owns outright, with its do-not-edit marker (CON-137).
function writeMarked(dest, content, source, dry) {
  write(dest, markRendered(content, dest, source), dry);
}

// ---------- emitters -------------------------------------------------------
// A role's `tools` list, shared by sync, diff and eject.
function claudeTools(c, role, meta) {
  const r = meta.roles[role];
  let tools = r.baseTools.slice();
  if (r.usesUi && c.ui.enabled && c.ui.tool === 'playwright') tools = tools.concat(meta.playwrightTools);
  const kind = c.ticketProvider.kind;
  // CON-324: the Linear names are not in the adapter manifest.
  if (kind === 'linear') return tools.concat(linearTools.toolsForRole(role));
  return tools.concat((r.mcpTools && r.mcpTools[kind]) || []);
}

function emitClaude(c, out, core, dry) {
  const meta = JSON.parse(read(path.join(ADAPTERS, 'claude-code', 'agents.json')));
  for (const role of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
    const r = meta.roles[role];
    const tools = claudeTools(c, role, meta);
    const body = renderBody(readRoleFile(role, out, core), c);
    const desc = r.description.split('{{project}}').join(c.project.name);
    const model = resolveModel(c, 'claude-code', role);
    const fm = [
      '---',
      '# concertino:sync v' + VERSION,
      'name: concertino-' + role,
      'description: >-',
      '  ' + desc,
      'model: ' + model,
      'color: ' + r.color,
      'tools:',
      ...tools.map((t) => '  - ' + t),
      '---',
      ''
    ].join('\n');
    writeMarked(path.join(out, '.claude', 'agents', 'concertino-' + role + '.md'), fm + body, roleSource(role, out), dry);
  }
  const cmd = read(path.join(ADAPTERS, 'claude-code', 'command.md'))
    .split('{{project}}').join(c.project.name)
    .split('{{idExample}}').join(c.ticketProvider.idExample);
  writeMarked(path.join(out, '.claude', 'commands', 'concertino-deliver.md'), cmd, 'adapters/claude-code/command.md', dry);
  // CON-98, design.md Decision 4: the `a` (address-failure) entry point.
  const addressFailureCmd = read(path.join(ADAPTERS, 'claude-code', 'address-failure-command.md'))
    .split('{{project}}').join(c.project.name)
    .split('{{idExample}}').join(c.ticketProvider.idExample);
  writeMarked(path.join(out, '.claude', 'commands', 'concertino-address-failure.md'), addressFailureCmd, 'adapters/claude-code/address-failure-command.md', dry);
  for (const f of ticketFiles(c, out, core)) {
    if (f.reason) noteProblem(f.dest, f.reason);
    else writeMarked(f.dest, f.content, TICKET_SOURCE, dry);
  }
  renderClaudeSettings(c, out, dry);
}

// CON-191 design.md Decision 3/4: the render-time digest baseline against
// which setup-worktree.sh's own live digest is compared at run start. Same
// algorithm as that script's compute_instrumentation_manifest() (per-file
// sha256, aggregated over sorted RELATIVE-PATH:hash pairs) — computed here
// in JS rather than shelling out to node a second time, since this code
// already runs under node.
//
// CON-191 skeptic-final-1 (round 1, REFUTE): the original version of this
// function walked `scriptsDir` NON-recursively (`fs.readdirSync(scriptsDir)`,
// top-level only), which silently excluded `scripts/concertino/lib/**` —
// `auditor-lease.sh`, `git-child-env.sh`, `pr-reconcile.sh`,
// `run-end-status.sh`, etc. — even though `emit-event.sh` itself `source`s
// `lib/auditor-lease.sh` on every invocation, so that file's content is
// directly part of what executes. A patch to a nested `lib/*.sh` file moved
// the digest not at all — precisely the CON-128 failure shape (a local
// rendered-copy patch invisible to detection) this capability exists to
// catch. Fixed by using listFilesRecursive() (already shared with
// copyAssets() below) so every `.sh` file anywhere under `scriptsDir` is
// hashed, keyed and sorted by its full, forward-slash-normalized RELATIVE
// path (e.g. `lib/auditor-lease.sh`) — never a bare basename, which could
// collide across directories or sort inconsistently. `core/`'s own
// templates are still never read here (the whole point is to record what a
// consuming repo will actually execute).
function computeInstrumentationManifest(scriptsDir) {
  const crypto = require('crypto');
  const files = listFilesRecursive(scriptsDir).filter((f) => f.endsWith('.sh'));
  const fileHashes = {};
  for (const f of files.sort()) {
    const content = fs.readFileSync(path.join(scriptsDir, f));
    fileHashes[f] = crypto.createHash('sha256').update(content).digest('hex');
  }
  return { digest: aggregateScriptDigest(fileHashes), files: fileHashes };
}

// The `digest` of a `files` map: sha256 over its `path:hash` lines in sorted
// path order. Shared with the rendered-script drift gate (CON-210).
function aggregateScriptDigest(fileHashes) {
  const agg = require('crypto').createHash('sha256');
  for (const f of Object.keys(fileHashes).sort()) agg.update(f + ':' + fileHashes[f] + '\n');
  return agg.digest('hex');
}

const MANIFEST_BASENAME = '.instrumentation-manifest.json';

function manifestText(manifest) {
  return markRendered(JSON.stringify(manifest, null, 2) + '\n', MANIFEST_BASENAME, 'lib/cli/emit.js');
}

// CON-253: the render manifest. `concertino sync` rewrites
// scripts/concertino/.instrumentation-manifest.json once its whole render is
// done, adding `rendered`: every path that sync wrote, relative to the
// project root (`out`), forward-slash separated, sorted, and including the
// manifest itself. setup-worktree.sh copies each listed path from the main
// checkout into a new worktree when git did not check it out there, so a
// project may gitignore its rendered output and still give every lane the
// scripts, agents and commands its roles call (a git worktree contains only
// tracked files). The `digest`/`files` keys are unchanged (CON-191).
function writeRenderManifest(out, renderedAbs) {
  const root = path.resolve(out);
  const scriptsDir = path.join(root, 'scripts', 'concertino');
  const manifestPath = path.join(scriptsDir, MANIFEST_BASENAME);
  const rel = new Set();
  const add = (abs) => {
    const r = path.relative(root, abs);
    if (!r || r.startsWith('..') || path.isAbsolute(r)) return;
    rel.add(r.split(path.sep).join('/'));
  };
  for (const abs of renderedAbs) add(abs);
  add(manifestPath);
  const manifest = computeInstrumentationManifest(scriptsDir);
  manifest.rendered = [...rel].sort();
  // Write-then-rename so a crash mid-write never leaves a truncated list
  // that setup-worktree.sh would read as complete.
  const tmp = manifestPath + '.tmp-' + process.pid;
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.writeFileSync(tmp, manifestText(manifest));
  fs.renameSync(tmp, manifestPath);
  console.log('  ' + green('wrote') + ' ' + manifestPath + ' (' + manifest.rendered.length + ' rendered paths)');
  return manifest;
}

// ---------- copy shared assets into the project --------------------------
function copyAssets(out, core, dry, withScripts) {
  for (const f of fs.readdirSync(path.join(core, 'laws')))
    copyMarked(path.join(core, 'laws', f), path.join(out, '.concertino', 'laws', f), 'core/laws/' + f, dry);
  copyMarked(path.join(core, 'workflow-state.template.md'), path.join(out, '.concertino', 'workflow-state.template.md'), 'core/workflow-state.template.md', dry);
  if (withScripts) {
    for (const f of listFilesRecursive(path.join(core, 'scripts'))) {
      const dest = path.join(out, 'scripts', 'concertino', f);
      copyMarked(path.join(core, 'scripts', f), dest, 'core/scripts/' + f, dry);
      if (!dry && f.endsWith('.sh')) fs.chmodSync(dest, 0o755);
    }
    if (!dry) {
      const scriptsDir = path.join(out, 'scripts', 'concertino');
      const manifest = computeInstrumentationManifest(scriptsDir);
      const manifestPath = path.join(scriptsDir, MANIFEST_BASENAME);
      fs.writeFileSync(manifestPath, manifestText(manifest));
      noteRendered(manifestPath);
    }
  }
  if (!dry) console.log('  ' + green('refreshed') + ' .concertino/ assets' + (withScripts ? ' + scripts/concertino/' : ''));
}

module.exports = {
  claudeTools, emitClaude, copyAssets,
  writeRenderManifest,
  computeInstrumentationManifest, aggregateScriptDigest,
  mergeAgentMergeSettings, mergeCostHookSettings,
  readSettingsJson, applyAgentMergeSettings, applyCostHookSettings,
};
