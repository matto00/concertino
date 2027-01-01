// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/own-worktree.cjs (the next sync overwrites local edits)
'use strict';
// Whether the worktree a run log names is one a command may trust (CON-352). One
// copy for the verdict's worktree record (verdict-findings.cjs) and for
// `concertino next` (lib/next/facts.js). Node 16, no dependencies.
//
// `git(cwd, args)` is the caller's runner and answers { status, stdout }.

const fs = require('fs');
const path = require('path');

const real = (file) => { try { return fs.realpathSync(file); } catch { return null; } };

// The paths `git worktree list` names, or null when it cannot be read. A git
// older than 2.36 knows no -z; in its plain form a path holding a newline runs
// on into the next line, so a path not followed by its HEAD (or `bare`) line is
// left out.
function listedWorktrees(git, root) {
  const nul = git(root, ['worktree', 'list', '--porcelain', '-z']);
  if (nul.status === 0) {
    return nul.stdout.split('\0').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
  }
  const plain = git(root, ['worktree', 'list', '--porcelain']);
  if (plain.status !== 0) return null;
  const lines = plain.stdout.split('\n');
  return lines.filter((l, i) => l.startsWith('worktree ') && /^(HEAD [0-9a-f]+|bare)$/.test(lines[i + 1] || ''))
    .map((l) => l.slice(9));
}

// The run's worktree with links resolved, when it is a worktree of the project
// at `root`, else null. It comes from the log, and git run inside a directory
// obeys that repository's config, so this is settled from `root` and from the
// directory's own `.git` file before any command runs there.
function ownWorktree(git, root, recorded) {
  const found = real(recorded);
  if (!found) return null;
  const listed = listedWorktrees(git, root);
  if (!listed || !listed.map(real).includes(found)) return null;
  if (found === real(root)) return readsItself(git, found);
  // Still listed is not enough: the directory may since hold another repository.
  const common = git(root, ['rev-parse', '--git-common-dir']);
  const own = common.status === 0 ? real(path.resolve(root, common.stdout.trim())) : null;
  let link = '';
  try { link = fs.readFileSync(path.join(found, '.git'), 'utf8'); } catch { return null; }
  const target = /^gitdir: (.+?)\r?\n?$/.exec(link);
  const gitDir = target && real(path.resolve(found, target[1]));
  return own && gitDir && gitDir.startsWith(path.join(own, 'worktrees') + path.sep) ? readsItself(git, found) : null;
}

// `dir`, when git run there also reads that folder (core.worktree can name
// another), else null. A git that fails is not trusted.
function readsItself(git, dir) {
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  return top.status === 0 && real(top.stdout.replace(/\n$/, '')) === dir ? dir : null;
}

// Any worktree of the project passes the check above, another run's too: its
// HEAD has to be the run's branch. A run.start that names none asks nothing.
function onBranch(git, worktree, branch) {
  if (!branch) return true;
  const on = git(worktree, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  return on.status === 0 && on.stdout.trim() === branch;
}

module.exports = { ownWorktree, onBranch };
