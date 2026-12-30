#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/merge-settings.cjs (the next sync overwrites local edits)
'use strict';

// merge-settings.cjs (CON-236): the settings the merge path reads, in one place.
//
// Three readers need these rules: lib/config.js (sync and validate),
// merge-pr.sh and check-agent-merge-permission.sh. The scripts read the raw
// concertino.config.json of the main checkout, so the defaults that
// withDefaults() applies have to be applied here too. Sharing one module means
// the readers cannot disagree.
//
// It lives under core/scripts/lib/ because that is the only code a consuming
// repo receives. Node 16 compatible: no newer APIs.
//
// Command line, for the shell scripts:
//   merge-settings.cjs archive-prefix <config>   print the planning-artifact root
//   merge-settings.cjs method <config>           print the merge method
//   merge-settings.cjs enabled <config>          print true or false
//   merge-settings.cjs scan <file>...            report deny/ask rules that cover
//                                                `gh pr merge`, and unreadable files
// Every command prints one result per line on stdout. A failure prints the
// reason on stderr and exits 1.

const fs = require('fs');

const MERGE_METHODS = ['squash', 'merge', 'rebase'];
const CHANGE_NAME_MARKER = '/changes/<CHANGE_NAME>';

function defaultChangeDir(kind) {
  return kind === 'openspec' ? 'openspec/changes/<CHANGE_NAME>' : 'spec/changes/<CHANGE_NAME>';
}

// The planning-artifact root (for example `openspec`), the part of changeDir
// before `/changes/<CHANGE_NAME>`. An explicit changeRoot wins. A changeDir that
// does not follow the convention gives its first path segment.
function deriveChangeRoot(sp) {
  const spec = sp || {};
  if (spec.changeRoot) return spec.changeRoot;
  const dir = spec.changeDir || defaultChangeDir(spec.kind);
  return dir.endsWith(CHANGE_NAME_MARKER)
    ? dir.slice(0, -CHANGE_NAME_MARKER.length)
    : dir.split('/')[0];
}

// Returns { method } or { error }. An absent value is squash, like withDefaults().
function mergeMethod(cfg) {
  const am = cfg && cfg.agentMerge;
  const value = am && am.mergeMethod !== undefined ? am.mergeMethod : 'squash';
  if (MERGE_METHODS.indexOf(value) === -1) {
    return { error: 'agentMerge.mergeMethod must be one of ' + MERGE_METHODS.join(', ') + ', got ' + JSON.stringify(value) };
  }
  return { method: value };
}

// Commands merge-pr.sh can run, one per method.
function mergeCommands() {
  return MERGE_METHODS.map((m) => 'gh pr merge 1 --' + m + ' --match-head-commit ' + '0'.repeat(40));
}

