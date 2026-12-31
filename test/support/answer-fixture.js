'use strict';
// CON-216: shared fixture for the tests of `concertino answer` and the
// escalation list. A fixture is a throwaway git repo with an emit-event.sh
// rendered into scripts/concertino/ (the current one, or the frozen older one).

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./tmp');

const REPO = path.resolve(__dirname, '..', '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const NEW_SCRIPTS = path.join(REPO, 'core', 'scripts');
const OLD_SCRIPTS = path.join(REPO, 'test', 'scripts', 'fixtures', 'old-emit-event');

function installScript(root, src) {
  const dest = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(path.join(dest, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(src, 'emit-event.sh'), path.join(dest, 'emit-event.sh'));
  fs.chmodSync(path.join(dest, 'emit-event.sh'), 0o755);
  for (const f of fs.readdirSync(path.join(src, 'lib'))) {
    if (f === 'auditor-lease.sh' || f === 'now-ms.sh') fs.copyFileSync(path.join(src, 'lib', f), path.join(dest, 'lib', f));
  }
}

// opts: old (frozen older script), name (sub-directory, e.g. one with a space),
// noScript, noGit.
function newRoot(opts) {
  const o = opts || {};
  const base = mkTmpDir('concertino-ans-');
  const dir = o.name ? path.join(base, o.name) : base;
  fs.mkdirSync(dir, { recursive: true });
  if (!o.noScript) installScript(dir, o.old ? OLD_SCRIPTS : NEW_SCRIPTS);
  if (!o.noGit) {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir });
  }
  return dir;
}

// A linked worktree of `root`, as a live lane works in. Its own scripts/ copy
// is created too, since a real worktree has the tracked scripts checked out.
function newWorktree(root) {
  // CON-368: in a folder of its own, so that it is removed with that folder.
  const wt = path.join(mkTmpDir('concertino-lane-'), 'lane-' + path.basename(root));
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'lane-' + Date.now(), wt], { cwd: root });
  return wt;
}

function answer(root, args, o) {
  const opts = o || {};
  const argv = [BIN, 'answer'].concat(args);
  if (!opts.noOut) argv.push('--out=' + (opts.out || root));
  const r = spawnSync('node', argv, { cwd: opts.cwd || root, encoding: 'utf8' });
  return { out: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

function script(root) { return path.join(root, 'scripts', 'concertino', 'emit-event.sh'); }

// A real raise through the real script, never blocking.
function raise(root, ticket, args) {
  execFileSync(script(root), ['escalation', '--raise-only', 'ticket=' + ticket, 'role=orchestrator'].concat(args || ['question=q', 'options=approve,deny']), { cwd: root });
  const raised = events(root, ticket).filter((e) => e.kind === 'escalation.raised');
  return raised[raised.length - 1].escalation_id;
}

const SUBS = JSON.stringify([{ question: 'first?', options: ['y', 'n'] }, { question: 'second?', options: ['y', 'n'] }]);

function runDir(root, ticket) { return path.join(root, '.concertino', 'runs', ticket.toUpperCase()); }

function events(root, ticket) {
  const p = path.join(runDir(root, ticket), 'events.jsonl');
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

function append(root, ticket, obj) {
  fs.mkdirSync(runDir(root, ticket), { recursive: true });
  fs.appendFileSync(path.join(runDir(root, ticket), 'events.jsonl'), JSON.stringify(obj) + '\n');
}

// Every file of the run directory (relative path -> bytes), to prove a refusal
// wrote nothing.
function snapshot(root, ticket) {
  const out = {};
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + '/');
      else out[rel + e.name] = fs.readFileSync(path.join(d, e.name), 'utf8');
    }
  };
  walk(runDir(root, ticket), '');
  return out;
}

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

function answered(root, ticket) { return events(root, ticket).filter((e) => e.kind === 'escalation.answered'); }

// The `concertino answer ...` lines of a refusal message, ready to run.
function printedCommands(out) {
  return out.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('concertino answer '));
}

// Runs one printed command through sh, with `concertino` mapped to this repo.
function runPrinted(cmd, cwd) {
  const r = spawnSync('sh', ['-c', 'node ' + JSON.stringify(BIN) + cmd.slice('concertino'.length)], { cwd, encoding: 'utf8' });
  return { out: (r.stdout || '') + (r.stderr || ''), status: r.status };
}

module.exports = {
  BIN, REPO, NEW_SCRIPTS, OLD_SCRIPTS, SUBS, newRoot, newWorktree, answer, script, raise, events, append,
  snapshot, readJson, answered, runDir, printedCommands, runPrinted, installScript,
};
