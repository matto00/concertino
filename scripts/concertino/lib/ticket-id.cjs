// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ticket-id.cjs (the next sync overwrites local edits)
'use strict';
// CON-308: on a GitHub project `#12`, `12`, `GH-12` and `gh-12` name one issue,
// and runs are filed under `GH-12`. Linear and local projects keep every id as
// it is given.
//
// node ticket-id.cjs <id>    prints the id as this project files it
// node ticket-id.cjs --kind  prints `github`, or nothing

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const NUMBER_RE = /^(?:#|gh-)?([1-9][0-9]*)$/i;

// The issue number an id names, or null. Another tracker's id names none.
function issueNumber(id) {
  const m = NUMBER_RE.exec(String(id));
  return m ? m[1] : null;
}

// Never refuses: what names no issue is returned as given.
function canonicalTicketId(id, kind) {
  const n = kind === 'github' ? issueNumber(id) : null;
  return n === null ? id : 'GH-' + n;
}

// The project's scripts/concertino/.concertino.env carries the kind for a GitHub
// project only. The file is gitignored, so a hand-made worktree has the scripts
// without it: then the main checkout's is read. It is matched, never sourced.
function envFile(scriptsDir) {
  const own = path.join(scriptsDir, '.concertino.env');
  if (fs.existsSync(own)) return own;
  const env = Object.assign({}, process.env);
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  let common;
  try {
    common = execFileSync('git', ['-C', scriptsDir, 'rev-parse', '--git-common-dir'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\n$/, '');
  } catch {
    return null;
  }
  return path.join(path.dirname(path.resolve(scriptsDir, common)), 'scripts', 'concertino', '.concertino.env');
}

function kindOf(scriptsDir) {
  const file = envFile(scriptsDir);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (file === null || e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
  return /^CONCERTINO_TICKET_KIND='github'$/m.test(text) ? 'github' : null;
}

// The id as the project whose scripts are in `scriptsDir` files it.
const canonicalIn = (scriptsDir, id) => (issueNumber(id) === null ? id : canonicalTicketId(id, kindOf(scriptsDir)));

module.exports = { issueNumber, canonicalTicketId, kindOf, canonicalIn };

if (require.main === module) {
  const arg = process.argv[2];
  const scriptsDir = path.resolve(__dirname, '..');
  process.stdout.write(arg === '--kind' ? kindOf(scriptsDir) || '' : canonicalIn(scriptsDir, arg || ''));
}
