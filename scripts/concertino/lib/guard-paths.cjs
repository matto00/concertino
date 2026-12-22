// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/guard-paths.cjs (the next sync overwrites local edits)
'use strict';
// CON-261: which names the agent guard protects, glob matching against them,
// and the bounded directory walk. Names only: nothing here opens a file.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { braceExpand, SUB } = require('./shell-words.cjs');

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

// ---------- CON-315: .claude/settings.local.json -------------------------------
// Claude Code puts its "env" block into the environment, so it is protected like
// an env file. The name is only secret under a .claude directory, so these take a
// path and a directory, not a segment. A directory segment that holds "$" or a
// substitution is unresolved: the real directory is not known.
const SETTINGS_FILE = 'settings.local.json';
const SETTINGS_LABEL = '.claude/' + SETTINGS_FILE;
// Built from SUB, not written as a literal: consuming repos lint with no-control-regex.
const UNRESOLVED = new RegExp(`[$${SUB}]`);

// A leading ~, $HOME or ${HOME} as the home directory.
function homed(text) {
  const home = os.homedir();
  return String(text).replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, () => home);
}

// The two names are compared in any case: on a filesystem that folds case,
// .Claude/Settings.Local.json is the same file. Exclude globs are not folded.
function isNamed(name, want) {
  if (name.toLowerCase() === want) return true; // guard-mutation:settings-case
  return name === want;
}

// The names in `dir` that are the settings file.
function settingsNames(dir) {
  try { return fs.readdirSync(dir).filter((n) => isNamed(n, SETTINGS_FILE)); } catch { return []; }
}

// For a path a tool call names: resolved, with nothing unresolved in it.
function isSettingsFile(p, cwd) {
  const segs = path.resolve(cwd, p).split('/');
  if (isNamed(segs[segs.length - 1], SETTINGS_FILE) && isNamed(segs[segs.length - 2] || '', '.claude')) return true; // guard-mutation:settings-path
  return false;
}

// The forms of a glob to compare in any case: as written, all lower case, and
// lower case outside bracket expressions, since folding [^J] would change what
// it leaves out. A match in any form counts.
function caseForms(glob) {
  const forms = [glob];
  const lower = glob.toLowerCase();
  const outside = glob.split(/(\[.[^\]]*\])/).map((p, i) => (i % 2 ? p : p.toLowerCase())).join('');
  if (lower !== glob) forms.push(lower); // guard-mutation:settings-case-glob
  if (outside !== glob) forms.push(outside); // guard-mutation:settings-case-class
  return forms;
}

// For a path or glob in a command or a Grep glob, seen from `cwd`. Returns true
// when it names the file. `dot` is the rule of design decisions 3 and 8.
function namesSettings(text, cwd) {
  return caseForms(path.posix.normalize(String(text))).some((n) => formNamesSettings(n, cwd));
}

function formNamesSettings(n, cwd) {
  const last = lastSegment(n);
  const glob = hasGlob(last);
  if (glob ? !fnmatch(last, SETTINGS_FILE) : last !== SETTINGS_FILE) return false;
  const dir = path.posix.dirname(n);
  const spelled = glob && last.includes('settings.local'); // the glob itself spells the name
  if (hasGlob(dir)) {
    // A glob names .claude only when it starts with a dot or spells "claude".
    const d = lastSegment(dir);
    if (!hasGlob(d)) return d === '.claude' || (UNRESOLVED.test(d) && (!glob || spelled));
    return (fnmatch(d, '.claude') && (d[0] === '.' || d.includes('claude'))) || last.includes('settings.local');
  }
  const parent = path.basename(path.resolve(cwd, dir));
  if (isNamed(parent, '.claude')) return true; // guard-mutation:settings-parent
  if (!UNRESOLVED.test(parent)) return dir === '.' && spelled;
  if (!glob) return true; // guard-mutation:settings-unresolved
  return dir === '.' ? last.includes('settings') : spelled;
}

// The path with symlinks followed (its directory, when the last part does not
// exist or is a glob), or null when that changes nothing.
function realForm(p, cwd) {
  const abs = path.resolve(cwd, p);
  let real = null;
  try { real = fs.realpathSync(abs); } catch {
    try { real = path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs)); } catch { return null; }
  }
  return real === abs ? null : real;
}

