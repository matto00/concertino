'use strict';

// The consuming project's ignore rules for Concertino working state (CON-233):
// `init` appends a marked block to .gitignore, `doctor` asks git whether the
// working state is ignored. No rendered script, agent or command file is
// listed here: tracking or ignoring the render is the project's choice.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const BEGIN = '# >>> concertino >>>';
const END = '# <<< concertino <<<';
const NOTE = '# Concertino working state and config-derived files (added by `concertino init`).';

// `.concertino/*` plus a negation, not `.concertino/`: role overrides under
// .concertino/roles/ are hand-written, and git cannot re-include a child of an
// excluded directory.
const STATE = '/.concertino/*';
const ROLES = '!/.concertino/roles/';
const PATTERNS = [
  STATE,
  '/concertino.config.json',
  '/scripts/concertino/.concertino.env',
  '/scripts/concertino/speeds.json',
  '/scripts/concertino/gates.json',
  '/scripts/concertino/follow-up-policy.json',
  '/scripts/concertino/.instrumentation-manifest.json',
];

// The file's rules as { negated, body }, the body without its leading slash.
function parseRules(text) {
  const rules = [];
  for (const raw of text.replace(/^\uFEFF/, '').split('\n')) {
    let line = raw.replace(/\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    if (negated) line = line.slice(1);
    rules.push({ negated, rooted: line.startsWith('/'), body: line.replace(/^\//, '') });
  }
  return rules;
}

// The last rule written as one of `forms` wins, as in git.
function lastMatchIgnores(rules, forms) {
  let ignored = false;
  for (const r of rules) if (forms.has(r.body)) ignored = !r.negated;
  return ignored;
}

// True when the file's own lines ignore `target` or a directory above it. A
// re-included parent (`/scripts/*` + `!/scripts/concertino/`) is not ignored.
function isCovered(rules, target) {
  const parts = target.split('/');
  return parts.some((_, i) => {
    const prefix = parts.slice(0, i + 1).join('/');
    const forms = new Set([prefix]);
    if (i < parts.length - 1) forms.add(prefix + '/');
    if (i > 0) forms.add(parts.slice(0, i).join('/') + '/*');
    for (let j = 1; j <= i; j++) forms.add(parts.slice(0, j).join('/') + '/**');
    return lastMatchIgnores(rules, forms);
  });
}

// True when a line ignores the .concertino/roles directory itself. A bare
// `roles` matches at any depth only without a leading slash.
function ignoresRolesDir(rules) {
  const atAnyDepth = ['roles', 'roles/'];
  const forms = new Set(atAnyDepth);
  for (const p of ['.concertino/roles', '**/.concertino/roles', '**/roles', '*/roles']) forms.add(p).add(p + '/');
  return lastMatchIgnores(rules.filter((r) => !(r.rooted && atAnyDepth.includes(r.body))), forms);
}

// The lines to append to a .gitignore holding `text`; empty when none is needed.
function missingLines(text) {
  if (text.split('\n').some((l) => l.trimEnd() === BEGIN)) return [];
  const rules = parseRules(text);
  const lines = [];
  for (const pattern of PATTERNS) {
    const target = pattern.slice(1);
    // A `!` line naming the pattern itself: the project chose to track it.
    const names = pattern === STATE ? [target, '.concertino/**'] : [target];
    if (rules.some((r) => r.negated && names.includes(r.body))) continue;
    if (isCovered(rules, target)) continue;
    lines.push(pattern);
    // The negation would un-ignore a roles directory the project ignores.
    if (pattern === STATE && !ignoresRolesDir(rules)) {
      lines.push(ROLES);
    }
  }
  return lines;
}

// Append the block to <out>/.gitignore. Existing bytes are never rewritten.
// Returns the patterns added; throws if the file cannot be read or written.
function ensureGitignore(out) {
  const file = path.join(out, '.gitignore');
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const lines = missingLines(text);
  if (!lines.length) return lines;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lead = '';
  if (text) lead = (text.endsWith('\n') ? '' : eol) + eol;
  fs.appendFileSync(file, lead + [BEGIN, NOTE, ...lines, END].join(eol) + eol);
  return lines;
}

// The working-state directories git does not ignore in `out`; null when git
// cannot answer (not a repository, no git).
function exposedWorkingState(out) {
  const env = Object.assign({}, process.env);
  // An inherited GIT_DIR would answer for another repository.
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  const exposed = [];
  // A directory is asked about through a probe inside it, a file by name.
  for (const dir of ['.concertino/cache/', '.concertino/runs/', '.concertino/worktrees/', '.concertino/queue.json', '.concertino/queue-log.jsonl']) {
    const probe = dir.endsWith('/') ? dir + 'probe' : dir;
    const r = spawnSync('git', ['check-ignore', '-q', '--', probe], { cwd: out, env, stdio: 'ignore' });
    if (r.status === 1) exposed.push(dir);
    else if (r.status !== 0) return null;
  }
  return exposed;
}

module.exports = { ensureGitignore, exposedWorkingState, STATE, ROLES };
