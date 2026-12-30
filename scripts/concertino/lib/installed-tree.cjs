// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/installed-tree.cjs (the next sync overwrites local edits)
'use strict';

// CON-351: what an npm lock file lists, and whether an installed tree is the
// one it lists. setup-worktree.sh and stack.sh (through worktree-packages.sh)
// ask before they hardlink-copy the main checkout's node_modules.
//
//   installed-tree.cjs check <package dir> <lock file>
//       0 match, 1 mismatch, 2 cannot be verified, 3 the lock file lists no package
//   installed-tree.cjs lists <lock file>      0 lists a package (or unreadable), 3 none
//   installed-tree.cjs required <lock file>   0 lists a required one (or unreadable), 3 none
//
// Only 0 and 3 are ever acted on as good news: a crash (1) or a missing node
// leads to `npm ci`, which is slower and never wrong.

const fs = require('fs');
const path = require('path');

const MATCH = 0, MISMATCH = 1, UNVERIFIABLE = 2, NONE = 3;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const readJson = (file) => {
  const v = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isObject(v)) throw new Error('not a JSON object: ' + file);
  return v;
};
const underModules = (key) => key.startsWith('node_modules/') || key.includes('/node_modules/');
const mayBeAbsent = (entry) => Boolean(entry.optional || entry.devOptional);

// The entries of a lock file that name an installed package, as [key, entry].
// A version 1 lock file has no `packages`; its top-level dependencies are
// enough to say whether anything is listed.
function listed(lock) {
  if (isObject(lock.packages)) return Object.entries(lock.packages).filter(([k]) => underModules(k));
  return Object.entries(isObject(lock.dependencies) ? lock.dependencies : {});
}

function check(dir, lockFile) {
  const lock = readJson(lockFile);
  const entries = listed(lock);
  if (!entries.length) return NONE;
  if (!isObject(lock.packages)) return UNVERIFIABLE;
  // A workspaces tree: copying this one node_modules would leave part of it out.
  if (entries.some(([k]) => !k.startsWith('node_modules/'))) return UNVERIFIABLE;

  const wrong = [];
  for (const [key, entry] of entries) {
    if (entry.link) continue;
    const file = path.join(dir, key, 'package.json');
    if (!fs.existsSync(file)) {
      if (!mayBeAbsent(entry)) wrong.push(key + ' is absent');
      continue;
    }
    const { version } = readJson(file);
    if (entry.version && version !== entry.version) wrong.push(key + ' is ' + version + ', not ' + entry.version);
  }

  const hidden = path.join(dir, 'node_modules', '.package-lock.json');
  if (fs.existsSync(hidden)) {
    const installed = readJson(hidden).packages || {};
    for (const key of Object.keys(installed)) {
      if (underModules(key) && !Object.prototype.hasOwnProperty.call(lock.packages, key)) wrong.push(key + ' is not listed');
    }
  }

  if (!wrong.length) return MATCH;
  console.error('note: the installed tree differs from the lock file (' + wrong.length + '): '
    + wrong.slice(0, 3).join('; '));
  return MISMATCH;
}

function main([mode, a, b]) {
  if (mode === 'check') {
    try { return check(a, b); } catch { return UNVERIFIABLE; }
  }
  let lock, entries;
  try {
    lock = readJson(a);
    entries = listed(lock);
  } catch { return MATCH; }
  // `required` is about this one node_modules: a workspace's own is elsewhere.
  if (mode === 'required') {
    entries = entries.filter(([k, e]) => !(isObject(e) && mayBeAbsent(e))
      && (!isObject(lock.packages) || k.startsWith('node_modules/')));
  }
  return entries.length ? MATCH : NONE;
}

process.exitCode = main(process.argv.slice(2));
