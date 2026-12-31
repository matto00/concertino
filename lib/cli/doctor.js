'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const {
  REPO, green, yellow, gray, red, dim,
  section, read, exists, resolveOut, resolveConfigPath, hasHelpFlag,
  listFilesRecursive,
} = require('./shared');
const { resolveCore } = require('./resolve-core');
const { renderedAsset } = require('./marker');
const { COMMAND_REL, REFERENCE_REL } = require('./ticket-command');
const {
  checkAgentMergePermission, withAgentMergeFixHint,
  checkCostTrackingHook, withCostTrackingFixHint, usageTrackingOn,
} = require('../config');
const { printUsage } = require('./help');
const { removedInFile } = require('./refuse');
const { checkGuardWiring } = require('./agent-guard');
const { checkYieldWiring } = require('./yield-guard');
const { checkFormHook } = require('./ask-doctor');
const { exposedWorkingState, STATE, ROLES } = require('./gitignore');

// ---------- rendered-artifact drift (doctor) ------------------------------
// The silent failure this exists to catch: `scripts/concertino/*.sh` reverted
// by a local edit or a stale merge, and `.claude/agents/concertino-*.md` older
// than the core it was rendered from — the agent files are gitignored, so they
// never travel through git and a fresh clone has none at all. Neither says
// anything. The agents simply stop emitting, and the dashboard shows an empty
// screen for a run that is actually in flight.
//
// BYTES, not mtimes. copyAssets() copies these verbatim, so a byte difference
// is exact evidence of drift with no false positives, whereas mtime says
// nothing useful about an npm-installed package where install time is arbitrary.
function checkArtifacts(out, core, coreForced, r) {
  section('Rendered artifacts');
  r.ok('core', core + (coreForced ? dim('  (forced via --core)') : dim('  (auto-detected)')));

  const missing = [], differs = [];
  let checked = 0;
  const compare = (src, dest, source) => {
    checked++;
    const rel = path.relative(out, dest);
    if (!exists(dest)) { missing.push(rel); return; }
    // CON-137: what sync writes is the source plus its do-not-edit marker.
    if (renderedAsset(src, dest, source) !== fs.readFileSync(dest, 'utf8')) differs.push(rel);
  };

  for (const f of listFilesRecursive(path.join(core, 'scripts')))
    compare(path.join(core, 'scripts', f), path.join(out, 'scripts', 'concertino', f), 'core/scripts/' + f);
  for (const f of fs.readdirSync(path.join(core, 'laws')))
    compare(path.join(core, 'laws', f), path.join(out, '.concertino', 'laws', f), 'core/laws/' + f);
  compare(path.join(core, 'workflow-state.template.md'),
    path.join(out, '.concertino', 'workflow-state.template.md'), 'core/workflow-state.template.md');

  // Missing and differing are different user problems: one file never arrived,
  // the other arrived and was then changed underneath them.
  if (missing.length) r.warn('missing: ' + missing.join(', ') + ' — run `concertino sync`');
  if (differs.length) r.warn('differs from core: ' + differs.join(', ') + ' — run `concertino sync`');
  if (!missing.length && !differs.length) r.ok('copied assets', checked + ' files match core');

  // The agent files are rendered from templates + config, so there is no
  // byte-identical source to compare them against. Existence is the honest
  // check; claiming more than that would be worse than checking less.
  const absent = [];
  for (const role of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
    const p = path.join(out, '.claude', 'agents', 'concertino-' + role + '.md');
    if (!exists(p)) absent.push(path.relative(out, p));
  }
  const cmdPath = path.join(out, '.claude', 'commands', 'concertino-deliver.md');
  if (!exists(cmdPath)) absent.push(path.relative(out, cmdPath));
  for (const rel of [COMMAND_REL, REFERENCE_REL]) if (!exists(path.join(out, rel))) absent.push(rel); // CON-332

  absent.length
    ? r.warn('not rendered: ' + absent.join(', ') + ' — run `concertino sync`')
    : r.ok('agent files', 'present');
}

