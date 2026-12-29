'use strict';

// CON-335: what `concertino ask` and the form hook share. The hook runs in
// every session and reads a model-supplied path, so this file needs nothing
// but node and never executes anything found under that path.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TOOL = 'AskUserQuestion';
const SOURCE_PREFIX = 'concertino:';
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/; // what emit-event.sh accepts
const TOOL_ID_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,127}$/;

// Values that become path components, so none holds a separator or a dot.
// emit-event.sh upper-cases the ticket it is given, so any other case would
// write to a run folder other than the one checked.
const isTicket = (v) => typeof v === 'string' && v.length <= 64 && TICKET_RE.test(v) && v === v.toUpperCase();
// The shape emit-event.sh gives an id: <ticket>-<milliseconds>-<hex>.
const isEscalationId = (v, ticket) => typeof v === 'string' && v.length <= 128 && v.startsWith(ticket + '-')
  && /^[0-9]+-[0-9a-f]*$/.test(v.slice(ticket.length + 1));
const isToolUseId = (v) => typeof v === 'string' && TOOL_ID_RE.test(v);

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
