'use strict';

// The state `decide` reads, taken from the run's log, git and the gate scripts
// of the project at `root`. It reads and writes nothing else, and fetches
// nothing. Anything it cannot establish becomes `problem`, never a guess.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { loadConfig } = require('../config');
const { childEnv } = require('../ask/common');
const { readEvents } = require('../../core/scripts/lib/run-facts.cjs');
const gateVerdicts = require('../../core/scripts/lib/gate-verdicts.cjs');
const { withoutRepeats } = require('../../core/scripts/lib/verdict-repeats.cjs');
const { safe, absent, neutral } = require('./safe');
const planning = require('./planning');
const { recordProblem } = require('../../core/scripts/lib/verdict-findings.cjs');

const PLANNING_ROOT = 'openspec';
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;

function exec(cmd, args, cwd, input) {
  const r = spawnSync(cmd, args, { cwd, input, env: childEnv(), encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.error || r.status === null ? -1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
// fsmonitor runs a command named by the repository's config: never here.
const git = (cwd, args, input) => exec('git', ['-c', 'core.fsmonitor=false', ...args], cwd, input);

const real = (file) => { try { return fs.realpathSync(file); } catch { return null; } };

// The run's worktree with links resolved, when it is a worktree of the project
// at `root`, else null. It comes from the log, and git run inside a directory
// obeys that repository's config, so this is settled from `root` and from the
// directory's own `.git` file before any command runs there.
function ownWorktree(root, recorded) {
  const found = real(recorded);
  if (!found) return null;
  const listed = git(root, ['worktree', 'list', '--porcelain', '-z']);
  if (listed.status !== 0) return null;
  const known = listed.stdout.split('\0').filter((l) => l.startsWith('worktree ')).map((l) => real(l.slice(9)));
  if (!known.includes(found)) return null;
  if (found === real(root)) return found;
  // Still listed is not enough: the directory may since hold another repository.
  const common = git(root, ['rev-parse', '--git-common-dir']);
  const own = common.status === 0 ? real(path.resolve(root, common.stdout.trim())) : null;
  let link = '';
  try { link = fs.readFileSync(path.join(found, '.git'), 'utf8'); } catch { return null; }
  const target = /^gitdir: (.+?)\r?\n?$/.exec(link);
  const gitDir = target && real(path.resolve(found, target[1]));
  return own && gitDir && gitDir.startsWith(path.join(own, 'worktrees') + path.sep) ? found : null;
}

// The project's rendered copy of a script, else the one this package ships.
function script(root, name) {
  const own = path.join(root, 'scripts', 'concertino', name);
  return fs.existsSync(own) ? own : path.join(__dirname, '..', '..', 'core', 'scripts', name);
}

function baseRef(root) {
  let project = {};
  const file = path.join(root, 'concertino.config.json');
  try { if (fs.existsSync(file)) project = loadConfig(file).project || {}; } catch { /* the defaults */ }
  return (project.baseRemote || 'origin') + '/' + (project.baseBranch || 'main');
}

function resolveSpeed(root, start) {
  const r = exec(script(root, 'resolve-speed.sh'), [start.speed || 'default'], root);
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

// `run` is { root, ticket }: without it no owner's answer clears a gate.
function gateStatus(events, dirs, run) {
  const out = {};
  for (const gate of gateVerdicts.GATES) {
    out[gate.id] = gateVerdicts.judge(events, dirs, gate, run).split('|')[2];
  }
  return out;
}

// What a reviewer may not be sent over: anything uncommitted outside the change
// folders, or an uncommitted spec delta inside one. null: git cannot say.
// CON-352 replaces this with its own definition of a clean worktree.
function uncommitted(worktree) {
  const changes = PLANNING_ROOT + '/changes';
  const found = [['.', ':(exclude)' + changes], [':(glob)' + changes + '/**/specs/**']].map((paths) =>
    // Without the option, status may rewrite the index; `next` writes nothing.
    // Every untracked file: a collapsed directory would hide what is excluded.
    git(worktree, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--', ...paths]));
  return found.some((r) => r.status !== 0) ? null : found.some((r) => r.stdout.trim() !== '');
}

const reviewOf = (role, gate) => (e) => e.kind === 'verdict' && e.role === role && (!gate || e.gate === gate);
const REVIEWS = [['evaluator', null], ['skeptic', 'final']];

// The role of a review verdict of this run whose `head_sha` is present and is
// not a commit id, or null. The gate script reads that field from the log and
// hands it to git itself, and which verdict it reads is not the last line of
// the log (it drops repeats first), so none may be of another shape.
function badCommit(events) {
  const run = events.slice(events.map((e) => e.kind).lastIndexOf('run.start') + 1);
  const found = REVIEWS.find(([role, gate]) => run.filter(reviewOf(role, gate))
    .some((e) => !absent(e.head_sha) && !safe('commit', e.head_sha)));
  return found ? found[0] : null;
}

// The commit of the latest verdict of a review, taken as the gate script takes it.
function passSha(events, role, gate) {
  const found = withoutRepeats(events).filter(reviewOf(role, gate)).pop();
  return found ? found.head_sha : '';
}

function gather(root, ticket) {
  const state = {
    ticket, events: [], gates: { design: 'missing', evaluator: 'missing', final: 'missing' },
    covered: { evaluator: false, final: false }, tree: { dirty: false, hasCode: false },
    limits: { evaluator: 0, final: 0 }, secondReview: false, models: {}, head: '', worktree: '', branch: '',
    changedSince: () => null, isBehind: () => false, hasReport: () => false, ownerCleared: () => null, problem: null,
    planningChanges: () => null, recordProblem: () => 'not checked', archivedSince: () => false,
    ports: {}, debugAttempts: null, cleanWorktree: false,
  };
  const problem = (why) => Object.assign(state, { problem: why });
  if (!TICKET_RE.test(ticket)) return problem('not a ticket id: ' + ticket);
  const runs = path.join(root, '.concertino', 'runs');
  const lines = readEvents(path.join(runs, ticket.toUpperCase(), 'events.jsonl')).map(neutral);
  state.events = lines.map((l) => l.event);
  const dirs = gateVerdicts.recordDirs(runs, ticket);
  state.gates = gateStatus(state.events, dirs, { root, ticket });
  // The gate check's own rule for "did the owner clear the verdict at events[at]".
  state.ownerCleared = (events, at, id) => {
    const found = gateVerdicts.ownerAnswer(events, at, gateVerdicts.GATES.find((g) => g.id === id), { root, ticket });
    return found.sha ? found : null;
  };
  state.hasReport = (ev) => !gateVerdicts.reportProblem(ev.ref, dirs);
  // The gate script would read the raw line: it is not run.
  if (lines.some((l) => l.crafted)) {
    return Object.assign(problem('the run\'s record holds a crafted object in a log field'), { crafted: true });
  }

  const start = state.events.filter((e) => e.kind === 'run.start').pop();
  if (!start || state.events.slice(state.events.lastIndexOf(start)).some((e) => e.kind === 'run.end')) return state;
  // Kept here until it is proven: no answer names a path that was not.
  const recorded = typeof start.worktree === 'string' ? start.worktree : '';
  state.ports = { dev_port: start.dev_port, backend_port: start.backend_port };
  state.branch = typeof start.branch === 'string' ? start.branch : '';
  // Held to a shape before git or a script is run with them.
  for (const [field, shape] of [['worktree', 'worktree'], ['speed', 'speed']]) {
    if (start[field] !== undefined && start[field] !== '' && !safe(shape, start[field])) {
      return problem('run.start holds an unsafe value in ' + field);
    }
  }
  if (!recorded || !fs.existsSync(recorded)) return problem('the run\'s worktree is missing, or none is recorded');
  const own = ownWorktree(root, recorded);
  if (!own) return problem('the run\'s worktree is not a worktree of this project');
  // Any worktree of the project passes the check above, another run's too.
  const on = git(own, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  if (state.branch && (on.status !== 0 || on.stdout.trim() !== state.branch)) {
    return problem('the run\'s worktree is not on the run\'s branch');
  }
  state.worktree = own;
  const bad = badCommit(state.events);
  if (bad) return problem('a ' + bad + ' verdict of this run names no commit id');
  const head = git(state.worktree, ['rev-parse', 'HEAD']);
  if (head.status !== 0) return problem('git cannot read HEAD of the worktree');
  state.head = head.stdout.trim();

  const speed = resolveSpeed(root, start);
  if (!speed) return problem('the budgets of speed ' + (start.speed || 'default') + ' could not be resolved (resolve-speed.sh)');
  state.limits = { evaluator: speed.budgets.executionCycles, final: speed.budgets.skepticFinalRounds };
  state.secondReview = !!speed.secondFinalGateSkeptic;
  state.models = speed.models || {};
  state.debugAttempts = speed.budgets.debugAttempts;
  state.cleanWorktree = !!speed.evaluatorCleanWorktree;

  const read = planning.reader(own, (args, input) => git(own, args, input));
  state.planningChanges = read.planningChanges;
  state.archivedSince = (tree) => read.archivedSince(tree, ticket);
  // As `check-since`: a link is judged as itself, not as the file it points at.
  const isFile = (file) => { try { return fs.lstatSync(path.join(own, file)).isFile(); } catch { return false; } };
  state.recordProblem = (file) => (isFile(file)
    ? recordProblem(file, { root: own, main: root, ticket: ticket.toUpperCase() })
    : 'deleted, or not a regular file');

  const code = ['--', '.', ':(exclude)' + PLANNING_ROOT];
  const dirty = uncommitted(own);
  if (dirty === null) return problem('git status failed in the worktree');
  state.tree.dirty = dirty;
  const base = baseRef(root);
  const committed = git(state.worktree, ['diff', '--quiet', '--end-of-options', base + '...HEAD', ...code]);
  if (committed.status !== 0 && committed.status !== 1) return problem('git cannot compare HEAD with ' + base);
  state.tree.hasCode = committed.status === 1;
  // null: the commit cannot be read, which is not the same as "changed".
  const differs = (sha, paths) => {
    // Only a commit id reaches git, and never where an option is read.
    if (!safe('commit', sha)) return null;
    const r = git(state.worktree, ['diff', '--quiet', '--end-of-options', sha, 'HEAD', ...paths]);
    return r.status === 0 ? false : (r.status === 1 ? true : null);
  };
  state.changedSince = (sha) => differs(sha, code);
  state.isBehind = (sha) => safe('commit', sha)
    && git(state.worktree, ['merge-base', '--is-ancestor', '--end-of-options', sha, 'HEAD']).status === 0;

  // Whether a passing verdict still covers HEAD is the gate script's rule. It
  // judges only when the gates before are good; otherwise a plain diff does.
  const ok = (id) => state.gates[id] === 'ok';
  const reviews = [['evaluator', 'evaluator', null], ['final', 'skeptic', 'final']];
  // CON-339: an owner's override covers only the code it was about. `covers`
  // mode compares every cleared gate, whatever else is missing or refused.
  if (reviews.some(([id]) => state.gates[id] === 'override')) {
    const args = [state.worktree, ticket, PLANNING_ROOT, state.head, base, 'covers'];
    const r = exec(script(root, 'check-gate-verdicts.sh'), args, state.worktree);
    if (![0, 4].includes(r.status)) {
      return problem('check-gate-verdicts.sh could not judge the owner\'s override (run `concertino sync`)');
    }
    // Covered only where the script says it compared the gate: a silence, as for
    // a gate the project's copy judges refused, is never read as covered.
    const compared = r.stdout.split('\n');
    for (const [id, role] of reviews) {
      if (!ok(id) && state.gates[id] !== 'override') continue;
      state.covered[id] = compared.includes('COVERED ' + role);
      if (!state.covered[id] && !r.stderr.includes('STALE ' + role + ' ')) {
        return problem('check-gate-verdicts.sh did not compare the ' + id + ' gate that was cleared (run `concertino sync`)');
      }
    }
  } else if (ok('evaluator')) {
    const args = [state.worktree, ticket, PLANNING_ROOT, state.head, base];
    if (!ok('final')) args.push('offer');
    const r = exec(script(root, 'check-gate-verdicts.sh'), args, state.worktree);
    // 0 passed, 1 a gate failed, 4 stale. Anything else: it judged nothing.
    if (![0, 1, 4].includes(r.status)) return problem('check-gate-verdicts.sh did not run');
    // Where it judged no staleness, the whole tree must be the reviewed one:
    // that also sees a spec change, which the code paths alone would miss.
    const covers = (role, sha) => (r.stderr.includes('STALE ' + role + ' ') ? false
      : (r.status !== 1 || differs(sha, []) === false));
    state.covered.evaluator = covers('evaluator', passSha(state.events, 'evaluator'));
    if (ok('final')) state.covered.final = covers('skeptic', passSha(state.events, 'skeptic', 'final'));
  }
  return state;
}

module.exports = { gather, gateStatus, badCommit, passSha };