// ---------- local-base-behind-remote check (doctor, CON-25) ---------------
// Names the likely CAUSE of the rendered-artifact drift checkArtifacts()
// above already detects: Phase 4 cleanup's fast-forward not having run, or a
// merge that landed outside the workflow entirely. Best-effort — a fetch
// failure (offline, or no such remote) must never make doctor hang or fail;
// it just skips this one check silently, exactly like cleanup.sh's own
// fast-forward step does for the same reason.
function checkBaseBranch(out, cfg, r) {
  const remote = (cfg.project && cfg.project.baseRemote) || 'origin';
  const branch = (cfg.project && cfg.project.baseBranch) || 'main';
  section('Git');

  let fetchOk = true;
  try {
    execSync(`git fetch --quiet ${remote} ${branch}`, { cwd: out, stdio: ['ignore', 'ignore', 'ignore'] });
  } catch (e) { fetchOk = false; }
  if (!fetchOk) return;

  let counts;
  try {
    counts = execSync(`git rev-list --left-right --count ${branch}...${remote}/${branch}`,
      { cwd: out, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) { return; }

  // `--left-right --count A...B` prints "<unique to A> <unique to B>" —
  // ahead, then behind. Ahead-only or even is silent: a human legitimately
  // ahead of origin (unpushed local commits) is a different, unrelated
  // situation this check must not false-positive against.
  const m = /^(\d+)\s+(\d+)$/.exec(counts);
  if (!m) return;
  const behind = parseInt(m[2], 10);
  if (behind > 0) {
    r.warn(`local ${branch} is ${behind} commit${behind === 1 ? '' : 's'} behind ${remote}/${branch} — ` +
      'usually because Phase 4 cleanup\'s fast-forward didn\'t run, or a merge landed outside the ' +
      'workflow; run `concertino sync` after bringing it forward');
  } else {
    r.ok('base branch', `${branch} is current with ${remote}/${branch}`);
  }
}

// ---------- agent-merge permission-grant check (doctor, CON-88) -----------
// Runtime counterpart to `lib/config.js`'s `collectConfigIssues` "Agent-merge"
// section (`concertino validate`) — both call the shared
// `checkAgentMergePermission` (same script, same PASS/FAIL interpretation),
// reported here through doctor's own ok/warn instead of validate's. Silent
// no-op (no section header at all) unless agentMerge.enabled is true —
// mirrors checkBaseBranch's own conditional-section precedent above.
function checkAgentMerge(out, cfg, r) {
  if (!cfg.agentMerge || !cfg.agentMerge.enabled) return;
  // checkAgentMergePermission asks for the stack rule too when stacks is on.
  section('Agent-merge');
  const result = checkAgentMergePermission(cfg, out);
  if (result && result.ok) {
    r.ok('agentMerge.permissions', 'grant present in .claude/settings.json');
  } else {
    const reason = (result && result.reason) || 'permission grant missing';
    r.warn(withAgentMergeFixHint(reason));
  }
}

// ---------- cost-tracking hook check (doctor, track-per-run-cost-spend) ---
// Runtime counterpart to `lib/config.js`'s `collectConfigIssues` "Cost
// tracking" section — same shared `checkCostTrackingHook`, reported through
// doctor's own ok/warn. Silent no-op unless usage tracking is on,
// mirroring checkAgentMerge above.
function checkCostTracking(out, cfg, r) {
  if (!usageTrackingOn(cfg)) return;
  section('Cost tracking');
  const result = checkCostTrackingHook(cfg, out);
  if (result && result.ok) {
    r.ok('costTracking.hooks', 'Stop + SessionEnd + SubagentStop present in .claude/settings.json');
  } else {
    const reason = (result && result.reason) || 'hook entries missing';
    r.warn(withCostTrackingFixHint(reason));
  }
}

// ---------- agent guard wiring (CON-261) -----------------------------------
// Silent when agentGuard.enabled is false. Otherwise one line for the wiring
// and one for the script.
function checkAgentGuard(out, cfg, r) {
  const lines = checkGuardWiring(cfg, out);
  if (!lines.length) return;
  section('Agent guard');
  for (const l of lines) (l.level === 'ok' ? r.ok(l.label, l.message) : r.warn(l.label + ': ' + l.message));
}

// ---------- yield guard wiring (CON-146) -----------------------------------
// Silent unless yieldGuard.enabled is true.
function checkYieldGuard(out, cfg, r) {
  const lines = checkYieldWiring(cfg, out);
  if (!lines.length) return;
  section('Yield guard');
  for (const l of lines) (l.level === 'ok' ? r.ok(l.label, l.message) : r.warn(l.label + ': ' + l.message));
}

// ---------- ignored working state (CON-233) --------------------------------
// Silent when `out` is not a git repository.
function checkWorkingStateIgnored(out, r) {
  const exposed = exposedWorkingState(out);
  if (!exposed) return;
  section('Working state');
  if (!exposed.length) return r.ok('.gitignore', '.concertino/ working state is ignored');
  r.warn('git does not ignore ' + exposed.join(', ') + ' — add `' + STATE + '` and `' + ROLES +
    '` to .gitignore (the second keeps role overrides trackable)');
}

function cmdDoctor(args) {
  if (hasHelpFlag(args)) { printUsage('doctor'); return; }
  const out = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);
  console.log('concertino doctor');
  const errs = [], warns = [];
  const ok   = (label, val) => console.log(`  ${green('✓')} ${gray(String(label).padEnd(18))} ${val ?? ''}`);
  const warn = (msg)        => { warns.push(msg); console.log(`  ${yellow('!')} ${msg}`); };
  const fail = (msg)        => { errs.push(msg);  console.log(`  ${red('✗')} ${msg}`); };
  const shell = (cmd) => { try { return execSync(cmd, { encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim(); } catch { return null; } };

  section('Runtime');
  const nodeVer = shell('node --version');
  nodeVer ? ok('node', nodeVer) : fail('node not found on PATH');
  const gitUser  = shell('git config user.name');
  const gitEmail = shell('git config user.email');
  (gitUser && gitEmail) ? ok('git identity', gitUser + ' <' + gitEmail + '>') : warn('git user.name / user.email not configured — commits will be anonymous');
  const ghOut = shell('gh auth status 2>&1');
  (ghOut && /Logged in to/.test(ghOut)) ? ok('gh auth', 'authenticated') : warn('gh not authenticated — run `gh auth login` (needed for PR creation)');

  section('Dashboard');
  const tmuxVer = shell('tmux -V 2>/dev/null');
  tmuxVer ? ok('tmux', tmuxVer) : warn('tmux not found — `concertino watch` needs it');

  section('Config');
  if (!exists(cfgPath)) {
    warn('no concertino.config.json — run `concertino init` to create one');
  } else {
    let cfg;
    try { cfg = JSON.parse(read(cfgPath)); ok('config', 'found'); }
    catch { fail('concertino.config.json is not valid JSON'); }
    if (cfg) {
      const tp = cfg.ticketProvider || {};
      const ui = cfg.ui || {};

      for (const f of removedInFile(cfgPath)) fail(f.message); // CON-330

      section('Claude Code CLI');
      const claudeVer = shell('claude --version 2>/dev/null');
      claudeVer ? ok('claude', claudeVer) : fail('`claude` not found — install from https://claude.ai/code');

      checkAgentMerge(out, cfg, { ok, warn });
      checkCostTracking(out, cfg, { ok, warn });
      checkAgentGuard(out, cfg, { ok, warn });
      checkYieldGuard(out, cfg, { ok, warn });
      checkFormHook(out, cfg, { ok, warn, fail });

      if (tp.kind === 'linear') {
        section('Linear MCP');
        const mcpPath = path.join(out, '.mcp.json');
        if (exists(mcpPath)) {
          try {
            const mcp = JSON.parse(read(mcpPath));
            const has = mcp.mcpServers && mcp.mcpServers.linear;
            has ? ok('.mcp.json', 'linear server present') : warn('.mcp.json found but no "linear" entry under mcpServers');
          } catch { warn('.mcp.json is not valid JSON'); }
        } else {
          warn('no .mcp.json found — add the Linear MCP server for ticket access (see claude.ai/code docs)');
        }
      }

      if (ui.enabled && ui.tool === 'playwright') {
        section('Playwright');
        const pwVer = shell('npx playwright --version 2>/dev/null');
        pwVer ? ok('playwright', pwVer) : warn('playwright not found — run `npx playwright install` in the project');
      }

      checkBaseBranch(out, cfg, { ok, warn });

      const core = resolveCore(REPO, out, args.core);
      checkArtifacts(out, core, !!args.core, { ok, warn });
    }
  }

  checkWorkingStateIgnored(out, { ok, warn });

  const verdict = errs.length ? red('✗ action required') : green('✓ environment ready');
  const counts = [];
  if (errs.length)  counts.push(red(errs.length + ' error' + (errs.length !== 1 ? 's' : '')));
  if (warns.length) counts.push(yellow(warns.length + ' warning' + (warns.length !== 1 ? 's' : '')));
  if (!counts.length) counts.push(dim('all checks passed'));
  console.log('\n  ' + verdict + '  ' + counts.join(dim('  ·  ')));
  // Exit-status contract (CON-217): only fail() findings, the environment
  // prerequisites, make this non-zero. Every artifact finding is a warn(), so
  // exit 0 says nothing about artifact health and nothing may gate on it for
  // that. test/scripts/doctor-artifacts.test.sh pins this.
  if (errs.length) process.exit(1);
}

module.exports = { cmdDoctor };
