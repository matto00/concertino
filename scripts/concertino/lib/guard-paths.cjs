'use strict';
// CON-261: which names the agent guard protects, glob matching against them,
// and the bounded directory walk. Names only: nothing here opens a file.

const fs = require('fs');
const path = require('path');

// Names that stand for a protected file, used to test globs against.
const SAMPLE_NAMES = ['.env', '.env.local', '.env.deploy', '.env.production', '.env~', '.concertino.env'];

function lastSegment(p) {
  const parts = String(p).split('/');
  return parts[parts.length - 1];
}

// A name is protected when it is .env, .env.<anything>, .env~..., or
// .concertino.env, and does not end in .example.
function isProtectedName(seg) {
  if (!seg) return false;
  if (/\.example$/.test(seg)) return false; // guard-mutation:example-exemption
  return /^\.env([.~].*)?$/.test(seg) || seg === '.concertino.env';
}

function hasGlob(seg) { return /[*?[]/.test(seg); }

// fnmatch-style glob matching without a regular expression, so that a hostile
// glob (many stars) cannot take exponential time. "*" and "?" also match a
// leading dot. Cost is at most (glob length x name length).
function globTokens(glob) {
  const toks = [];
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') { if (!toks.length || toks[toks.length - 1].t !== '*') toks.push({ t: '*' }); }
    else if (ch === '?') toks.push({ t: '?' });
    else if (ch === '[') {
      const end = glob.indexOf(']', i + 2);
      if (end === -1) { toks.push({ t: 'c', c: '[' }); continue; }
      let cls = glob.slice(i + 1, end);
      let neg = false;
      if (cls[0] === '!' || cls[0] === '^') { neg = true; cls = cls.slice(1); }
      toks.push({ t: '[', set: cls, neg });
      i = end;
    } else toks.push({ t: 'c', c: ch });
  }
  return toks;
}

function classHas(set, ch) {
  for (let i = 0; i < set.length; i++) {
    if (set[i + 1] === '-' && i + 2 < set.length) {
      if (ch >= set[i] && ch <= set[i + 2]) return true;
      i += 2;
    } else if (set[i] === ch) return true;
  }
  return false;
}

function tokenMatches(tok, ch) {
  if (tok.t === '?') return true;
  if (tok.t === 'c') return tok.c === ch;
  return classHas(tok.set, ch) !== tok.neg;
}

function fnmatch(glob, name) {
  const toks = globTokens(String(glob));
  let ti = 0; let ni = 0; let starT = -1; let starN = 0;
  while (ni < name.length) {
    if (ti < toks.length && toks[ti].t === '*') { starT = ti++; starN = ni; }
    else if (ti < toks.length && tokenMatches(toks[ti], name[ni])) { ti++; ni++; }
    else if (starT >= 0) { ti = starT + 1; ni = ++starN; }
    else return false;
  }
  while (ti < toks.length && toks[ti].t === '*') ti++;
  return ti === toks.length;
}

// Could this glob, as a last path segment, name a protected file? Used on
// find -name, grep --include and the Grep tool's glob: plain fnmatch.
function globMatchesProtected(glob) {
  return SAMPLE_NAMES.some((n) => fnmatch(glob, n));
}

// The same question for a glob typed as a shell word. A shell glob does not
// match a leading dot, so only a glob that starts with a literal dot, or that
// starts with a wildcard and names "env", counts. A bare "*" does not.
function wordGlobMatchesProtected(seg) {
  if (!globMatchesProtected(seg)) return false;
  return seg[0] === '.' || (seg[0] === '*' && seg.includes('env'));
}

// Pieces of a word that may be a path: the word, and the parts either side of
// "=", ":" and "@" (so --env-file=.env, HEAD:.env and @.env count).
function pieces(text) {
  const out = [text];
  for (const p of text.split(/[=:@]/)) if (p && p !== text) out.push(p);
  return out;
}

// The protected name a word points at, or null.
function protectedIn(text) {
  for (const piece of pieces(text)) {
    const seg = lastSegment(piece);
    if (isProtectedName(seg)) return seg;
    if (hasGlob(seg) && wordGlobMatchesProtected(seg)) return seg;
  }
  return null;
}

// Free text (prose, a quoted script, a shell heredoc) that mentions a protected
// name as a word.
function textMentionsProtected(text) {
  const re = /(^|[\s'"/=:@(`$])(\.env(?:[.~][A-Za-z0-9._~-]*)?|\.concertino\.env)(?=$|[\s'"):;|&<>`])/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (isProtectedName(m[2])) return m[2];
  }
  return null;
}

// A quoted string in code that names a protected file.
function quotedProtected(code) {
  const re = /(['"`])([^'"`\n]*)\1/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    const seg = lastSegment(m[2]);
    if (isProtectedName(seg)) return seg;
  }
  return null;
}

const PROC_ENVIRON = /\/proc\/[^\s'"]*\/environ\b/;

// Does this text name a process environment file: /proc/<pid>/environ, or a
// glob in the last segment that matches "environ" (/proc/1/env*)?
function procEnviron(text) {
  if (PROC_ENVIRON.test(text)) return true;
  const m = /\/proc\/[^\s'"]*\/([^\s'"\/]*)$/.exec(text);
  return !!(m && hasGlob(m[1]) && fnmatch(m[1], 'environ'));
}

// Names only, breadth first, bounded. Returns the path of the first protected
// file for which visible(name) holds, or null. A bound that is hit means "not
// found": the guard allows what it cannot finish judging.
function walkFindsProtected(root, visible, skipDir) {
  const deadline = Date.now() + 200;
  let count = 0;
  const queue = [[root, 0]];
  while (queue.length) {
    const [dir, depth] = queue.shift();
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of ents) {
      if (++count > 20000 || Date.now() > deadline) return null;
      if (e.isDirectory()) {
        if (e.name === '.git' || e.name === 'node_modules') continue;
        if (skipDir && skipDir(e.name)) continue;
        if (depth < 6) queue.push([path.join(dir, e.name), depth + 1]);
      } else if (isProtectedName(e.name) && visible(e.name)) {
        return path.join(dir, e.name);
      }
    }
  }
  return null;
}

// A glob word whose last segment is the only wildcard: the directory entries it
// names (names only, no file is opened). Anything else returns [].
function expandGlobOperand(abs) {
  const dir = path.dirname(abs); const g = path.basename(abs);
  if (!hasGlob(g) || hasGlob(dir)) return [];
  let ents;
  try { ents = fs.readdirSync(dir); } catch (_) { return []; }
  return ents.filter((n) => fnmatch(g, n) && (g[0] === '.' || n[0] !== '.')).map((n) => path.join(dir, n));
}

module.exports = {
  isProtectedName, lastSegment, hasGlob, fnmatch, globMatchesProtected, wordGlobMatchesProtected,
  protectedIn, textMentionsProtected, quotedProtected, PROC_ENVIRON, procEnviron, expandGlobOperand, walkFindsProtected, SAMPLE_NAMES,
};
