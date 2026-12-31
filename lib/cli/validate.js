'use strict';

const { collectConfigIssues } = require('../config');
const { findRemoved } = require('../removed');
const { green, yellow, gray, red, dim, section, read, exists, resolveOut, resolveConfigPath, hasHelpFlag } = require('./shared');
const { printUsage } = require('./help');

// A thin wrapper around lib/config.js's collectConfigIssues (design.md
// Decision 2 / tasks.md 1.4): the section-by-section checking logic itself
// now lives there (shared with lib/ui/screens/settings.js's save-time
// validation), and this function's own job is just the CLI's I/O — reading
// the file (or exiting on a missing/unparseable one, same as before), then
// printing the returned errors/warnings through the SAME ok/warn/fail
// console helpers, in the same order, with the same summary line and exit
// code as pre-refactor. Every check that existed before this ticket prints
// byte-identical output; the two new sections (Budgets/Dashboard,
// collectConfigIssues' own header comment) are additive lines only.
async function cmdValidate(args) {
  if (hasHelpFlag(args)) { printUsage('validate'); return; }
  const out = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);
  console.log('concertino validate → ' + cfgPath);

  const ok   = (label, val) => console.log(`  ${green('✓')} ${gray(String(label).padEnd(18))} ${val ?? ''}`);
  const warn = (msg)        => console.log(`  ${yellow('!')} ${msg}`);
  const fail = (msg)        => console.log(`  ${red('✗')} ${msg}`);

  // ── Structure ────────────────────────────────────────────────────────────
  // Existence/JSON-parse are the CLI's own pre-checks — collectConfigIssues
  // takes an already-parsed `cfg`, so these two necessarily stay here.
  section('Structure');
  if (!exists(cfgPath)) {
    console.error(red('error: ') + 'no config at ' + cfgPath + ' — run `concertino init` first.');
    process.exit(1);
  }
  let cfg, text;
  try { text = read(cfgPath); cfg = JSON.parse(text); ok('json', 'valid'); }
  catch (e) { fail('invalid JSON: ' + e.message); process.exit(1); }

  // CON-330: found here, with the file text, so each carries its line.
  const removed = findRemoved(cfg, { text, cfgPath });
  const { errors, warnings } = collectConfigIssues(cfg, { out, removed, emit: { section, ok, warn, fail } });

  // ── Summary ──────────────────────────────────────────────────────────────
  const verdict = errors.length ? red('✗ invalid') : green('✓ valid');
  const counts = [];
  if (errors.length)   counts.push(red(errors.length + ' error' + (errors.length !== 1 ? 's' : '')));
  if (warnings.length) counts.push(yellow(warnings.length + ' warning' + (warnings.length !== 1 ? 's' : '')));
  if (!counts.length) counts.push(dim('all checks passed'));
  console.log('\n  ' + verdict + '  ' + counts.join(dim('  ·  ')));

  if (errors.length) process.exit(1);
}

module.exports = { cmdValidate };
