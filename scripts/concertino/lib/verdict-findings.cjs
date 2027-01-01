#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/verdict-findings.cjs (the next sync overwrites local edits)
'use strict';
// verdict-findings.cjs (CON-328): what a skeptic or evaluator verdict carries,
// and what may change after it.
//
//   emit <main> <TICKET> <role> <head_sha> [k=v ...]   for emit-event.sh: checks
//        the finding= arguments, prints the event's round, findings, tree and
//        worktree state
//   clean <main> <TICKET> <role> <verdict> [gate]      for emit-event.sh: the
//        worktree state alone, for the verdicts of other roles
//   round <TICKET> <role> [gate]    for a reviewer: ROUND, REPORT, SINCE, NOW
//   snapshot                        an id of the whole worktree as it is now
//   check-since <TICKET> <id>       exit 0 only when every path that changed
//                                   since <id> is one a record finding may name
//
// All but `emit` and `clean` are run from inside the worktree.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { withoutRepeats } = require('./verdict-repeats.cjs');
const { canonicalIn } = require('./ticket-id.cjs');
const planFixes = require('./plan-fixes.cjs');
const { readEvents, reportProblem, recordDirs, stackMembers } = require('./gate-verdicts.cjs');
const { dirtyEntry, defaultIgnorePaths } = require('./gate-records.cjs');
const { defaultChangeDir } = require('./merge-settings.cjs');
const { ownWorktree, onBranch } = require('./own-worktree.cjs');

const BLOCKING = ['behaviour', 'security', 'contract', 'proof'];
const CLASSES = BLOCKING.concat('record');
const REFUSALS = ['REFUTE', 'FAIL'];
const CONFIRMS = ['CONFIRM', 'PASS'];

const RECORD_FILES = /^(proposal|design|tasks|changed-files|files-modified|(evaluation|skeptic-design|skeptic-final)-[0-9]+)\.md$/;
const EVIDENCE_FILES = /^evidence\/.+\.(md|txt|log|json|png)$/;

class Refused extends Error {}

function git(root, args, env) {
  const childEnv = { ...process.env };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) {
    delete childEnv[name];
  }
  return execFileSync('git', ['-C', root].concat(args), {
    encoding: 'utf8', env: Object.assign(childEnv, env || {}),
    stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
  }).replace(/\n$/, '');
}

const tryGit = (root, args) => { try { return git(root, args); } catch { return ''; } };
const headOf = (root) => tryGit(root, ['rev-parse', '--verify', '-q', 'HEAD']);
const worktreeRoot = () => git(process.cwd(), ['rev-parse', '--show-toplevel']);
const mainCheckout = (root) => path.dirname(path.resolve(root, git(root, ['rev-parse', '--git-common-dir'])));

