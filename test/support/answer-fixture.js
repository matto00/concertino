'use strict';
// A throwaway git repo with the current emit-event.sh rendered into
// scripts/concertino/, for tests of what a raise and the CLI leave in a run.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./tmp');

const REPO = path.resolve(__dirname, '..', '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const SCRIPTS = path.join(REPO, 'core', 'scripts');

function newRoot() {
  const dir = mkTmpDir('concertino-ans-');
  const dest = path.join(dir, 'scripts', 'concertino');
  fs.mkdirSync(path.join(dest, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(SCRIPTS, 'emit-event.sh'), path.join(dest, 'emit-event.sh'));
  fs.chmodSync(path.join(dest, 'emit-event.sh'), 0o755);
  for (const f of ['auditor-lease.sh', 'now-ms.sh']) {
    fs.copyFileSync(path.join(SCRIPTS, 'lib', f), path.join(dest, 'lib', f));
  }
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir });
  return dir;
}

function script(root) { return path.join(root, 'scripts', 'concertino', 'emit-event.sh'); }

// A real raise through the real script. Returns the raise's escalation id.
function raise(root, ticket) {
  execFileSync(script(root), ['escalation', '--raise-only', 'ticket=' + ticket, 'role=orchestrator', 'question=q', 'options=approve,deny'], { cwd: root });
  const raised = events(root, ticket).filter((e) => e.kind === 'escalation.raised');
  return raised[raised.length - 1].escalation_id;
}

function runDir(root, ticket) { return path.join(root, '.concertino', 'runs', ticket.toUpperCase()); }

function events(root, ticket) {
  const p = path.join(runDir(root, ticket), 'events.jsonl');
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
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

module.exports = { BIN, newRoot, script, raise, events, runDir, snapshot };
