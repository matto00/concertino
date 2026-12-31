'use strict';

const path = require('path');

// loadConfig itself now lives in lib/config.js (shared with the settings
// screen) — alongside withDefaults/resolveModel/deepSet/coerce/
// collectConfigIssues.
const { loadConfig } = require('../config');
const { REPO, dim, green, red, write, openRenderLog, closeRenderLog, resolveOut, resolveConfigPath, hasHelpFlag, harnessFlagError, reportProvenance } = require('./shared');
const { resolveCore } = require('./resolve-core');
const { renderEnv, renderSpeedsJson, renderGatesJson } = require('./render');
const { emitClaude, copyAssets, writeRenderManifest } = require('./emit');
const { cmdValidate } = require('./validate');
const { takeProblems } = require('./agent-guard');
const { planPolicyFile, applyPolicyPlan } = require('./follow-up');
const { printUsage } = require('./help');

// `resolvedCore` lets a caller that already resolved its own core (cmdInit)
// pass it straight through instead of having cmdSync re-resolve independently
// — see design.md Decision 6 / tasks.md 1.4.
async function cmdSync(args, resolvedCore) {
  if (hasHelpFlag(args)) { printUsage('sync'); return; }
  const flagError = harnessFlagError(args.harness);
  if (flagError) { console.error(red('error: ') + flagError); process.exit(1); }
  const out = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);
  // Run validate first (errors block sync; warnings are informational).
  await cmdValidate({ ...args, config: cfgPath, out });
  console.log('');
  const c = loadConfig(args, out);
  const core = resolvedCore || resolveCore(REPO, out, args.core);
  const dry = !!args['dry-run'];
  console.log('concertino sync → ' + out + (dry ? dim('  (dry run)') : ''));
  reportProvenance(core);
  if (dry) console.log(dim('  (dry run: filenames only — run `concertino diff` for a content-level preview)'));
  // CON-253: record every path this render writes, then declare them in
  // the render manifest (see writeRenderManifest in emit.js).
  openRenderLog();
  let rendered;
  try {
    copyAssets(out, core, dry, true);
    write(path.join(out, 'scripts', 'concertino', '.concertino.env'), renderEnv(c), dry);
    write(path.join(out, 'scripts', 'concertino', 'speeds.json'), renderSpeedsJson(c), dry);
    write(path.join(out, 'scripts', 'concertino', 'gates.json'), renderGatesJson(c), dry); // CON-234
    applyPolicyPlan(planPolicyFile(c, out), dry); // CON-295: written only when the policy is set
    emitClaude(c, out, core, dry);
  } finally {
    rendered = closeRenderLog();
  }
  if (!dry) writeRenderManifest(out, rendered);
  // CON-261: a settings file sync could not parse is left as it was. The rest of
  // the render is complete; the exit status says that this one file was not.
  const problems = takeProblems();
  if (problems.length) {
    console.error(red('error: ') + problems.length + ' file' + (problems.length === 1 ? ' was' : 's were') + ' left untouched, so the render is incomplete:');
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
  }
  console.log(green('done.'));
}

module.exports = { cmdSync };