// A glob with a slash against a path, segment by segment, as rg and gitignore do:
// "*" stays inside one segment and "**" spans any number (at least one at the end).
function globMatchesPath(glob, file) {
  const g = glob.replace(/^\//, '').split('/');
  const f = file.split('/');
  const seen = new Map();
  const at = (i, j) => {
    if (i === g.length) return j === f.length;
    const key = i * (f.length + 1) + j;
    if (!seen.has(key)) {
      let ok;
      if (g[i] === '**') ok = i === g.length - 1 ? j < f.length : at(i + 1, j) || (j < f.length && at(i, j + 1));
      else ok = j < f.length && fnmatch(g[i], f[j]) && at(i + 1, j + 1);
      seen.set(key, ok);
    }
    return seen.get(key);
  };
  return at(0, 0);
}

// ---------- CON-315: a filtered ripgrep search -------------------------------------
// A positive glob (rg -g/--glob/--iglob, the Grep tool's glob) wins over ignore
// rules, so such a search reads the gitignored settings file whenever the glob
// matches its name. One rule, failing closed: what cannot be read matches, and
// does not hide.

// The Grep tool's glob string as the tool passes it on: split on white space,
// then on commas in the parts without braces.
// A part with braces is passed whole by the tool; its pieces at commas outside
// braces are judged as well, and only as positive globs.
function splitGlob(glob) {
  const out = [];
  for (const part of String(glob).split(/\s+/).filter(Boolean)) {
    if (!/[{}]/.test(part)) { out.push(...part.split(',').filter(Boolean)); continue; }
    out.push(part);
    const pieces = outerPieces(part);
    if (pieces.length > 1) out.push(...pieces.filter((p) => p && p[0] !== '!')); // guard-mutation:grep-split-braced
  }
  return out;
}

function outerPieces(part) {
  const pieces = ['']; let depth = 0;
  for (const c of part) {
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === ',' && depth === 0) pieces.push(''); else pieces[pieces.length - 1] += c;
  }
  return pieces;
}