// The tree of everything in the worktree, tracked and untracked but not ignored,
// built in a temporary index so the real one is never touched.
function worktreeTree(root) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'concertino-tree-'));
  const env = { GIT_INDEX_FILE: path.join(dir, 'index') };
  try {
    if (headOf(root)) git(root, ['read-tree', 'HEAD'], env);
    git(root, ['add', '-A'], env);
    return git(root, ['write-tree'], env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// --- which files a `record` finding may name --------------------------------

const realOrNull = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const under = (file, dir) => file.startsWith(dir + path.sep);
const posix = (p) => p.split(path.sep).join('/');

// The first line is the ticket's own heading, `# <ID>: <title>`. A title that
// only mentions the id belongs to another ticket.
function namesTicket(ticketFile, ticket) {
  let first;
  try { first = fs.readFileSync(ticketFile, 'utf8').split('\n')[0]; } catch { return false; }
  const id = ticket.replace(/[^A-Za-z0-9_]/g, '\\$&');
  return new RegExp('^# ' + id + '(?=[: \\r]|$)', 'i').test(first);
}

// --- where a change folder is (CON-352) --------------------------------------

// Where the main checkout's config puts change folders: { has(rel) }, `rel`
// being a folder below the worktree (or its evidence copy), or { why } when that
// cannot be told. A change folder matches `specProvider.changeDir` segment by
// segment, or is a folder directly in its `archive`.
function changeFolders(main) {
  let spec;
  try {
    spec = JSON.parse(fs.readFileSync(path.join(main, 'concertino.config.json'), 'utf8')).specProvider || {};
  } catch {
    return { why: 'the main checkout\'s concertino.config.json cannot be read' };
  }
  const template = String(spec.changeDir || defaultChangeDir(spec.kind)).replace(/^\.\//, '').replace(/\/+$/, '');
  const [fixed] = defaultIgnorePaths(template);
  if (!fixed) return { why: 'specProvider.changeDir gives no fixed folder' };
  const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const shape = template.split('/').map((s) => new RegExp('^' + s.split(/<[^>]*>/).map(literal).join('.+') + '$'));
  const archive = fixed.replace(/\/+$/, '') + '/archive';
  return {
    has(rel) {
      if (rel === archive) return false;
      const parts = rel.split('/');
      if (rel.startsWith(archive + '/') && parts.length === archive.split('/').length + 1) return true;
      return parts.length === shape.length && parts.every((p, i) => shape[i].test(p));
    },
  };
}

// The ticket's own ticket.md: directly in the folder, a regular file, no link.
function ownFolder(dir, ticket) {
  const file = path.join(dir, 'ticket.md');
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  return namesTicket(file, ticket);
}

// The ticket's change folder that holds `file`, below `top`, or null.
function changeFolderOf(file, top, ticket, folders) {
  if (folders.why) return null;
  for (let dir = path.dirname(file); under(dir, top); dir = path.dirname(dir)) {
    if (folders.has(posix(path.relative(top, dir))) && ownFolder(dir, ticket)) return dir;
  }
  return null;
}

// Is `file` (a real path below `top`) on the list, seen from its change's own
// folder?
function onChangeList(file, top, ticket, folders) {
  const dir = changeFolderOf(file, top, ticket, folders);
  if (dir === null) return false;
  const rel = posix(path.relative(dir, file));
  if (rel.split('/').includes('specs')) return false;
  return RECORD_FILES.test(rel) || EVIDENCE_FILES.test(rel);
}

// '' when a record finding may name `name`, else why not.
function recordProblem(name, { root, main, ticket }) {
  const real = realOrNull(path.resolve(root, name));
  if (real === null) return 'no such file';
  if (!fs.statSync(real).isFile()) return 'not a regular file';
  const folders = changeFolders(main);
  const why = 'not the change\'s own proposal, design, tasks, report or evidence'
    + (folders.why ? ` (no change folder is known: ${folders.why})` : '');
  for (const run of recordDirs(path.join(main, '.concertino', 'runs'), ticket)) {
    const evidence = path.join(run, 'evidence');
    if (!under(real, evidence)) continue;
    const rel = posix(path.relative(evidence, real));
    if (rel.split('/').includes('specs')) return why;
    if (rel === 'premise-validation.md' || /\.(log|png)$/.test(rel) || onChangeList(real, evidence, ticket, folders)) return '';
    return why;
  }
  const top = realOrNull(root);
  return top !== null && under(real, top) && onChangeList(real, top, ticket, folders) ? '' : why;
}

// --- round and "unchanged since" --------------------------------------------

// An executor that came back with a result: what a review before it read may
// have changed since, committed or not.
const executorReturned = (e) => e.kind === 'agent.return' && e.agent === 'executor'
  && e.outcome !== 'error' && e.outcome !== 'empty';

// The earlier rounds of one gate: the refusals since the last run.start that
// count as a verdict, grouped. At the final gate the refusals of one reviewed
// commit with no executor run between them are one round, and those of `head`
// since the last executor run are the current one.
function earlierRounds(events, dirs, { role, gate, head }) {
  const counted = withoutRepeats(events);
  const start = counted.map((e) => e.kind).lastIndexOf('run.start');
  if (start === -1) return [];
  const final = role === 'skeptic' && gate === 'final';
  const sha = (v) => (typeof v === 'string' ? v.toLowerCase() : '');
  const rounds = new Map();
  const since = counted.slice(start + 1);
  const all = since.filter(executorReturned).length;
  let runs = 0;
  since.forEach((e, i) => {
    if (executorReturned(e)) runs += 1;
    if (e.kind !== 'verdict' || e.role !== role || !REFUSALS.includes(e.verdict)) return;
    if (role === 'skeptic' && e.gate !== gate) return;
    if (reportProblem(e.ref, dirs)) return;
    const commit = final ? sha(e.head_sha) : '';
    if (commit && commit === sha(head) && runs === all) return;
    const key = commit ? commit + ' ' + runs : i;
    if (!rounds.has(key)) rounds.set(key, []);
    rounds.get(key).push(e);
  });
  return [...rounds.values()];
}

function runEvents(main, ticket) {
  try { return readEvents(path.join(main, '.concertino', 'runs', ticket, 'events.jsonl')); } catch { return []; }
}

function roundOf(main, ticket, role, gate, head) {
  const dirs = recordDirs(path.join(main, '.concertino', 'runs'), ticket);
  const rounds = earlierRounds(runEvents(main, ticket), dirs, { role, gate, head });
  const last = rounds.length ? rounds[rounds.length - 1][0] : null;
  return {
    round: rounds.length + 1,
    reports: [].concat(...rounds).map((e) => e.ref),
    since: last && typeof last.tree === 'string' ? last.tree : '',
  };
}

// --- whether the worktree was clean (CON-352) --------------------------------

// The ticket's own change folder, found as a record finding finds it, holds the
// planning files and reports, which are not committed yet. After the design gate
// its spec deltas are reviewed source. Judged on the path as written, because a
// deleted file has no real path.
const exemptFor = (root, ticket, folders, specsToo) => (printed) => {
  const file = path.join(root, Buffer.from(printed, 'latin1').toString());
  const dir = changeFolderOf(file, root, ticket, folders);
  return dir !== null && (specsToo || !posix(path.relative(dir, file)).split('/').includes('specs'));
};

// The runner own-worktree.cjs asks. The repository's fsmonitor command is never
// run.
const quietGit = (cwd, args) => {
  try { return { status: 0, stdout: git(cwd, ['-c', 'core.fsmonitor=false', ...args]) }; } catch { return { status: 1, stdout: '' }; }
};

// '' when the run's worktree is clean, else the first path, or why it could not
// be read. The worktree is the run's own, wherever the caller stands: a worktree
// of the main checkout, on the run's branch.
function dirtyOf(main, ticket, role, gate) {
  try {
    const start = runEvents(main, ticket).filter((e) => e.kind === 'run.start').pop();
    const recorded = start && start.worktree;
    if (typeof recorded !== 'string' || !recorded) return 'the run records no worktree';
    if (realOrNull(recorded) === null) return `the worktree is missing: ${recorded}`;
    const root = ownWorktree(quietGit, main, recorded);
    if (root === null) return `not a worktree of this project: ${recorded}`;
    if (!onBranch(quietGit, root, start.branch)) return `the worktree is not on the run's branch ${start.branch}`;
    const folders = changeFolders(main);
    const exempt = exemptFor(root, ticket, folders, role === 'skeptic' && gate === 'design');
    const found = dirtyEntry(root, exempt, { forVerdict: true });
    if (!found) return '';
    return found.file + (folders.why ? ` (no change folder is exempt: ${folders.why})` : '');
  } catch (e) {
    return e.message || 'not measured';
  }
}

const CLEAN = ',"clean":true';

// The fields, each with its leading comma. A passing verdict that will not count
// is said so at once.
function cleanFields(main, ticket, role, gate, verdict) {
  const dirty = Array.from(dirtyOf(main, ticket, role, gate)).slice(0, 200).join('');
  if (!dirty) return CLEAN;
  const then = CONFIRMS.includes(verdict) ? ': it will not count, so run that gate again with a new report' : '';
  console.error(`emit-event.sh: this verdict is recorded as not clean (${dirty})${then}`);
  return `,"clean":false,"dirty":${JSON.stringify(dirty)}`;
}

// --- what the emitter adds to a verdict --------------------------------------

function parseFinding(value) {
  const colon = value.indexOf(':');
  const cls = colon === -1 ? value : value.slice(0, colon);
  if (!CLASSES.includes(cls)) throw new Refused(`finding class '${cls}' is not one of ${CLASSES.join(', ')}`);
  const files = colon === -1 ? [] : value.slice(colon + 1).split(',').filter(Boolean);
  return files.length ? { class: cls, files } : { class: cls };
}

function checkFindings(verdict, findings, where, stack) {
  const blocking = findings.filter((f) => BLOCKING.includes(f.class));
  for (const f of findings.filter((x) => x.class === 'record')) {
    if (stack) throw new Refused('a stack review takes no record finding: keep the note in the report only');
    if (!f.files) throw new Refused('a record finding must name its file (record:<path>); one without a file takes a blocking class');
    for (const file of f.files) {
      const problem = recordProblem(file, where);
      if (problem) throw new Refused(`record finding on '${file}' refused: ${problem}. A finding on such a file takes a blocking class`);
    }
  }
  if (REFUSALS.includes(verdict) && !blocking.length) {
    throw new Refused(`a ${verdict} needs a finding=<class> of ${BLOCKING.join(', ')}; record findings alone do not refuse`);
  }
  if (CONFIRMS.includes(verdict) && blocking.length) {
    throw new Refused(`a ${verdict} cannot carry a blocking finding (${blocking.map((f) => f.class).join(', ')}); only record findings`);
  }
}

// The JSON fields, each with its leading comma, that the event gets.
function reviewFields(main, ticket, role, head, args) {
  const last = (key) => args.filter((a) => a.startsWith(key + '=')).map((a) => a.slice(key.length + 1)).pop() || '';
  const gate = role === 'skeptic' ? last('gate') : '';
  const verdict = last('verdict');
  const findings = planFixes.withFixes(args, parseFinding, { role, gate, verdict });
  let root = '';
  try { root = worktreeRoot(); } catch { root = process.cwd(); }
  const events = runEvents(main, ticket);
  const stack = stackMembers(events, ticket) !== null;
  checkFindings(verdict, findings, { root, main, ticket }, stack);
  let out = `,"round":${roundOf(main, ticket, role, gate, head).round},"findings":${JSON.stringify(findings)}`;
  const clean = cleanFields(main, ticket, role, gate, verdict);
  // CON-370: only the emitter says a refusal is carried, or a fix checked. A
  // review of a worktree that is not clean carries nothing.
  if (role === 'skeptic' && gate === 'design') {
    const dirs = recordDirs(path.join(main, '.concertino', 'runs'), ticket);
    out += `,"carried":${verdict === 'REFUTE' && clean === CLEAN
      && planFixes.carries(events, findings, last('ref'), (ref) => reportProblem(ref, dirs))}`;
  }
  if (role === 'evaluator' && ['PASS', 'FAIL'].includes(verdict)) {
    const isTest = (file) => planFixes.trackedTest((a) => git(root, a), head, file);
    out += `,"checked":${JSON.stringify(planFixes.checkedBy(args, planFixes.fixList(events), verdict, isTest))}`;
  }
  try { out += `,"tree":${JSON.stringify(worktreeTree(root))}`; } catch { /* no tree: the next round counts all as changed */ }
  return out + clean;
}

// --- snapshot and check-since ------------------------------------------------

// A commit object that no ref points at: the worktree's tree, with HEAD as its
// parent, so that check-since also sees what was committed afterwards.
function snapshot(root) {
  const head = headOf(root);
  const who = {
    GIT_AUTHOR_NAME: 'concertino', GIT_AUTHOR_EMAIL: 'concertino@invalid',
    GIT_COMMITTER_NAME: 'concertino', GIT_COMMITTER_EMAIL: 'concertino@invalid',
  };
  const args = ['commit-tree', '--no-gpg-sign', worktreeTree(root), '-m', 'concertino snapshot'];
  return git(root, head ? args.concat('-p', head) : args, who);
}

const changed = (root, from, to) =>
  git(root, ['diff', '--no-renames', '--ignore-submodules=none', '--name-only', '-z', from, to]).split('\0').filter(Boolean);

// One line per changed path that a record finding may not name. A path counts
// when the worktree differs from the snapshot, or when a commit made since then
// holds something else than the snapshot did.
function checkSince(root, main, ticket, id) {
  git(root, ['rev-parse', '--verify', '-q', id + '^{commit}']);
  const base = git(root, ['rev-parse', '--verify', '-q', id + '^']);
  const now = worktreeTree(root);
  const committed = new Set(changed(root, base, 'HEAD'));
  const unlike = changed(root, id, 'HEAD').filter((p) => committed.has(p));
  const bad = [];
  for (const file of new Set(changed(root, id, now).concat(unlike))) {
    const trees = unlike.includes(file) ? [now, 'HEAD'] : [now];
    const regular = trees.every((tree) => /^100/.test(git(root, ['ls-tree', tree, '--', file])));
    const problem = regular ? recordProblem(file, { root, main, ticket }) : 'deleted, or not a regular file';
    if (problem) bad.push(`${file}: ${problem}`);
  }
  return bad;
}

// --- command line -------------------------------------------------------------

const USAGE = 'usage: verdict-findings.cjs round <TICKET> <role> [gate] | snapshot | check-since <TICKET> <id>';

function main(argv) {
  const [mode, ...rest] = argv;
  if (mode === 'emit') {
    const [mainRoot, ticket, role, head, ...args] = rest;
    process.stdout.write(reviewFields(mainRoot, ticket, role, head, args));
    return 0;
  }
  if (mode === 'clean') {
    const [mainRoot, ticket, role, verdict = '', gate = ''] = rest;
    process.stdout.write(cleanFields(mainRoot, ticket, role, gate, verdict));
    return 0;
  }
  if (mode === 'snapshot' && !rest.length) {
    process.stdout.write(snapshot(worktreeRoot()) + '\n');
    return 0;
  }
  if (mode === 'round' && rest.length >= 2) {
    const [given, role, gate = ''] = rest;
    const ticket = canonicalIn(path.resolve(__dirname, '..'), given);
    if (!['skeptic', 'evaluator'].includes(role) || (role === 'skeptic' && !['design', 'final'].includes(gate))) {
      throw new Refused(USAGE);
    }
    const root = worktreeRoot();
    const found = roundOf(mainCheckout(root), ticket.toUpperCase(), role, gate, headOf(root));
    const known = found.since && tryGit(root, ['cat-file', '-t', found.since]) === 'tree';
    const lines = [`ROUND ${found.round}`].concat(found.reports.map((r) => `REPORT ${r}`));
    lines.push(`SINCE ${known ? found.since : 'none'}`, `NOW ${worktreeTree(root)}`);
    process.stdout.write(lines.join('\n') + '\n');
    return 0;
  }
  if (mode === 'check-since' && rest.length === 2) {
    const root = worktreeRoot();
    const ticket = canonicalIn(path.resolve(__dirname, '..'), rest[0]);
    const bad = checkSince(root, mainCheckout(root), ticket.toUpperCase(), rest[1]);
    process.stdout.write(bad.length ? bad.map((l) => `FAIL ${l}\n`).join('') : 'OK\n');
    return bad.length ? 1 : 0;
  }
  throw new Refused(USAGE);
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`verdict-findings: ${e instanceof Refused ? e.message : (e.stderr || e.message)}`);
    process.exitCode = 2;
  }
}

module.exports = {
  BLOCKING, CLASSES, executorReturned, namesTicket, recordProblem, earlierRounds, snapshot, checkSince, worktreeTree,
  worktreeRoot, mainCheckout,
};
