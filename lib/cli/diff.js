'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const { withDefaults, resolveModel } = require('../config');
const {
  REPO, ADAPTERS, VERSION, green, cyan, dim, red,
  read, exists, readRoleFile, resolveOut, resolveConfigPath, hasHelpFlag, harnessFlagError,
  listFilesRecursive, reportProvenance,
} = require('./shared');
const { resolveCore } = require('./resolve-core');
const { renderBody, renderEnv, renderSpeedsJson, renderGatesJson } = require('./render');
const { claudeTools } = require('./emit');
const { planClaudeSettings } = require('./claude-settings');
const { planPolicyFile } = require('./follow-up');
const { markRendered, roleSource, renderedAsset } = require('./marker');
const { refuseRemovedConfig } = require('./refuse');
const { SOURCE: TICKET_SOURCE, ticketFiles } = require('./ticket-command');
const { printUsage } = require('./help');

function diffFile(dest, newContent) {
  if (!exists(dest)) {
    console.log('\n' + green('+++ ') + cyan(path.relative(process.cwd(), dest)) + dim(' (new file)'));
    const lines = newContent.split('\n');
    lines.slice(0, 8).forEach((l) => process.stdout.write(green('+' + l + '\n')));
    if (lines.length > 8) console.log(dim('    ... (' + lines.length + ' lines total)'));
    return 'new';
  }
  const existing = read(dest);
  if (existing === newContent) {
    console.log('  ' + dim('unchanged  ' + path.relative(process.cwd(), dest)));
    return 'unchanged';
  }
  const tmp = path.join(os.tmpdir(), 'concertino-diff-' + process.pid);
  fs.writeFileSync(tmp, newContent, 'utf8');
  try {
    execSync(`diff -u "${dest}" "${tmp}"`, { encoding: 'utf8' });
    return 'unchanged';
  } catch (e) {
    const lines = (e.stdout || '').split('\n');
    console.log('\n' + cyan(path.relative(process.cwd(), dest)));
    for (const line of lines) {
      if (line.startsWith('+++') || line.startsWith('---')) process.stdout.write(dim(line + '\n'));
      else if (line.startsWith('+'))  process.stdout.write(green(line + '\n'));
      else if (line.startsWith('-'))  process.stdout.write(red(line + '\n'));
      else if (line.startsWith('@@')) process.stdout.write(cyan(line + '\n'));
      else process.stdout.write(dim(line + '\n'));
    }
    return 'changed';
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) {}
  }
}