// The alternatives of a glob, or null when it cannot be read reliably.
function alternatives(glob) {
  const alts = braceExpand(glob);
  if (alts.length >= 64 || alts.some((a) => UNRESOLVED.test(a) || /[{}\\]|\[\[/.test(a))) return null;
  return alts;
}

// Can this positive glob match the settings file?
function takesSettings(glob) {
  const alts = alternatives(glob);
  if (!alts) return true; // guard-mutation:glob-unreadable
  return (alts || [glob]).some((a) => caseForms(lastSegment(a)).some((f) => fnmatch(f, SETTINGS_FILE)));
}

// Does this exclude glob leave out the file `below` (its path under the operand)
// when rg is given `operand` from `cwd`? A glob without a slash is matched against
// the file name and the directories below the operand, which it prunes; the
// operand itself is never filtered. A glob with a slash is matched against the
// path rg builds: the operand (relative to cwd when below it, without a leading
// "./") and `below`. When that path is not known the file counts as searched.
function excludeHidesSettings(glob, operand, cwd, below) {
  const alts = alternatives(glob);
  if (!alts) return false;
  const rel = below || SETTINGS_FILE;
  const dirs = rel.split('/').slice(0, -1);
  let dir = String(operand);
  if (path.isAbsolute(dir) && (dir + '/').startsWith(cwd.replace(/\/$/, '') + '/')) dir = path.relative(cwd, dir);
  dir = dir.replace(/^(\.\/+)+/, '').replace(/\/+$/, '');
  const seen = dir === '' || dir === '.' ? rel : dir + '/' + rel;
  return alts.some((a) => {
    const name = a.replace(/\/$/, '');
    if (!name.includes('/')) {
      if (dirs.some((d) => fnmatch(name, d))) return true; // guard-mutation:rg-dir-prune
      if (name === a && fnmatch(name, lastSegment(rel))) return true; // guard-mutation:rg-file-exclude
      return false;
    }
    if (UNRESOLVED.test(seen)) return false;
    if (globMatchesPath(a, seen)) return true; // guard-mutation:rg-path-exclude
    return false;
  });
}

// The globs of one call, in order, as { g, neg }: the last one that matches
// decides. With a positive glob present, a file that none matches is left out.
function globsSearch(globs, operand, cwd, below) {
  for (let i = globs.length - 1; i >= 0; i--) {
    const { g, neg } = globs[i];
    if (neg ? excludeHidesSettings(g, operand, cwd, below) : takesSettings(g)) return !neg; // guard-mutation:glob-last-wins
  }
  return !globs.some((x) => !x.neg);
}

// Would a positive glob make rg enter a hidden .claude directory?
function globsReachHidden(globs) {
  return globs.some(({ g, neg }) => {
    if (neg) return false;
    const alts = alternatives(g);
    return !alts || alts.some((a) => a.split('/').some((s) => s !== '' && caseForms(s).some((f) => fnmatch(f, '.claude'))));
  });
}

// Does a search of `operand` with these globs read a settings file? A .claude
// operand is searched as it is. Anything else is walked when `entersHidden` and a
// positive glob is present; without one rg keeps its ignore rules.
function searchesSettings(operand, cwd, globs, entersHidden) {
  const abs = path.resolve(cwd, operand);
  const real = realForm(abs, '/');
  const walks = entersHidden && globs.some((x) => !x.neg);
  const roots = [abs];
  if (real) roots.push(real); // guard-mutation:settings-rg-real
  return roots.some((root) => {
    if (holdsSettings(root)) { // guard-mutation:settings-dir
      const names = settingsNames(root);
      return (names.length ? names : [SETTINGS_FILE]).some((n) => globsSearch(globs, operand, cwd, n));
    }
    if (!walks) return false;
    const visible = (name, full) => isNamed(name, SETTINGS_FILE) && globsSearch(globs, operand, cwd, path.relative(root, full));
    if (walkFindsProtected(root, visible, null)) return true; // guard-mutation:settings-glob-walk
    return false;
  });
}

// Is `dir` a .claude directory that holds the file?
function holdsSettings(dir) {
  return isNamed(path.basename(dir), '.claude') && (UNRESOLVED.test(dir) || settingsNames(dir).length > 0);
}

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

// The protected name a word points at, or null. `cwd` is the directory the word
// is read from, for the settings file.
function protectedIn(text, cwd) {
  for (const piece of pieces(text)) {
    const seg = lastSegment(piece);
    if (isProtectedName(seg)) return seg;
    if (hasGlob(seg) && wordGlobMatchesProtected(seg)) return seg;
    if (piece[0] === '!') continue; // a filter that leaves files out
    if (namesSettings(piece, cwd || '/')) return SETTINGS_LABEL; // guard-mutation:settings-word
    const real = realForm(piece, cwd || '/');
    if (real && namesSettings(real, '/')) return SETTINGS_LABEL; // guard-mutation:settings-realpath
  }
  return null;
}

// A settings file named in code or prose: a path to it, or its bare name
// together with a mention of .claude anywhere in the text.
function settingsInCode(token, text, cwd) {
  if (!isNamed(lastSegment(token), SETTINGS_FILE)) return false;
  if (namesSettings(token, cwd || '/')) return true;
  return path.posix.dirname(token) === '.' && /\.claude(?![\w-])/i.test(text);
}

// Free text (prose, a quoted script, a shell heredoc) that mentions a protected
// name as a word.
function textMentionsProtected(text, cwd) {
  const re = /(^|[\s'"/=:@(`$])(\.env(?:[.~][A-Za-z0-9._~-]*)?|\.concertino\.env)(?=$|[\s'"):;|&<>`])/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (isProtectedName(m[2])) return m[2];
  }
  // Split first: one regular expression over the whole text takes quadratic time.
  for (const piece of text.split(/[\s'"():;|&<>`=@,]+/)) {
    const low = piece.toLowerCase();
    const k = low.lastIndexOf(SETTINGS_FILE);
    if (k < 0 || /[\w.-]/.test(low.charAt(k + SETTINGS_FILE.length))) continue;
    if (settingsInCode(piece.slice(0, k + SETTINGS_FILE.length), text, cwd)) return SETTINGS_LABEL; // guard-mutation:settings-mention
  }
  return null;
}

// A quoted string in code that names a protected file.
function quotedProtected(code, cwd) {
  const re = /(['"`])([^'"`\n]*)\1/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    const seg = lastSegment(m[2]);
    if (isProtectedName(seg)) return seg;
    if (settingsInCode(m[2], code, cwd)) return SETTINGS_LABEL; // guard-mutation:settings-quoted
  }
  return null;
}

const PROC_ENVIRON = /\/proc\/[^\s'"]*\/environ\b/;

// Does this text name a process environment file: /proc/<pid>/environ, or a
// glob in the last segment that matches "environ" (/proc/1/env*)?
function procEnviron(text) {
  if (PROC_ENVIRON.test(text)) return true;
  const m = /\/proc\/[^\s'"]*\/([^\s'"/]*)$/.exec(text);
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
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (++count > 20000 || Date.now() > deadline) return null;
      if (e.isDirectory()) {
        if (e.name === '.git' || e.name === 'node_modules') continue;
        if (skipDir && skipDir(e.name)) continue;
        if (depth < 6) queue.push([path.join(dir, e.name), depth + 1]);
      } else if (isProtectedName(e.name) && visible(e.name, path.join(dir, e.name))) {
        return path.join(dir, e.name);
      } else if (isNamed(e.name, SETTINGS_FILE) && isNamed(path.basename(dir), '.claude') && visible(e.name, path.join(dir, e.name))) { // guard-mutation:settings-walk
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
  try { ents = fs.readdirSync(dir); } catch { return []; }
  return ents.filter((n) => fnmatch(g, n) && (g[0] === '.' || n[0] !== '.')).map((n) => path.join(dir, n));
}

module.exports = {
  isProtectedName, lastSegment, hasGlob, fnmatch, globMatchesProtected, wordGlobMatchesProtected,
  UNRESOLVED, SETTINGS_FILE, SETTINGS_LABEL, isNamed, caseForms, homed, isSettingsFile, namesSettings, holdsSettings, realForm, excludeHidesSettings, splitGlob, searchesSettings, globsReachHidden,
  protectedIn, textMentionsProtected, quotedProtected, PROC_ENVIRON, procEnviron, expandGlobOperand, walkFindsProtected, SAMPLE_NAMES,
};
