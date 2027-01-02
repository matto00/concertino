'use strict';

// What `next` reads about the planning documents of a worktree (CON-341). A
// verdict's `tree` is the whole worktree as the reviewer had it, untracked files
// included, so it is compared with the files as they are now, never with HEAD:
// a file that only went from untracked to committed has not changed. Nothing is
// written (`hash-object` without `-w`).

const fs = require('fs');
const path = require('path');
const { namesTicket } = require('../../core/scripts/lib/verdict-findings.cjs');
const { safe } = require('./safe');

// Where an openspec project keeps them; a caller passes the configured place.
const OPENSPEC = { root: 'openspec', changes: 'openspec/changes' };
// The reviewers' own reports and the orchestrator's state file.
const NOT_PLANNING = /\/((evaluation|skeptic-design|skeptic-final)-[0-9]+\.md|auditor-report\.md|workflow-state\.md)$/;
// The orchestrator adds constraint bullets to the task list after a verdict.
const CONSTRAINTS = /^## Standing Constraints[ \t]*$[\s\S]*?(?=^## |(?![\s\S]))/m;
const CHUNK = 200;

const without = (text) => text.replace(/\r\n/g, '\n').replace(CONSTRAINTS, '').replace(/\n{3,}/g, '\n\n').trimEnd();

// `git(args, input)` runs git in the worktree: { status, stdout }.
function reader(worktree, git, place = OPENSPEC) {
  const CHANGES = place.changes + '/';
  const ARCHIVE = CHANGES + 'archive';
  // A file of an archived change folder: <name>/<rel> is the part after the date.
  const ARCHIVED = new RegExp('^' + ARCHIVE.replace(/[.+^${}()|]/g, '\\$&') + '/[0-9]{4}-[0-9]{2}-[0-9]{2}-([^/]+/.+)$');
  const excluded = (p) => p.startsWith(CHANGES) && NOT_PLANNING.test(p);
  const isTaskList = (p) => p.startsWith(CHANGES) && p.endsWith('/tasks.md');
  const nul = (out) => out.split('\0').filter(Boolean);
  const cache = new Map();

  // path -> blob of the planning files in `tree`, or null when it cannot be read.
  function inTree(tree) {
    if (!safe('commit', tree)) return null;
    if (!cache.has(tree)) {
      const r = git(['ls-tree', '-r', '-z', '--full-tree', tree, '--', place.root]);
      cache.set(tree, r.status !== 0 ? null : new Map(nul(r.stdout).map((line) => {
        const [meta, name] = [line.slice(0, line.indexOf('\t')), line.slice(line.indexOf('\t') + 1)];
        return [name, meta.split(' ')[2]];
      })));
    }
    return cache.get(tree);
  }

  // The same for the worktree now. A path that is not a file on disk is absent.
  let now;
  function onDisk() {
    if (now !== undefined) return now;
    const listed = git(['ls-files', '-z', '-co', '--exclude-standard', '--', place.root]);
    if (listed.status !== 0) return (now = null);
    const found = new Map();
    const files = [];
    for (const name of new Set(nul(listed.stdout))) {
      let stat;
      try { stat = fs.lstatSync(path.join(worktree, name)); } catch { continue; }
      if (stat.isFile()) files.push(name);
      else if (stat.isSymbolicLink()) {
        found.set(name, git(['hash-object', '--stdin'], fs.readlinkSync(path.join(worktree, name))).stdout.trim());
      }
    }
    for (let i = 0; i < files.length; i += CHUNK) {
      const some = files.slice(i, i + CHUNK);
      const r = git(['hash-object', '--', ...some]);
      const hashes = r.stdout.split('\n').filter(Boolean);
      if (r.status !== 0 || hashes.length !== some.length) return (now = null);
      some.forEach((name, j) => found.set(name, hashes[j]));
    }
    return (now = found);
  }

  // The planning paths that differ between `tree` and the worktree, or the tree
  // `to`. A file that moved with its change folder into the archive is compared
  // with, and listed at, its archived path. null: a tree or the worktree cannot
  // be listed. false: a document that had to be compared cannot be read
  // (CON-352); a caller takes it as changed, or as untold.
  function planningChanges(tree, to) {
    const before = inTree(tree);
    const after = to === undefined ? onDisk() : inTree(to);
    if (!before || !after) return null;
    // Two texts that cannot be read are not two equal texts (CON-352).
    let unread = false;
    const textOf = (blob, name, live) => {
      if (live) return fs.readFileSync(path.join(worktree, name), 'utf8');
      const r = git(['cat-file', 'blob', blob]);
      if (r.status !== 0) unread = true;
      return r.stdout;
    };
    // archived path -> the path it moved from
    const movedFrom = new Map();
    for (const name of after.keys()) {
      const m = ARCHIVED.exec(name);
      const old = m && CHANGES + m[1];
      if (old && !before.has(name) && before.has(old) && !after.has(old)) movedFrom.set(name, old);
    }
    const names = new Set([...before.keys(), ...after.keys()]);
    for (const old of movedFrom.values()) names.delete(old);
    const changed = [...names].filter((name) => {
      const old = movedFrom.get(name) || name;
      const a = before.get(old);
      const b = after.get(name);
      if (a === b || excluded(name)) return false;
      if (!isTaskList(name) || !a || !b) return true;
      return without(textOf(a, old)) !== without(textOf(b, name, to === undefined));
    }).sort();
    return unread ? false : changed;
  }

  // Is there an archived change folder of this ticket that `tree` does not hold?
  function archivedSince(tree, ticket) {
    if (!inTree(tree)) return false;
    let names = [];
    try { names = fs.readdirSync(path.join(worktree, ARCHIVE)); } catch { return false; }
    return names.some((name) => namesTicket(path.join(worktree, ARCHIVE, name, 'ticket.md'), ticket)
      && !inTree(tree).has(ARCHIVE + '/' + name + '/ticket.md'));
  }

  return { planningChanges, archivedSince };
}

module.exports = { reader };