function cmdDiff(args) {
  if (hasHelpFlag(args)) { printUsage('diff'); return; }
  const flagError = harnessFlagError(args.harness);
  if (flagError) { console.error(red('error: ') + flagError); process.exit(1); }
  const out = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);
  if (!exists(cfgPath)) { console.error(red('error: ') + 'no config at ' + cfgPath); process.exit(1); }
  refuseRemovedConfig(cfgPath);
  const c = withDefaults(JSON.parse(read(cfgPath)));
  const core = resolveCore(REPO, out, args.core);
  console.log('concertino diff → ' + out);
  reportProvenance(core);

  const counts = { changed: 0, new: 0, unchanged: 0 };
  const diff = (dest, content) => { const r = diffFile(dest, content); counts[r]++; };
  // A file sync owns outright, compared in the marked form sync writes (CON-137).
  const diffMarked = (dest, content, source) => diff(dest, markRendered(content, dest, source));
  const diffAsset = (src, dest, source) => diff(dest, renderedAsset(src, dest, source));
  // A merge plan from claude-settings.js, shown as sync would leave it.
  const diffPlan = (plan) => {
    if (plan.kind === 'malformed') {
      console.log('\n' + red('! ') + cyan(path.relative(process.cwd(), plan.path)) + ' ' + plan.reason + '; sync would leave it untouched');
      return;
    }
    if (plan.kind === 'write' || plan.kind === 'same') diff(plan.path, plan.text);
    else if (plan.kind === 'delete') console.log('\n' + red('--- ') + cyan(path.relative(process.cwd(), plan.path)) + dim(' (sync would remove it)'));
  };

  diff(path.join(out, 'scripts', 'concertino', '.concertino.env'), renderEnv(c));
  diff(path.join(out, 'scripts', 'concertino', 'speeds.json'), renderSpeedsJson(c));
  diff(path.join(out, 'scripts', 'concertino', 'gates.json'), renderGatesJson(c)); // CON-234
  diffPlan(planPolicyFile(c, out)); // CON-295: the follow-up policy file, when the policy is set

  // copyAssets() parity (tasks.md 3.1-3.3): the exact trio CON-133/CON-52
  // were filed about — files most likely to carry un-upstreamed local fixes,
  // and previously invisible to `diff` entirely. Mirrors copyAssets()'s own
  // enumeration (fs.readdirSync(core/laws) flat, listFilesRecursive for the
  // nested core/scripts/lib/ case) verbatim, with no renderBody: copyAssets()
  // copies these as they are, plus the marker.
  for (const f of fs.readdirSync(path.join(core, 'laws')))
    diffAsset(path.join(core, 'laws', f), path.join(out, '.concertino', 'laws', f), 'core/laws/' + f);
  diffAsset(path.join(core, 'workflow-state.template.md'), path.join(out, '.concertino', 'workflow-state.template.md'), 'core/workflow-state.template.md');
  for (const f of listFilesRecursive(path.join(core, 'scripts')))
    diffAsset(path.join(core, 'scripts', f), path.join(out, 'scripts', 'concertino', f), 'core/scripts/' + f);

  const meta = JSON.parse(read(path.join(ADAPTERS, 'claude-code', 'agents.json')));
  for (const role of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
    const r = meta.roles[role];
    const tools = claudeTools(c, role, meta);
    const body = renderBody(readRoleFile(role, out, core), c);
    const desc = r.description.split('{{project}}').join(c.project.name);
    const model = resolveModel(c, 'claude-code', role);
    const fm = ['---', '# concertino:sync v' + VERSION, 'name: concertino-' + role, 'description: >-', '  ' + desc, 'model: ' + model, 'color: ' + r.color, 'tools:', ...tools.map((t) => '  - ' + t), '---', ''].join('\n');
    diffMarked(path.join(out, '.claude', 'agents', 'concertino-' + role + '.md'), fm + body, roleSource(role, out));
  }
  const cmd = read(path.join(ADAPTERS, 'claude-code', 'command.md'))
    .split('{{project}}').join(c.project.name)
    .split('{{idExample}}').join(c.ticketProvider.idExample);
  diffMarked(path.join(out, '.claude', 'commands', 'concertino-deliver.md'), cmd, 'adapters/claude-code/command.md');

  // tasks.md 3.4: the address-failure entry point — mirrors emitClaude()'s
  // own read()/split()/join() exactly.
  const addressFailureCmd = read(path.join(ADAPTERS, 'claude-code', 'address-failure-command.md'))
    .split('{{project}}').join(c.project.name)
    .split('{{idExample}}').join(c.ticketProvider.idExample);
  diffMarked(path.join(out, '.claude', 'commands', 'concertino-address-failure.md'), addressFailureCmd, 'adapters/claude-code/address-failure-command.md');

  for (const f of ticketFiles(c, out, core)) { // CON-332
    if (f.reason) diffPlan({ kind: 'malformed', path: f.dest, reason: f.reason });
    else diffMarked(f.dest, f.content, TICKET_SOURCE);
  }

  // `.claude/settings.json` is a merged file (agentMerge grant, cost hooks, the
  // agent guard). The diff is computed by the same planner sync writes with, so
  // the two cannot disagree. A plan of 'skip' means sync writes nothing there,
  // so diffing it would report a "new file" sync never creates.
  diffPlan(planClaudeSettings(c, out));

  const summary = [
    counts.changed   ? cyan(counts.changed + ' changed')     : dim('0 changed'),
    counts.new       ? green(counts.new + ' new')            : dim('0 new'),
    dim(counts.unchanged + ' unchanged'),
  ].join(dim('  ·  '));
  console.log('\n  ' + summary);
  if (counts.changed || counts.new) console.log('  ' + dim('run `concertino sync` to apply'));
}

module.exports = { cmdDiff };