function escapeRegex(s) {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

// Does this permission rule cover the `gh pr merge` command? `Bash` and
// `Bash(*)` do. So does any pattern that matches the command merge-pr.sh runs
// (a trailing `:*` is a prefix, `*` is a wildcard), and any pattern that begins
// with `gh pr merge`, however narrow: refusing is the safe side, because a
// script's command cannot be put in front of an ask prompt.
function ruleCoversMerge(rule) {
  if (typeof rule !== 'string') return false;
  const m = /^Bash(?:\(([\s\S]*)\))?$/.exec(rule.trim());
  if (!m) return false;
  if (m[1] === undefined) return true;
  const pattern = m[1].trim();
  if (pattern === '' || pattern === '*') return true;
  if (pattern.indexOf('gh pr merge') === 0) return true;
  const prefix = pattern.endsWith(':*');
  const body = prefix ? pattern.slice(0, -2) : pattern;
  const re = new RegExp('^' + body.split('*').map(escapeRegex).join('.*') + (prefix ? '' : '$'));
  return mergeCommands().some((cmd) => re.test(cmd));
}

// CON-323: does this rule cover the stack merge, either the request
// merge-stack.sh sends or `gh stack merge`? As above, refusing is the safe
// side: any rule that names the endpoint or `gh stack merge` counts.
function ruleCoversStackMerge(rule) {
  if (typeof rule !== 'string') return false;
  const m = /^Bash(?:\(([\s\S]*)\))?$/.exec(rule.trim());
  if (!m) return false;
  if (m[1] === undefined) return true;
  const pattern = m[1].trim();
  if (pattern === '' || pattern === '*') return true;
  if (pattern.indexOf('merge-async') !== -1 || pattern.indexOf('gh stack merge') === 0) return true;
  const prefix = pattern.endsWith(':*');
  const body = prefix ? pattern.slice(0, -2) : pattern;
  const re = new RegExp('^' + body.split('*').map(escapeRegex).join('.*') + (prefix ? '' : '$'));
  return [
    'gh api -X PUT repos/{owner}/{repo}/pulls/1/merge-async --input -',
    'gh api -X PUT repos/owner/repo/pulls/1/merge-async --input -',
    'gh stack merge 1 --squash --yes',
  ].some((cmd) => re.test(cmd));
}

// Reads one settings file. Returns { missing: true }, { error }, or
// { findings: [{list, rule}] } for the deny and ask rules that cover the merge.
function scanFile(file, covers) {
  if (!fs.existsSync(file)) return { missing: true };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return { error: 'cannot be parsed as JSON: ' + String((e && e.message) || e).slice(0, 120) };
  }
  const findings = [];
  const perms = parsed && typeof parsed === 'object' ? parsed.permissions : null;
  if (perms && typeof perms === 'object') {
    ['deny', 'ask'].forEach((list) => {
      if (!Array.isArray(perms[list])) return;
      perms[list].forEach((rule) => {
        if ((covers || ruleCoversMerge)(rule)) findings.push({ list, rule });
      });
    });
  }
  return { findings };
}

function readConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { error: 'cannot read ' + file };
  }
  try {
    const cfg = JSON.parse(text);
    if (cfg === null || typeof cfg !== 'object' || Array.isArray(cfg)) return { error: file + ' is not a JSON object' };
    return { cfg };
  } catch {
    return { error: file + ' is not valid JSON' };
  }
}

function cli(argv) {
  const cmd = argv[0];
  const rest = argv.slice(1);
  const fail = (msg) => { process.stderr.write(msg + '\n'); process.exit(1); };
  if (cmd === 'scan' || cmd === 'scan-stack') {
    // scan-stack reports only what `scan` does not already say.
    const covers = cmd === 'scan' ? ruleCoversMerge : (rule) => ruleCoversStackMerge(rule) && !ruleCoversMerge(rule);
    let bad = false;
    rest.forEach((file) => {
      const r = scanFile(file, covers);
      if (r.error) { process.stdout.write(file + '\tERROR\t' + r.error + '\n'); bad = true; }
      else if (r.findings) {
        r.findings.forEach((f) => { process.stdout.write(file + '\t' + f.list.toUpperCase() + '\t' + f.rule + '\n'); bad = true; });
      }
    });
    process.exit(bad ? 1 : 0);
  }
  const c = readConfig(rest[0] || '');
  if (c.error) fail(c.error);
  if (cmd === 'archive-prefix') {
    const root = deriveChangeRoot(c.cfg.specProvider);
    if (!root) fail('the spec provider gives no planning-artifact root');
    process.stdout.write(root + '\n');
  } else if (cmd === 'method') {
    const r = mergeMethod(c.cfg);
    if (r.error) fail(r.error);
    process.stdout.write(r.method + '\n');
  } else if (cmd === 'enabled') {
    process.stdout.write(((c.cfg.agentMerge && c.cfg.agentMerge.enabled) === true ? 'true' : 'false') + '\n');
  } else if (cmd === 'stacks') {
    // CON-323: off unless it says exactly true.
    process.stdout.write(((c.cfg.agentMerge && c.cfg.agentMerge.stacks) === true ? 'true' : 'false') + '\n');
  } else {
    fail('usage: merge-settings.cjs archive-prefix|method|enabled|stacks <config> | scan[-stack] <file>...');
  }
}

if (require.main === module) cli(process.argv.slice(2));

module.exports = { MERGE_METHODS, defaultChangeDir, deriveChangeRoot, mergeMethod, ruleCoversMerge, ruleCoversStackMerge, scanFile };
