'use strict';

// The state `decide` reads, taken from the run's log, git and the gate scripts
// of the project at `root`. It reads and writes nothing else, and fetches
// nothing. Anything it cannot establish becomes `problem`, never a guess.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { defaultChangeDir } = require('../../core/scripts/lib/merge-settings.cjs');
const { ignorePathError } = require('../../core/scripts/lib/gate-records.cjs');
const { childEnv } = require('../ask/common');
const { readEvents } = require('../../core/scripts/lib/run-facts.cjs');
const gateVerdicts = require('../../core/scripts/lib/gate-verdicts.cjs');
const { withoutRepeats } = require('../../core/scripts/lib/verdict-repeats.cjs');
const planFixes = require('../../core/scripts/lib/plan-fixes.cjs');
const { ownWorktree, onBranch } = require('../../core/scripts/lib/own-worktree.cjs');
const { SHAPES, safe, absent, neutral } = require('./safe');
const planning = require('./planning');
const { isNewDelivery } = require('./plan');
const { recordProblem, namesTicket } = require('../../core/scripts/lib/verdict-findings.cjs');
const { missingFields, extractFieldAnswers } = require('../../core/scripts/lib/field-answers.js');

const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;

function exec(cmd, args, cwd, input) {
  const r = spawnSync(cmd, args, { cwd, input, env: childEnv(), encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.error || r.status === null ? -1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
// fsmonitor runs a command named by the repository's config: never here.
const git = (cwd, args, input) => exec('git', ['-c', 'core.fsmonitor=false', ...args], cwd, input);

// The project's rendered copy of a script, else the one this package ships.
function script(root, name) {
  const own = path.join(root, 'scripts', 'concertino', name);
  return fs.existsSync(own) ? own : path.join(__dirname, '..', '..', 'core', 'scripts', name);
}

// The main checkout's config as written, as the scripts read it. With no file,
// an openspec project; null when the file is there and cannot be read.
function configOf(root) {
  const file = path.join(root, 'concertino.config.json');
  if (!fs.existsSync(file)) return { specProvider: { kind: 'openspec' } };
  try {
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    return config && typeof config === 'object' ? config : null;
  } catch { return null; }
}

function baseRef(config) {
  const project = config.project || {};
  return (project.baseRemote || 'origin') + '/' + (project.baseBranch || 'main');
}

// Where the plan lives: `changes`, the folder of change folders, and `root`, the
// folder that holds no code. Only openspec's own layout keeps its whole root for
// plans: elsewhere tests and source sit beside the change folders (`spec/`,
// `src/`), so `root` is the change folders alone. null when that is not a plain
// folder of the repository.
function planningPlace(config) {
  const spec = config.specProvider || { kind: 'none' };
  const dir = String(spec.changeDir || defaultChangeDir(spec.kind)).replace(/^\.\//, '').replace(/\/+$/, '');
  const changes = path.posix.dirname(dir);
  return ignorePathError(changes) ? null : { root: changes === 'openspec/changes' ? 'openspec' : changes, changes };
}

function resolveSpeed(root, start) {
  const r = exec(script(root, 'resolve-speed.sh'), [start.speed || 'default'], root);
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

// The text of a regular file, else null.
function read(file) {
  try { return fs.lstatSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null; } catch { return null; }
}

const PREMISE = {
  'Verdict:': /^(no-drift|minor-staleness|material-drift)$/,
  'Type:': /^(feature|design)$/,
  'Branch:': SHAPES.branch,
  'Speed:': /^(fast|default|slow)$/,
  'Agent merge:': /^(true|false)$/,
};

// The premise record (CON-343), or null when any part of it is not usable: its
// branch and speed go into a command.
function premiseOf(text, ticket) {
  const heading = '## Premise Validation';
  const at = text === null ? -1 : text.indexOf(heading);
  if (at === -1) return null;
  const rest = text.slice(at + heading.length);
  const end = rest.search(/\n##\s/);
  const section = end === -1 ? rest : rest.slice(0, end);
  const fields = ['Claims checked:', 'Already-done scope:', 'Sibling collisions:', ...Object.keys(PREMISE)];
  if (missingFields(section, fields, new Set(['tbd', 'n/a', 'na', 'todo', ''])).length) return null;
  const said = extractFieldAnswers(section, fields);
  if (Object.entries(PREMISE).some(([field, shape]) => !shape.test(said.get(field)))) return null;
  const branch = said.get('Branch:');
  if (!branch.endsWith('/' + ticket) || branch.includes('..')) return null;
  return {
    verdict: said.get('Verdict:'), type: said.get('Type:'), branch, speed: said.get('Speed:'),
    agentMerge: said.get('Agent merge:') === 'true',
  };
}

// `design-triage.md`: a line `- <question>: <answer> -> <what>` for each, and one
// `Outcome:` line that agrees with them. Anything else is null.
function triageOf(text) {
  if (text === null) return null;
  const lines = text.split(/\r?\n/);
  const said = lines.filter((l) => l.startsWith('- '))
    .map((l) => / -> (fold-in|discard|standalone [A-Za-z#][A-Za-z0-9_-]*[0-9])\s*$/.exec(l));
  const outcomes = lines.filter((l) => l.startsWith('Outcome:'));
  if (!said.length || said.some((s) => !s) || outcomes.length !== 1) return null;
  const outcome = outcomes[0].slice('Outcome:'.length).trim();
  return outcome === (said.some((s) => s[1] === 'fold-in') ? 'build' : 'no-code') ? { outcome } : null;
}

// The ticket's change folder in the worktree, else its latest archived one.
function changeFolder(place, worktree, ticket) {
  const parent = path.join(worktree, place.changes);
  const within = (folder) => {
    let names = [];
    try { names = fs.readdirSync(folder); } catch { return []; }
    return names.sort().filter((n) => n !== 'archive').map((n) => path.join(folder, n)).filter((d) => {
      const file = path.join(d, 'ticket.md');
      return read(file) !== null && namesTicket(file, ticket);
    });
  };
  return within(parent)[0] || within(path.join(parent, 'archive')).pop() || null;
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
// This only decides what runs next. What a verdict records, and what the gates
// count, is the stricter measurement of verdict-findings.cjs (CON-352).
function uncommitted(worktree, changes) {
  const found = [['.', ':(exclude)' + changes], [':(glob)' + changes + '/**/specs/**']].map((paths) =>
    // Without the option, status may rewrite the index; `next` writes nothing.
    // Every untracked file: a collapsed directory would hide what is excluded.
    // A submodule .gitmodules says to ignore is uncommitted work all the same.
    git(worktree, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none',
      '--', ...paths]));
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
    premise: null, premisePath: null, changeDir: '', planned: false, triage: null,
  };
  const problem = (why) => Object.assign(state, { problem: why });
  if (!TICKET_RE.test(ticket)) return problem('not a ticket id: ' + ticket);
  const runs = path.join(root, '.concertino', 'runs');
  const lines = readEvents(path.join(runs, ticket.toUpperCase(), 'events.jsonl')).map(neutral);
  state.events = lines.map((l) => l.event);
  const dirs = gateVerdicts.recordDirs(runs, ticket);
  state.gates = gateStatus(state.events, dirs, { root, ticket });
  // CON-370: carried plan fixes the latest code review does not record as checked.
  const runStart = state.events.map((e) => e.kind).lastIndexOf('run.start');
  const review = gateVerdicts.verdictsOf(state.events.slice(runStart + 1), 'evaluator', null).pop();
  state.uncheckedFixes = planFixes.unchecked(state.events, review, dirs);
  // The gate check's own rule for "did the owner clear the verdict at events[at]".
  state.ownerCleared = (events, at, id) => {
    const found = gateVerdicts.ownerAnswer(events, at, gateVerdicts.GATES.find((g) => g.id === id), { root, ticket });
    return found.sha ? found : null;
  };
  state.hasReport = (ev) => !gateVerdicts.reportProblem(ev.ref, dirs);
  // CON-343: setup reads this before there is a run.start.
  const premisePath = path.join(runs, ticket.toUpperCase(), 'evidence', 'premise-validation.md');
  state.premise = premiseOf(read(premisePath), ticket.toUpperCase());
  state.premisePath = state.premise ? premisePath : null;
  // The gate script would read the raw line: it is not run.
  if (lines.some((l) => l.crafted)) {
    return Object.assign(problem('the run\'s record holds a crafted object in a log field'), { crafted: true });
  }

  const start = state.events.filter((e) => e.kind === 'run.start').pop();
  // The last run's worktree is not read once it ended or a new delivery began.
  if (!start || state.events.slice(state.events.lastIndexOf(start)).some((e) => e.kind === 'run.end' || isNewDelivery(e))) {
    return state;
  }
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
  const own = ownWorktree(git, root, recorded);
  if (!own) return problem('the run\'s worktree is not a worktree of this project');
  if (!onBranch(git, own, state.branch)) return problem('the run\'s worktree is not on the run\'s branch');
  state.worktree = own;
  const bad = badCommit(state.events);
  if (bad) return problem('a ' + bad + ' verdict of this run names no commit id');
  const head = git(state.worktree, ['rev-parse', 'HEAD']);
  if (head.status !== 0) return problem('git cannot read HEAD of the worktree');
  state.head = head.stdout.trim();

  const speed = resolveSpeed(root, start);
  if (!speed) return problem('the budgets of speed ' + (start.speed || 'default') + ' could not be resolved (resolve-speed.sh)');
  state.limits = {
    design: speed.budgets.skepticDesignRounds,
    evaluator: speed.budgets.executionCycles,
    final: speed.budgets.skepticFinalRounds,
  };
  state.secondReview = !!speed.secondFinalGateSkeptic;
  state.models = speed.models || {};
  state.debugAttempts = speed.budgets.debugAttempts;
  state.cleanWorktree = !!speed.evaluatorCleanWorktree;

  const config = configOf(root);
  if (!config) return problem('the main checkout\'s concertino.config.json cannot be read');
  const place = planningPlace(config);
  if (!place) return problem('specProvider names no usable planning folder in concertino.config.json');
  state.planningRoot = place.root;
  const reader = planning.reader(own, (args, input) => git(own, args, input), place);
  state.planningChanges = reader.planningChanges;
  state.archivedSince = (tree) => reader.archivedSince(tree, ticket);
  const folder = changeFolder(place, own, ticket);
  if (folder) {
    state.changeDir = folder;
    state.planned = read(path.join(folder, 'workflow-state.md')) !== null;
    const file = path.join(folder, 'design-triage.md');
    const triage = triageOf(read(file));
    state.triage = triage && Object.assign(triage, { path: file });
  }
  // As `check-since`: a link is judged as itself, not as the file it points at.
  const isFile = (file) => { try { return fs.lstatSync(path.join(own, file)).isFile(); } catch { return false; } };
  state.recordProblem = (file) => (isFile(file)
    ? recordProblem(file, { root: own, main: root, ticket: ticket.toUpperCase() })
    : 'deleted, or not a regular file');

  const code = ['--', '.', ':(exclude)' + place.root];
  const dirty = uncommitted(own, place.changes);
  if (dirty === null) return problem('git status failed in the worktree');
  state.tree.dirty = dirty;
  const outside = git(own, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all',
    '--ignore-submodules=none', ...code]);
  if (outside.status !== 0) return problem('git status failed in the worktree');
  state.tree.outside = outside.stdout.trim() !== '';
  const base = baseRef(config);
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
    const args = [state.worktree, ticket, place.root, state.head, base, 'covers'];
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
    const args = [state.worktree, ticket, place.root, state.head, base];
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
