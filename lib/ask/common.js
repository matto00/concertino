'use strict';

// CON-335: what `concertino ask` and the form hook share. The hook runs in
// every session and reads a model-supplied path, so this file needs nothing
// but node and never executes anything found under that path.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
// The shapes of a ticket, escalation and tool call id are the verifier's, which
// ships with the project's scripts and so cannot require this file.
const {
  TOOL, SOURCE_PREFIX, isTicket, isEscalationId, isToolUseId,
} = require('../../core/scripts/lib/answer-verify.cjs');

const lstat = (p) => { try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

// root/<parts...>, each an existing directory and never a link (with `create`,
// a missing one is made). `root` must already be a real path.
function plainDir(root, parts, create) {
  let dir = root;
  for (const part of parts) {
    dir = path.join(dir, part);
    let st = lstat(dir);
    if (!st && create) {
      try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
      st = lstat(dir);
    }
    if (!st || !st.isDirectory()) throw new Error(dir + ' is not a plain directory');
  }
  return dir;
}

// A regular file under its own name only: not a link, a FIFO or a hard link.
function isPlainFile(file) {
  const st = lstat(file);
  return !!st && st.isFile() && st.nlink === 1;
}

// The environment for git and emit-event.sh: no inherited GIT_* (they beat cwd
// discovery), no BASH_ENV, and no relative PATH entry, so no program is looked
// up under the directory the command runs in.
function childEnv(extra) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_') && k !== 'BASH_ENV') env[k] = v;
  }
  env.PATH = String(env.PATH || '').split(path.delimiter).filter((p) => path.isAbsolute(p)).join(path.delimiter);
  return Object.assign(env, extra);
}

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: childEnv(), timeout: 10000 });
  return r.status === 0 ? r.stdout.trim() : '';
}

// The directory holding the common git dir, as emit-event.sh's main_checkout().
function mainCheckout(dir) {
  const common = git(dir, ['rev-parse', '--git-common-dir']);
  return common ? path.dirname(path.resolve(dir, common)) : null;
}

const asksDir = (root) => path.join(root, '.concertino', 'asks');
const askPath = (root, id) => path.join(asksDir(root), id + '.json');

module.exports = {
  TOOL, SOURCE_PREFIX, isTicket, isEscalationId, isToolUseId, plainDir, isPlainFile, lstat, childEnv, git, mainCheckout,
  asksDir, askPath,
};
