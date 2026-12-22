// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/guard-shell.cjs (the next sync overwrites local edits)
'use strict';
// CON-261: judging a shell command for the agent guard.
//
// Rules: env-file-read, proc-environ, env-dump, in-place-edit. Each decision
// is one line marked with a "guard-mutation:<id>" comment, which the mutation
// test rewrites to prove that rule's tests can fail.

const fs = require('fs');
const path = require('path');
const { parse, ParseError, SUB, LIT, braceExpand } = require('./shell-words.cjs');
const P = require('./guard-paths.cjs');

// A word that starts with "$" or a substitution, and a flag whose name holds one.
// Built from SUB, not written as literals: consuming repos lint with no-control-regex.
const UNRESOLVED_WORD = new RegExp(`^[$${SUB}][^/]*$`);
const UNRESOLVED_FLAG = new RegExp(`^-[^=]*[$${SUB}]`);

const ENV_ROUTE = 'To see which keys an env file sets, run node scripts/concertino/env-keys.cjs on it. It prints key names only. To find code that uses a setting, search tracked files with git grep.';
const RECURSIVE_ROUTE = 'A recursive search prints the matching lines of any env file below the directory. Search tracked files with git grep, or add --exclude=\'.env*\' --exclude=\'*.env\' --exclude=settings.local.json to the search.';
const SETTINGS_ROUTE = 'Claude Code loads .claude/settings.local.json into the environment, so test a variable by name: [ -n "${VAR:-}" ]. To find code that uses a setting, search tracked files with git grep. For a recursive search, add --exclude=settings.local.json.';
const PROC_ROUTE = 'A process environment holds secrets. To check one setting, use the running app\'s health or config endpoint, or ask your caller.';
const GLOB_ROUTE = 'A glob makes this search read ignored files. Filter by `type` (--type), which keeps ignore rules so a gitignored settings file stays out, or add a negated glob after the positive one: !settings.local.json.';
const DUMP_ROUTE = 'Do not print the whole environment. To see which keys a project sets, run node scripts/concertino/env-keys.cjs on its env file. It prints key names only.';
const INPLACE_ROUTE = 'Change files with the Write/Edit tools. To apply a change for a mutation check, use git apply on a patch.';

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '}', 'fi', 'done', 'esac']);
const METADATA = new Set(['ls', 'stat', 'test', '[', '[[', 'touch', 'rm', 'chmod', 'chown', 'mkdir', 'wc', 'du', 'realpath',
  'readlink', 'basename', 'dirname', 'sha256sum', 'md5sum', 'echo', 'printf']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
const INTERP = /^(python[0-9.]*|node|nodejs|ruby|perl|deno|bun|php)$/;
const COPIERS = new Set(['cp', 'mv', 'install', 'rsync', 'ln']);
const SCRIPT_FIRST = new Set(['sed', 'awk', 'gawk', 'mawk', 'jq', 'yq']);
const IN_PLACE_AGENTS = new Set(['concertino-executor', 'concertino-evaluator']);

const WRAPPERS = {
  sudo: { argFlags: ['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-T', '-U', '-R', '--chdir'] },
  doas: { argFlags: ['-u', '-C'] },
  nice: { argFlags: ['-n', '--adjustment'] },
  nohup: {}, time: {}, command: {}, builtin: {}, setsid: {},
  exec: { argFlags: ['-a'] },
  timeout: { argFlags: ['-s', '-k', '--signal', '--kill-after'], pos: 1 },
  ionice: { argFlags: ['-c', '-n', '-p', '-P', '-u', '-t'] },
  stdbuf: { argFlags: ['-i', '-o', '-e'] },
  env: { argFlags: ['-u', '-C', '-S', '--unset', '--chdir'] },
  xargs: { argFlags: ['-n', '-I', '-L', '-P', '-s', '-d', '-E', '-a', '-J', '--max-args', '--max-procs', '--delimiter', '--arg-file'] },
};

// Inline code that prints the whole environment. Ruby and Perl forms are matched as text.
const ENV_PRINT = [
  /\bENV\s*\.\s*(to_h|each|inspect|to_a|map|select|keys|values|to_s)\b|\b(puts|p|print|pp)\s+ENV\b/,
  /%ENV\b/,
];
// A whole-environment mention: process.env or os.environ not followed by a single-name access.
const ENV_MENTION = /\bprocess\.env\b(?!\s*\.\s*[A-Za-z_$]|\s*\[)|\bos\.environ\b(?!\s*\[|\s*\.get\b|\s*\.setdefault\b|\s*\.pop\b)/g;
const PRINT_CALL = /\b(?:print|pprint|pp|puts|console\.\w+|process\.stdout\.write|sys\.stdout\.write|json\.dumps|JSON\.stringify)\s*\(/g;
// Where a mention may stand without being printed: as the value of an env key or keyword,
// or assigned to a variable, with a spread, Object.assign or dict around it.
const WRAP = '(?:\\{\\s*(?:\\.\\.\\.|\\*\\*)\\s*|Object\\.assign\\s*\\(\\s*\\{\\s*\\}\\s*,\\s*|dict\\s*\\(\\s*)?$';
const HELD_BY_VAR = new RegExp('([A-Za-z_$][\\w$]*)\\s*=(?!=)\\s*' + WRAP);
const HELD_BY_ENV_KEY = new RegExp('\\benv\\s*:\\s*' + WRAP);
// A single-name access on a held variable reads one value. These method names do not.
const DUMP_METHODS = /^(?:items|keys|values|copy|entries|toString|toJSON|stringify|__repr__|__str__)$/;

// One pass over the code. For every index it records the innermost enclosing bracket,
// the innermost enclosing call (1 call, 2 print call), whether any print call encloses
// it, and whether it lies inside a plain string literal (no interpolation).
function scanCode(code, printOpens) {
  const n = code.length;
  const top = new Uint8Array(n + 1);
  const call = new Uint8Array(n + 1);
  const anyPrint = new Uint8Array(n + 1);
  const plain = new Uint8Array(n + 1);
  const stack = [];
  let printDepth = 0;
  const snap = (i) => {
    const t = stack.length ? stack[stack.length - 1].ch : '';
    top[i] = t ? t.charCodeAt(0) : 0;
    let c = 0;
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k].ch === '(') { c = stack[k].print ? 2 : 1; break; }
    call[i] = c;
    anyPrint[i] = printDepth > 0 ? 1 : 0;
  };
  let i = 0;
  while (i < n) {
    const c = code[i];
    if (c === '"' || c === "'" || c === '`') {
      const triple = c !== '`' && code.startsWith(c + c + c, i);
      const q = triple ? c + c + c : c;
      const pre = code.slice(Math.max(0, i - 3), i);
      const interp = c === '`' || /(?:^|[^\w])(?:[rRbBuU]?[fF]|[fF][rR]?)$/.test(pre);
      let j = i + q.length;
      const single = !triple && c !== '`';
      while (j < n && !code.startsWith(q, j) && !(single && code[j] === '\n')) { if (code[j] === '\\') j++; j++; }
      if (single && (j >= n || code[j] === '\n')) { snap(i); i++; continue; } // no closing quote on this line: not a string
      const end = Math.min(n, j + q.length);
      for (let k = i; k < end; k++) { snap(k); plain[k] = interp ? 0 : 1; }
      i = end;
      continue;
    }
    snap(i);
    if (c === '(' || c === '{' || c === '[') {
      const print = c === '(' && printOpens.has(i);
      stack.push({ ch: c, print });
      if (print) printDepth++;
    } else if (c === ')' || c === '}' || c === ']') {
      const open = c === ')' ? '(' : c === '}' ? '{' : '[';
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].ch === open) {
          while (stack.length > k) { const e = stack.pop(); if (e.print) printDepth--; }
          break;
        }
      }
    }
    i++;
  }
  snap(n);
  return { top, call, anyPrint, plain };
}

function balancedEnd(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')') { depth--; if (depth === 0) return i; }
  }
  return code.length;
}

// One value read by a literal key or a plain name: ["NAME"], .get("NAME"), .NAME. Any other
// index or .get( may be a loop over every key, so it is not a single access.
function singleAccess(after) {
  if (/^\s*\[\s*(?:'[^'\n]*'|"[^"\n]*")\s*\]/.test(after)) return true;
  if (/^\s*\.\s*get\s*\(\s*(?:'[^'\n]*'|"[^"\n]*")/.test(after)) return true;
  const dot = /^\s*\.\s*([A-Za-z_$][\w$]*)/.exec(after);
  return !!dot && !DUMP_METHODS.test(dot[1]) && dot[1] !== 'get';
}

// True when a for loop's expression (after in or of, up to its colon or closing bracket)
// names the variable other than as a single access.
function loopsOver(code, word, sc, handedOn) {
  for (const m of code.matchAll(/\bfor\b\s*(\(?)/g)) {
    if (sc.plain[m.index]) continue;
    // A for inside a comment (after # or // on its line, outside a string) is prose.
    const lineStart = code.lastIndexOf('\n', m.index) + 1;
    let commented = false;
    for (let k = lineStart; k < m.index && !commented; k++) {
      if (!sc.plain[k] && (code[k] === '#' || (code[k] === '/' && code[k + 1] === '/'))) commented = true;
    }
    if (commented) continue;
    let from = m.index + m[0].length;
    let to;
    if (m[1]) to = balancedEnd(code, from - 1);
    else {
      // A loop header ends at its colon, a comprehension at its bracket; prose ends at neither.
      let depth = 0;
      for (to = from; to < code.length && code[to] !== '\n'; to++) {
        if (sc.plain[to]) continue;
        if ('([{'.includes(code[to])) depth++;
        else if (')]}'.includes(code[to])) { if (depth === 0) break; depth--; }
        else if (code[to] === ':' && depth === 0) break;
      }
      if (to >= code.length || code[to] === '\n') continue;
    }
    const header = code.slice(from, to);
    const inOf = /\b(?:in|of)\b/.exec(header);
    if (!inOf) continue;
    const at = from + inOf.index + inOf[0].length;
    const expr = code.slice(at, to);
    for (const w of expr.matchAll(word)) {
      if (sc.plain[at + w.index] || handedOn(at + w.index)) continue;
      if (!singleAccess(expr.slice(w.index + w[0].length))) return true;
    }
  }
  return false;
}

// True when the code prints the whole environment, directly or through a variable that
// holds it. Handing it to a child prints nothing, so a mention or a held variable that
// stands as an env key or keyword value passes unless its innermost enclosing call is a
// print call. A held variable counts as printed when it is used inside any print call,
// except as a single-name access, as plain text in a string, or as an env value of an
// inner call. Looping over it counts too. Any other use of the whole environment counts
// as printing it. The indirect forms that stay open are listed in docs/agent-guard.md.
function printsEnvironment(code) {
  const printOpens = new Set();
  for (const m of code.matchAll(PRINT_CALL)) printOpens.add(m.index + m[0].length - 1);
  const sc = scanCode(code, printOpens);
  const vars = new Set();
  for (const m of code.matchAll(ENV_MENTION)) {
    const before = code.slice(0, m.index);
    const byVar = HELD_BY_VAR.exec(before);
    const byKey = byVar ? null : HELD_BY_ENV_KEY.exec(before);
    const held = byVar || byKey;
    if (!held) return true;
    const at = held.index;
    const isKeyword = byKey || (byVar[1] === 'env' && sc.top[at] === 40);
    if (isKeyword) {
      if (sc.call[at] === 2) return true;
    } else {
      vars.add(byVar[1]);
    }
  }
  for (const v of vars) {
    const name = v.replace(/\$/g, '\\$');
    const word = new RegExp('(?<![\\w$])(?<!(?<!\\.)\\.)' + name + '(?![\\w$])', 'g');
    // An env key, keyword or shorthand of a call that does not print hands the variable to a child.
    const handedOn = (i) => {
      const pre = code.slice(0, i); const after = code.slice(i + v.length);
      if (sc.call[i] === 2) return false;
      if (v === 'env' && /^\s*=(?!=)/.test(after) && sc.top[i] === 40) return true; // the keyword name itself
      if (v === 'env' && /^\s*:/.test(after) && sc.top[i] === 123) return true; // the key name itself
      return /\benv\s*(?::|=(?!=))\s*(?:\{\s*(?:\.\.\.|\*\*)\s*)?$/.test(pre)
        || (v === 'env' && sc.top[i] === 123 && /[{,]\s*$/.test(pre) && /^\s*[},]/.test(after));
    };
    for (const m of code.matchAll(word)) {
      const i = m.index;
      if (sc.plain[i]) continue;
      const after = code.slice(i + v.length);
      if (/^\s*(?:=(?!=)|:)/.test(after)) continue;
      if (singleAccess(after)) continue;
      if (!sc.anyPrint[i]) continue;
      if (handedOn(i)) continue;
      return true;
    }
    if (loopsOver(code, word, sc, handedOn)) return true;
  }
  return false;
}
const WRITE_CODE = [
  /\bopen\s*\([^)]*,\s*['"][rwabxt+]*[wax+][rwabxt+]*['"]/,
  /\bmode\s*=\s*['"][rwabxt+]*[wax+]/,
  /\.write_text\s*\(/, /\.write_bytes\s*\(/,
  /fileinput[\s\S]*inplace|inplace[\s\S]*fileinput/,
  /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream)\s*\(/,
  /\bFile\.(write|binwrite)\s*\(/, /\bFile\.open\s*\([^)]*['"][wa]/, /\bIO\.write\s*\(/,
  /\bopen\s*\(?\s*[\w$]+\s*,\s*['"]\s*\+?>/,
];

// ps prints each process's environment with the BSD "e" modifier. A BSD cluster is a word
// made only of letters ("eww", "axeo"), so a PID list, a comma list and a variable are not
// one. A value is not one either: the word after a dash cluster that ends in a value letter
// (-o, -p, -C, -u ...), after a BSD cluster that ends in o, O, k, p, t or U, and after a long
// option that takes one without "=" (--pid 12, --sort etime).
const PS_SHORT_VALUE = /^-[A-Za-z]*[oCGgOpqstUuk]$/;
const PS_BSD_VALUE = /[oOkptU]$/;
const PS_LONG_VALUE = new Set(['--pid', '--ppid', '--sid', '--tty', '--user', '--group', '--format', '--sort', '--cols', '--columns', '--width', '--lines', '--rows']);
function psShowsEnvironment(args) {
  let valueNext = false;
  for (const a of args) {
    if (valueNext) { valueNext = false; continue; }
    if (a.startsWith('--')) { valueNext = PS_LONG_VALUE.has(a); continue; }
    if (a.startsWith('-')) { valueNext = PS_SHORT_VALUE.test(a); continue; }
    if (!/^[A-Za-z]+$/.test(a)) continue;
    if (a.includes('e')) return true;
    valueNext = PS_BSD_VALUE.test(a);
  }
  return false;
}

function R(rule, name, detail) { return { allow: false, rule, name, detail }; }
// An env-file-read refusal, with the route of the file it names.
const readRefusal = (name) => R('env-file-read', name, name === P.SETTINGS_LABEL ? SETTINGS_ROUTE : ENV_ROUTE);
// The same for the first protected file a recursive walk found.
const walkRefusal = (hit) => (P.isNamed(P.lastSegment(hit), P.SETTINGS_FILE)
  ? R('env-file-read', P.SETTINGS_LABEL, SETTINGS_ROUTE + ' ' + RECURSIVE_ROUTE)
  : R('env-file-read', P.lastSegment(hit), RECURSIVE_ROUTE));
const base = (t) => path.basename(String(t));

// ---------- word expansion -----------------------------------------------------
function expand(word, state) {
  let v = word.vtext;
  v = v.replace(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g, (m, a, b) => {
    const n = a || b;
    return Object.prototype.hasOwnProperty.call(state.vars, n) ? state.vars[n] : m;
  });
  v = P.homed(v); // a leading ~, $HOME or ${HOME}
  const unknown = v.includes('$');
  const text = v.split(LIT).join('$');
  const alts = word.alts && word.alts.length > 1 ? braceExpand(text) : [text];
  return { text, alts, unknown, dynamic: !!word.dynamic || text.includes(SUB), quoted: !!word.quoted };
}

function fileExists(text, state) {
  try { return fs.existsSync(path.resolve(state.cwd, text)); } catch { return false; }
}
function isLink(text, state) {
  try { return fs.lstatSync(path.resolve(state.cwd, text)).isSymbolicLink(); } catch { return false; }
}
function isDir(text, state) {
  try { return fs.statSync(path.resolve(state.cwd, text)).isDirectory(); } catch { return false; }
}

// ---------- directory tracking -------------------------------------------------------
// state.cwd and state.cwdUnknown are where walks and file tests look. state.vcwd
// is the same directory with each unknown part spelled "$" (CON-315), so that the
// last segment of an unresolved target is kept: cd "$X/.claude" is still .claude.
const snapshot = (s) => ({ cwd: s.cwd, cwdUnknown: s.cwdUnknown, vcwd: s.vcwd, stack: s.stack.slice(), vars: { ...s.vars } });
const known = (a) => !a.unknown && !a.dynamic && a.text !== '-' && !a.text.startsWith('~');
function unknownDir(a) {
  const tail = path.basename(a.text);
  return P.UNRESOLVED.test(tail) || tail === '-' || tail.startsWith('~') ? '/$' : '/$/' + tail;
}
function changeDir(state, a) {
  if (known(a)) {
    state.cwd = path.resolve(state.cwd, a.text); state.vars.PWD = state.cwd; state.cwdUnknown = false;
    state.vcwd = path.resolve(state.vcwd, a.text);
  } else { state.cwdUnknown = true; state.vcwd = unknownDir(a); }
}
const UNKNOWN_DIR = { text: '-', unknown: true, dynamic: false };

function cd(args, state) {
  const arg = args.find((e) => !e.text.startsWith('-'));
  if (arg) return changeDir(state, arg);
  if (args.some((e) => e.text === '-')) return changeDir(state, UNKNOWN_DIR);
  const home = state.vars.HOME || P.homed('~');
  return changeDir(state, { text: home, unknown: home.includes('$'), dynamic: false });
}

function pushd(args, state) {
  if (args.some((e) => e.text === '-n')) return;
  state.stack.push({ cwd: state.cwd, cwdUnknown: state.cwdUnknown, vcwd: state.vcwd });
  const arg = args.find((e) => !/^[-+]/.test(e.text));
  changeDir(state, arg || UNKNOWN_DIR);
}

function popd(state) {
  const top = state.stack.pop();
  if (top) Object.assign(state, top);
}

// The short flags of each program that take a value, to read a cluster.
const VALUE_FLAGS = { env: 'uSC', sudo: 'ughpCDrtTUR', make: 'CfIoWEjlO', tar: 'fbCHTXIgKNVFL' };
const CHDIR_FLAG = { env: 'C', sudo: 'D', make: 'C', tar: 'C' };

// The directories that -C/-D, clustered or attached, and --chdir/--directory (or
// a prefix of them) name among the words of one program.
function toolDirs(tool, ex, from, to) {
  const letter = CHDIR_FLAG[tool];
  const long = tool === 'env' || tool === 'sudo' ? 'chdir' : 'directory';
  const dirs = [];
  for (let i = from; i < to; i++) {
    const t = ex[i].text;
    const m = /^--([a-z]+)(=|$)/.exec(t);
    if (m && m[1].length >= 3 && long.startsWith(m[1])) {
      if (m[2]) dirs.push({ ...ex[i], text: t.slice(m[0].length) });
      else if (ex[i + 1]) dirs.push(ex[++i]);
      continue;
    }
    const rest = clusterValue(t, letter, VALUE_FLAGS[tool]);
    if (rest === null) continue;
    if (rest) dirs.push({ ...ex[i], text: rest });
    else if (ex[i + 1]) dirs.push(ex[++i]);
  }
  return dirs;
}

// tar's old form, without a dash ("tar cfC a.tar dir"): the values follow in the
// order of the letters that take one.
function oldTarDirs(ex, from) {
  const word = ex[from] ? ex[from].text : '';
  if (!/^[A-Za-z]+$/.test(word)) return [];
  const values = [...word].filter((c) => VALUE_FLAGS.tar.includes(c));
  const at = values.indexOf('C');
  const dir = at >= 0 ? ex[from + 1 + at] : null;
  if (dir) return [dir]; // guard-mutation:tar-old-style
  return [];
}

// The directories that env -C, sudo -D, git -C, tar -C and make -C change to, for
// this command only.
function commandDirs(u, ex, start) {
  const dirs = [];
  let wrapper = null; let from = 0;
  const flush = (to) => { if (wrapper) dirs.push(...toolDirs(wrapper, ex, from, to)); };
  for (let i = start; i < u.progIdx; i++) {
    const name = base(ex[i].text);
    if (name === 'env') { flush(i); wrapper = 'env'; from = i + 1; continue; }
    if (name === 'sudo') { flush(i); wrapper = 'sudo'; from = i + 1; } // guard-mutation:chdir-sudo
  }
  flush(u.progIdx);
  if (u.prog === 'git') {
    const sub = gitSubcommand(ex.slice(u.progIdx + 1));
    for (let i = u.progIdx + 1; i < u.progIdx + 1 + sub; i++) if (ex[i].text === '-C' && ex[i + 1]) dirs.push(ex[++i]);
  }
  if (u.prog === 'tar') dirs.push(...toolDirs('tar', ex, u.progIdx + 1, ex.length), ...oldTarDirs(ex, u.progIdx + 1)); // guard-mutation:chdir-tar
  if (u.prog === 'make' || u.prog === 'gmake') dirs.push(...toolDirs('make', ex, u.progIdx + 1, ex.length)); // guard-mutation:chdir-make
  return dirs;
}

// ---------- wrappers -------------------------------------------------------------
// Where `letter` stands in a short-flag word such as -nD or -sCdir: null when it
// does not (another flag before it takes the rest as its value), else the rest of
// the word, which is empty when the value is the next word.
function clusterValue(t, letter, takesValue) {
  if (!/^-[^-]/.test(t)) return null;
  for (let k = 1; k < t.length; k++) {
    if (t[k] === letter) return t.slice(k + 1);
    if (takesValue.includes(t[k])) return null;
  }
  return null;
}

// Does a wrapper flag take the next word as its value? A cluster does when its
// first value letter is its last character. --chd is short for --chdir.
function takesNext(argFlags, t) {
  if (argFlags.includes(t)) return true;
  if (t.startsWith('--')) return t.length >= 5 && '--chdir'.startsWith(t) && argFlags.includes('--chdir');
  for (let k = 1; k < t.length; k++) {
    if (argFlags.includes('-' + t[k])) return k === t.length - 1; // guard-mutation:wrapper-cluster
  }
  return false;
}

function skipWrapperArgs(name, words, j) {
  const spec = WRAPPERS[name];
  const argFlags = spec.argFlags || [];
  let pos = spec.pos || 0;
  while (j < words.length) {
    const t = words[j].text;
    if (t === '--') { j++; break; }
    if (t.startsWith('-') && t.length > 1) {
      j += takesNext(argFlags, t) ? 2 : 1;
      continue;
    }
    if (pos > 0) { pos--; j++; continue; }
    break;
  }
  return j;
}

function unwrap(words, start) {
  let i = start; let viaXargs = false;
  for (let n = 0; n < 10 && i < words.length; n++) {
    const name = base(words[i].text);
    if (!Object.prototype.hasOwnProperty.call(WRAPPERS, name)) return { progIdx: i, prog: name, viaXargs };
    let j = skipWrapperArgs(name, words, i + 1);
    const flags = words.slice(i + 1, j).map((w) => w.text);
    if (name === 'command' && flags.some((f) => /^-[A-Za-z]*[vV]/.test(f))) return { progIdx: i, prog: 'command', viaXargs }; // only looks a name up
    if (name === 'env' && flags.some((f) => f === '--help' || f === '--version')) return { progIdx: i, prog: 'env', viaXargs };
    if (name === 'env') {
      while (j < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[j].text)) j++;
      if (j >= words.length) return { progIdx: i, prog: 'env', envDump: true, viaXargs };
    }
    if (name === 'xargs') {
      viaXargs = true;
      if (j >= words.length) return { progIdx: i, prog: 'echo', viaXargs, noProg: true };
    }
    if (j >= words.length) return { progIdx: i, prog: name, viaXargs };
    i = j;
  }
  return { progIdx: i, prog: i < words.length ? base(words[i].text) : '', viaXargs };
}

function stripKeywords(words) {
  let s = 0;
  while (s < words.length && KEYWORDS.has(words[s].text)) s++;
  return s;
}

// ---------- search-style argument parsing -----------------------------------------
const SEARCH_SPECS = {
  grep: { short: 'efmABCdD', long: ['regexp', 'file', 'max-count', 'after-context', 'before-context', 'context', 'directories', 'devices', 'include', 'exclude', 'exclude-dir', 'exclude-from', 'binary-files', 'label', 'color', 'colour'] },
  rg: { short: 'efgmABCjtTMEr', long: ['regexp', 'file', 'glob', 'iglob', 'max-count', 'after-context', 'before-context', 'context', 'threads', 'type', 'type-not', 'max-columns', 'encoding', 'ignore-file', 'replace', 'sort', 'sortr', 'max-depth', 'color', 'colors', 'pre', 'pre-glob'] },
};

function parseSearch(ex, from, kind) {
  const spec = SEARCH_SPECS[kind];
  const info = { patterns: [], operands: [], shorts: new Set(), longs: new Set(), includes: [], excludes: [], excludeDirs: [], globs: [], uCount: 0 };
  let onlyOperands = false;
  // rg's globs are also kept in order, --iglob ones in lower case (the name is lower case).
  const addGlob = (flag, value) => {
    const v = flag === 'iglob' ? value.toLowerCase() : value;
    const neg = v.startsWith('!');
    info.globs.push({ g: neg ? v.slice(1) : v, neg });
    if (neg) info.excludes.push(v.slice(1)); else info.includes.push(v);
  };
  // Records a flag's value, given its text and the index of the word that holds it.
  const addVal = (flag, v, idx) => {
    if (flag === 'e' || flag === 'regexp' || flag === 'f' || flag === 'file') info.patterns.push(idx);
    else if (flag === 'include') info.includes.push(v);
    else if (flag === 'exclude') info.excludes.push(v);
    else if (flag === 'exclude-dir') info.excludeDirs.push(v);
    else if (flag === 'g' || flag === 'glob' || flag === 'iglob') addGlob(flag, v);
  };
  for (let i = from; i < ex.length; i++) {
    const t = ex[i].text;
    if (onlyOperands || t === '-' || !t.startsWith('-')) { info.operands.push(i); continue; }
    if (t === '--') { onlyOperands = true; continue; }
    if (t.startsWith('--')) {
      const eq = t.indexOf('=');
      const name = eq === -1 ? t.slice(2) : t.slice(2, eq);
      info.longs.add(name);
      if (name === 'unrestricted') info.uCount++;
      if (spec.long.includes(name)) {
        if (eq !== -1) addVal(name, t.slice(eq + 1), i);
        else if (ex[i + 1]) { addVal(name, ex[i + 1].text, i + 1); i++; }
      }
      continue;
    }
    for (let k = 1; k < t.length; k++) {
      const ch = t[k];
      info.shorts.add(ch);
      if (ch === 'u') info.uCount++;
      if (spec.short.includes(ch)) {
        if (k + 1 < t.length) addVal(ch, t.slice(k + 1), i); // value attached, as in -ePATTERN
        else if (ex[i + 1]) { addVal(ch, ex[i + 1].text, i + 1); i++; }
        break;
      }
    }
  }
  if (info.patterns.length === 0 && info.operands.length) info.patterns.push(info.operands.shift());
  return info;
}

// Does an include pattern take this name? For the settings file, in any case.
const takes = (g, name) => P.fnmatch(g, name) || (P.isNamed(name, P.SETTINGS_FILE) && P.caseForms(g).some((f) => P.fnmatch(f, P.SETTINGS_FILE)));

function searchVisible(info) {
  return (name) => {
    if (info.includes.length && !info.includes.some((g) => takes(g, name))) return false;
    return !info.excludes.some((g) => P.fnmatch(g, name));
  };
}

// ---------- the walk, shared by grep -r and find ------------------------------------
function walkOperands(texts, state, visible, skipDir) {
  if (state.cwdUnknown && texts.some((e) => !path.isAbsolute(e.text))) return null;
  const skipped = (root) => ['.git', 'node_modules'].includes(path.basename(root)) || (skipDir && skipDir(path.basename(root)));
  for (const e of texts) {
    if (e.unknown || e.dynamic) continue;
    // Every brace alternative is walked. A glob operand names the directory entries it
    // matches (one level, names only), and those are skipped like any directory name.
    for (const alt of (e.alts || [e.text])) {
      const abs = path.resolve(state.cwd, alt);
      const globbed = P.hasGlob(alt);
      for (const root of globbed ? P.expandGlobOperand(abs) : [abs]) {
        if (globbed && skipped(root)) continue;
        if (!isDir(root, { cwd: '/' })) continue;
        let top = root;
        const real = P.realForm(root, '/');
        if (real) top = real; // guard-mutation:settings-walk-root
        const hit = P.walkFindsProtected(top, visible, skipDir);
        if (hit) return hit;
      }
    }
  }
  return null;
}

// ---------- rule: env-dump -----------------------------------------------------------
const SBT_ENV = /(^|[\s;])(show|print|export)\s+[^;\n]*\benvVars\b/;

function stdinTexts(cmd, state, prevStage) {
  const out = [];
  for (const h of cmd.heredocs) out.push(h.body);
  for (const w of cmd.hereStrings) out.push(expand(w, state).text);
  if (prevStage) out.push(prevStage.words.map((w) => w.text).join(' '));
  return out;
}

function ruleEnvDump(u, ex, cmd, state, prevStage) {
  const prog = u.prog;
  const args = ex.slice(u.progIdx + 1).map((e) => e.text);
  const operands = args.filter((a) => !a.startsWith('-') && !a.startsWith('+'));
  if (prog === 'printenv') return R('env-dump', 'printenv', DUMP_ROUTE); // guard-mutation:env-dump
  if (prog === 'set' && args.length === 0) return R('env-dump', 'set', DUMP_ROUTE);
  if (/^(export|declare|typeset|readonly)$/.test(prog) && operands.length === 0 &&
      (args.length === 0 || args.some((a) => /^-[A-Za-z]*[px]/.test(a)))) return R('env-dump', prog, DUMP_ROUTE);
  if (/^(sbt|sbtn|sbtx)$/.test(prog)) {
    const texts = [args.join(' ')].concat(stdinTexts(cmd, state, prevStage));
    if (texts.some((t) => SBT_ENV.test(t))) return R('env-dump', 'envVars', DUMP_ROUTE);
  }
  if (prog === 'ps' && psShowsEnvironment(args)) return R('env-dump', 'ps', DUMP_ROUTE);
  return null;
}

// ---------- rule: proc-environ ----------------------------------------------------------
function ruleProc(u, ex, cmd, state, isCodeProg) {
  const prog = u.prog;
  if (prog === 'echo' || prog === 'printf') return null;
  if (prog === 'git' && ex.slice(u.progIdx + 1).some((e) => e.text === 'commit')) return null;
  const texts = ex.map((e) => e);
  for (const r of cmd.redirs) texts.push(expand(r.target, state));
  for (const e of texts) {
    if (/\s/.test(e.text) && !isCodeProg) continue; // prose
    if ((e.alts || [e.text]).some((t) => P.procEnviron(t))) return R('proc-environ', 'environ', PROC_ROUTE); // guard-mutation:proc-environ
  }
  for (const t of stdinTexts(cmd, state, null)) {
    if (isCodeProg && P.PROC_ENVIRON.test(t)) return R('proc-environ', 'environ', PROC_ROUTE);
  }
  return null;
}

// ---------- exemptions for env-file-read -----------------------------------------------
function gitSubcommand(args) {
  const argFlags = new Set(['-C', '-c', '--exec-path', '--namespace', '--work-tree', '--git-dir', '--super-prefix', '--config-env']);
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (argFlags.has(t)) { i++; continue; }
    if (t.startsWith('-')) continue;
    return i;
  }
  return -1;
}

// The options of each copier that take a value, per program: -f is a plain flag
// for cp, mv and ln and a filter rule for rsync, where -t keeps times.
const COPY_SHORT_VALUE = { cp: 'tS', mv: 'tS', ln: 'tS', install: 'tSmog', rsync: 'efTBM' };
const COPY_LONG_VALUE = new Set(['--suffix', '--rsh', '--exclude', '--include', '--filter', '--mode', '--owner', '--group', '--strip-program', '--backup-dir', '--temp-dir']);
// Short flags that change the path a result lands at, or keep what was there
// under another name.
const COPY_SHORT_EFFECT = {
  cp: { T: 'exact', b: 'backup', S: 'backup' },
  mv: { T: 'exact', b: 'backup', S: 'backup' },
  ln: { T: 'exact', b: 'backup', S: 'backup', n: 'noDeref' },
  install: { T: 'exact', b: 'backup', S: 'backup' },
  rsync: { R: 'relative', b: 'backup' },
};
// The same as long options. GNU programs accept any prefix of one; rsync does not.
const COPY_LONG_EFFECT = {
  cp: { 'no-target-directory': 'exact', parents: 'parents', backup: 'backup', suffix: 'backup' },
  mv: { 'no-target-directory': 'exact', backup: 'backup', suffix: 'backup', exchange: 'exchange' },
  ln: { 'no-target-directory': 'exact', backup: 'backup', suffix: 'backup', 'no-dereference': 'noDeref' },
  install: { 'no-target-directory': 'exact', backup: 'backup', suffix: 'backup' },
  rsync: { relative: 'relative', backup: 'backup', 'backup-dir': 'backup' },
};
const attached = (word, text) => ({ ...word, text, alts: [text] });

// The operands of a copy, the -t/--target-directory word when there is one, and
// the options that change where a result lands.
function copyArgs(prog, ex, from) {
  const operands = [];
  const opts = {};
  let target = null; let done = false;
  for (let i = from; i < ex.length; i++) {
    const t = ex[i].text;
    // An unquoted expansion on its own, or inside a flag, may be any option.
    if (!done && !ex[i].quoted && (UNRESOLVED_WORD.test(t) || UNRESOLVED_FLAG.test(t))) opts.unclear = true;
    if (!done && t === '--') { done = true; continue; }
    if (done || !t.startsWith('-') || t.length < 2) { operands.push(ex[i]); continue; }
    if (t.startsWith('--')) {
      const eq = t.indexOf('=');
      const name = t.slice(2, eq === -1 ? t.length : eq);
      const rsync = prog === 'rsync';
      if (!rsync && 'target-directory'.startsWith(name)) target = eq === -1 ? ex[++i] : attached(ex[i], t.slice(eq + 1));
      else {
        for (const [full, effect] of Object.entries(COPY_LONG_EFFECT[prog])) if (rsync ? full === name : full.startsWith(name)) opts[effect] = true;
        if (COPY_LONG_VALUE.has(t)) i++;
      }
      continue;
    }
    for (let k = 1; k < t.length; k++) {
      const effect = COPY_SHORT_EFFECT[prog][t[k]];
      if (effect) opts[effect] = true;
      if (!COPY_SHORT_VALUE[prog].includes(t[k])) continue;
      const value = k + 1 < t.length ? attached(ex[i], t.slice(k + 1)) : ex[++i];
      if (t[k] === 't' && prog !== 'rsync') target = value; // guard-mutation:copy-target
      break;
    }
  }
  return { operands, target, opts };
}

function copyExempt(prog, ex, from, state) {
  const { operands, target } = copyArgs(prog, ex, from);
  const dest = target || operands[operands.length - 1];
  if (!dest) return new Set();
  const text = dest.text;
  const destOk = P.isProtectedName(P.lastSegment(text)) || text.endsWith('/') || isDir(text, state) || P.namesSettings(text, state.vcwd);
  return destOk ? 'all' : new Set();
}

// CON-315: does this copy, move or link take the settings file out of its own
// .claude directory, to another one or to a name that is not protected? The source
// may be the file or its directory.
function copyLosesSettings(prog, ex, from, state) {
  let { operands: sources, target, opts } = copyArgs(prog, ex, from);
  let dest = target;
  if (!dest) {
    dest = sources[sources.length - 1];
    if (!dest) return false;
    if (sources.length === 1) dest = attached(dest, '.'); // ln FILE links into this directory
    else sources = sources.slice(0, -1);
  }
  const to = dest.text;
  let into = target !== null || to.endsWith('/') || isDir(to, state);
  if (opts.exact) into = false; // guard-mutation:copy-exact
  // ln -n replaces a link to a directory instead of writing into it.
  let unclear = !!opts.unclear;
  if (opts.noDeref && isLink(to, state)) unclear = true; // guard-mutation:copy-noderef
  const followed = (p) => P.realForm(p, state.vcwd) || path.resolve(state.vcwd, p);
  const sameDir = (a, b) => !P.UNRESOLVED.test(followed(a) + followed(b)) && followed(a) === followed(b);
  const isClaude = (p) => P.isNamed(path.basename(path.resolve(state.vcwd, p)), '.claude') || P.isNamed(path.basename(followed(p)), '.claude');
  // The file may stay in its own directory, or move to an env name outside any .claude.
  const keepsFile = (from, result) => {
    const name = P.lastSegment(result);
    const dir = path.posix.dirname(result);
    if (sameDir(from, dir)) return P.isProtectedName(name) || P.isNamed(name, P.SETTINGS_FILE);
    if (isClaude(dir)) return false; // guard-mutation:copy-other-claude
    return P.isProtectedName(name);
  };
  const lost = (src) => {
    const abs = path.resolve(state.vcwd, src);
    const real = P.realForm(src, state.vcwd);
    const name = P.hasGlob(P.lastSegment(src)) ? P.SETTINGS_FILE : P.lastSegment(src);
    // cp --parents and rsync -R keep the source path below the destination.
    let kept = null;
    if (opts.parents) kept = path.posix.join(path.posix.dirname(src), name); // guard-mutation:copy-parents
    if (opts.relative) kept = path.posix.join(path.posix.dirname(src.split('/./').pop()), name); // guard-mutation:copy-relative
    let result = into ? path.posix.join(to, name) : to;
    if (kept !== null) result = path.posix.join(to, kept);
    // A backup, or an exchange, puts what was there under another name.
    if (opts.backup && P.namesSettings(result, state.vcwd)) return true; // guard-mutation:copy-backup
    if (opts.exchange && P.namesSettings(result, state.vcwd)) return true; // guard-mutation:copy-exchange
    if (P.namesSettings(src, state.vcwd) || (real && P.namesSettings(real, '/'))) {
      if (unclear) return true; // guard-mutation:copy-unclear
      if (!keepsFile(path.dirname(followed(src)), result)) return true; // guard-mutation:settings-copy
    }
    const roots = P.hasGlob(path.basename(abs)) ? P.expandGlobOperand(abs) : [abs];
    // "dir/." (and "dir/" for rsync) copies what is in the directory, not the directory.
    const contents = /(^|\/)\.\.?$/.test(src) || (prog === 'rsync' && src.endsWith('/'));
    return roots.some((root) => {
      const followed = P.realForm(root, '/');
      if (!P.holdsSettings(root) && !(followed && P.holdsSettings(followed))) return false;
      if (unclear) return true;
      let landed = contents || !into ? to : path.posix.join(to, path.basename(root));
      if (kept !== null) landed = path.posix.join(to, src.split('/./').pop());
      if (!sameDir(root, landed)) return true; // guard-mutation:settings-copy-dir
      return false;
    });
  };
  return sources.some((e) => e.alts.some(lost));
}

function exemptIndexes(u, ex, cmd, state, nextXargsNonMeta, search) {
  const prog = u.prog; const from = u.progIdx + 1;
  const set = new Set();
  // Exclusions, filters and jq values are patterns, not files.
  for (let i = 0; i < ex.length; i++) {
    const t = ex[i].text;
    if (/^--(exclude|exclude-dir|ignore)=/.test(t) || t.startsWith('!') || t.startsWith(':!') || t.startsWith(':(exclude)') || t.startsWith('--jq=')) set.add(i);
    if (i > 0 && /^--(exclude|exclude-dir|jq)$/.test(ex[i - 1].text)) set.add(i);
    if (i > 0 && prog === 'gh' && ex[i - 1].text === '-q') set.add(i);
    if (prog === 'tree' && i > 0 && ex[i - 1].text === '-I') set.add(i);
  }
  if (METADATA.has(prog) || prog === 'tee' || prog === 'file') return 'all';
  if (prog === 'env-keys.cjs') return 'all';
  if (INTERP.test(prog) && prog.startsWith('node')) {
    const first = ex.slice(from).find((e) => !e.text.startsWith('-'));
    if (first && base(first.text) === 'env-keys.cjs') return 'all';
  }
  if (prog === 'git') {
    const rel = gitSubcommand(ex.slice(from));
    if (rel >= 0) {
      const sub = ex[from + rel].text;
      const rest = ex.slice(from + rel + 1).map((e) => e.text);
      if (sub === 'add') { if (!rest.some((a) => /^(-p|--patch|-i|--interactive)$/.test(a) || /^-[A-Za-z]*[pi]/.test(a))) return 'all'; }
      else if (['rm', 'check-ignore', 'ls-files', 'status', 'commit'].includes(sub)) return 'all';
      else if (sub === 'grep' && search) { for (const i of search.patterns) set.add(i); }
    }
    return set;
  }
  if (prog === 'find') {
    // A name filter that follows ! or -not leaves files out; it does not name one.
    for (let i = from + 2; i < ex.length; i++) {
      if (/^-(i?name|i?path|iwholename|wholename)$/.test(ex[i - 1].text) && (ex[i - 2].text === '!' || ex[i - 2].text === '-not')) set.add(i);
    }
    const execs = ex.slice(from).some((e) => /^-(exec|execdir|ok|okdir)$/.test(e.text));
    if (!execs && !nextXargsNonMeta) return 'all';
    return set;
  }
  if (COPIERS.has(prog)) {
    const c = copyExempt(prog, ex, from, state);
    return c === 'all' ? 'all' : set;
  }
  if (search) { for (const i of search.patterns) set.add(i); return set; }
  if (SCRIPT_FIRST.has(prog)) {
    const hasE = ex.slice(from).some((e) => /^-(e|f|-expression|-file)$/.test(e.text));
    for (let i = from; i < ex.length; i++) {
      const t = ex[i].text;
      if (/^-(e|f)$/.test(t) || t === '--expression' || t === '--file') { if (ex[i + 1]) set.add(i + 1); i++; continue; }
      if (t.startsWith('-') && t.length > 1) continue;
      if (!hasE) { set.add(i); break; }
    }
    return set;
  }
  return set;
}

// ---------- in-place editing ---------------------------------------------------------------
function clusterInPlace(args, argShort, inPlaceChar) {
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    if (t === '--') break;
    if (t.startsWith('--')) { if (t.startsWith('--in-place') && inPlaceChar === 'i' && argShort.sed) return true; continue; }
    if (!t.startsWith('-') || t.length < 2) continue;
    for (let k = 1; k < t.length; k++) {
      const ch = t[k];
      if (ch === inPlaceChar) return true;
      if (argShort.set.includes(ch)) { if (k + 1 === t.length) i++; break; }
    }
  }
  return false;
}

function inPlaceReason(prog, args, code) {
  if (prog === 'sed' && clusterInPlace(args, { set: 'efl', sed: true }, 'i')) return 'sed -i';
  if (prog === 'perl' && clusterInPlace(args, { set: 'eEIMmFx' }, 'i')) return 'perl -i';
  if (prog === 'ruby' && clusterInPlace(args, { set: 'eIrCFKx' }, 'i')) return 'ruby -i';
  if (/^(gawk|awk|mawk)$/.test(prog)) {
    for (let i = 0; i < args.length - 1; i++) if (args[i] === '-i' && /^inplace/.test(args[i + 1])) return 'awk -i inplace';
    if (args.some((a) => /^-iinplace/.test(a))) return 'awk -i inplace';
  }
  if (code !== null && /^(python[0-9.]*|node|nodejs|ruby|perl)$/.test(prog) && WRITE_CODE.some((re) => re.test(code))) return 'a script that writes a file';
  return null;
}

// ---------- the judge -------------------------------------------------------------------------
function judgeText(text, ctx, state) {
  if (ctx.depth > 6) return null;
  let parsed;
  try { parsed = parse(text); } catch (e) {
    if (e instanceof ParseError) return fallbackText(text, state.vcwd);
    throw e;
  }
  return judgeCommands(parsed, { ...ctx, depth: ctx.depth + 1 }, state);
}

// What a parser failure leaves: a plain text search.
function fallbackText(text, cwd) {
  const name = P.textMentionsProtected(text, cwd);
  if (name) return readRefusal(name);
  if (P.PROC_ENVIRON.test(text)) return R('proc-environ', 'environ', PROC_ROUTE);
  if (/\bprintenv\b/.test(text)) return R('env-dump', 'printenv', DUMP_ROUTE);
  return null;
}

function judgeCommands(parsed, ctx, state) {
  const stages = new Map();
  for (const c of parsed.commands) {
    if (!stages.has(c.pipeline)) stages.set(c.pipeline, []);
    stages.get(c.pipeline).push(c);
  }
  // A cd or an assignment inside a subshell, a substitution or a backtick ends with it.
  const open = new Map(); // group id -> state saved when its first command was reached
  for (const c of parsed.commands) {
    const ids = c.subs || [];
    for (const [id, saved] of [...open]) {
      if (ids.includes(id)) continue;
      Object.assign(state, saved);
      open.delete(id);
    }
    for (const id of ids) {
      if (!open.has(id)) open.set(id, snapshot(state));
    }
    const list = stages.get(c.pipeline);
    const at = list.indexOf(c);
    // An xargs anywhere later in the pipeline receives what this stage prints.
    const later = list.slice(at + 1);
    const next = later.find((st) => nextIsXargsNonMeta(st)) || later[0] || null;
    const r = judgeSimple(c, ctx, state, list[at - 1] || null, next);
    if (r) return r;
  }
  return null;
}

function nextIsXargsNonMeta(next) {
  if (!next || !next.words.length) return false;
  const s = stripKeywords(next.words);
  if (s >= next.words.length) return false;
  const u = unwrap(next.words, s);
  return u.viaXargs && !u.noProg && !METADATA.has(u.prog);
}

function judgeSimple(cmd, ctx, state, prev, next) {
  const ex = cmd.words.map((w) => expand(w, state));
  // Assigning a protected path to a variable: the later use cannot be judged.
  for (const a of cmd.assigns) {
    const v = expand(a.word.value, state);
    const name = P.protectedIn(v.text, state.vcwd);
    if (name) return readRefusal(name);
  }
  const start = stripKeywords(cmd.words);
  for (const r of cmd.redirs) {
    if (r.op !== '<' && r.op !== '<>') continue;
    const t = expand(r.target, state);
    const name = P.protectedIn(t.text, state.vcwd);
    if (name) return readRefusal(name);
    if (P.procEnviron(t.text)) return R('proc-environ', 'environ', PROC_ROUTE);
  }
  if (start >= cmd.words.length) {
    for (const a of cmd.assigns) {
      const v = expand(a.word.value, state);
      if (!v.unknown && !v.dynamic) state.vars[a.name] = v.text; else delete state.vars[a.name];
    }
    return null;
  }
  const u = unwrap(cmd.words, start);
  if (u.envDump) return R('env-dump', 'env', DUMP_ROUTE);
  if (u.viaXargs) {
    // xargs -a FILE (or --arg-file) reads FILE and hands its contents to the program.
    const xi = ex.findIndex((e, i) => i >= start && base(e.text) === 'xargs');
    const stop = u.noProg ? ex.length : u.progIdx;
    for (let i = xi + 1; xi >= 0 && i < stop; i++) {
      const t = ex[i].text;
      const file = t === '-a' || t === '--arg-file' ? (ex[i + 1] ? ex[i + 1].text : '') : t.startsWith('--arg-file=') ? t.slice(11) : /^-a./.test(t) ? t.slice(2) : '';
      if (!file) continue;
      const name = P.protectedIn(file, state.vcwd);
      if (name) return readRefusal(name);
      if (P.procEnviron(file)) return R('proc-environ', 'environ', PROC_ROUTE);
    }
  }
  const dirs = commandDirs(u, ex, start);
  if (!dirs.length) return judgeProgram({ cmd, ctx, state, prev, next, ex, u });
  // tar's -C is positional, so what stands before it is read from here too.
  if (u.prog === 'tar') { // guard-mutation:tar-both
    const r = judgeProgram({ cmd, ctx, state, prev, next, ex, u });
    if (r) return r;
  }
  const saved = snapshot(state);
  // An unknown target leaves cwd alone, so what walks look at is not widened away.
  for (const d of dirs) { if (known(d)) changeDir(state, d); else state.vcwd = unknownDir(d); }
  try { return judgeProgram({ cmd, ctx, state, prev, next, ex, u }); } finally { Object.assign(state, saved); }
}

function judgeProgram({ cmd, ctx, state, prev, next, ex, u }) {
  const prog = u.prog;
  const isShell = SHELLS.has(prog);
  const isInterp = INTERP.test(prog);

  if (prog === 'cd') { cd(ex.slice(u.progIdx + 1), state); return null; }
  if (prog === 'pushd') { pushd(ex.slice(u.progIdx + 1), state); return null; }
  if (prog === 'popd') { popd(state); return null; }

  let r = ruleEnvDump(u, ex, cmd, state, prev);
  if (r) return r;
  r = ruleProc(u, ex, cmd, state, isShell || isInterp);
  if (r) return r;

  // Shells and eval run text: judge it as a command.
  if (isShell || prog === 'eval') {
    const args = ex.slice(u.progIdx + 1);
    // A child shell's cd and variables end with it; eval runs in this shell.
    const child = () => {
      if (isShell) return snapshot(state); // guard-mutation:child-shell
      return state;
    };
    if (prog === 'eval') {
      r = judgeText(args.map((e) => e.text).join(' '), ctx, state);
      if (r) return r;
    } else {
      const k = args.findIndex((e) => /^-[A-Za-z]*c[A-Za-z]*$/.test(e.text));
      if (k >= 0) {
        const script = args.slice(k + 1).find((e) => !e.text.startsWith('-'));
        if (script) { r = judgeText(script.text, ctx, child()); if (r) return r; }
      }
      for (const h of cmd.heredocs) { r = judgeText(h.body, ctx, child()); if (r) return r; }
      for (const w of cmd.hereStrings) { r = judgeText(expand(w, state).text, ctx, child()); if (r) return r; }
    }
  }

  // Interpreters: code given inline or by heredoc is scanned as text.
  let code = null;
  if (isInterp) {
    code = ex.slice(u.progIdx + 1).map((e) => e.text).concat(stdinTexts(cmd, state, null)).join('\n');
    const q = P.quotedProtected(code, state.vcwd);
    if (q) return readRefusal(q);
    if (ENV_PRINT.some((re) => re.test(code)) || printsEnvironment(code)) return R('env-dump', 'environ', DUMP_ROUTE);
  }

  if (COPIERS.has(prog) && copyLosesSettings(prog, ex, u.progIdx + 1, state)) return readRefusal(P.SETTINGS_LABEL);

  // env-file-read
  let search = null; let searchKind = null;
  if (/^(grep|egrep|fgrep)$/.test(prog)) { searchKind = 'grep'; search = parseSearch(ex, u.progIdx + 1, 'grep'); }
  else if (/^(rg|ag)$/.test(prog)) { searchKind = 'rg'; search = parseSearch(ex, u.progIdx + 1, 'rg'); }
  else if (prog === 'git') {
    const rel = gitSubcommand(ex.slice(u.progIdx + 1));
    if (rel >= 0 && ex[u.progIdx + 1 + rel].text === 'grep') { searchKind = 'gitgrep'; search = parseSearch(ex, u.progIdx + 2 + rel, 'grep'); }
  }
  const xargsNext = nextIsXargsNonMeta(next);
  const exempt = exemptIndexes(u, ex, cmd, state, xargsNext, search);
  const shellOrInterp = isShell || isInterp;
  let anyNamed = null;
  for (let i = 0; i < ex.length; i++) {
    const e = ex[i];
    let name = null;
    if (/\s/.test(e.text) && !fileExists(e.text, state)) name = shellOrInterp ? P.textMentionsProtected(e.text, state.vcwd) : null;
    else for (const alt of e.alts) { name = name || P.protectedIn(alt, state.vcwd); }
    if (name && (exempt === 'all' || !exempt.has(i))) anyNamed = name; // an exempt pattern or filter names nothing
    if (exempt !== 'all' && !exempt.has(i) && name) return readRefusal(name); // guard-mutation:env-file-read
  }
  if (anyNamed && xargsNext) return readRefusal(anyNamed === P.SETTINGS_LABEL ? anyNamed : 'xargs');

  // CON-315: rg and ag do not skip a .claude directory that is named as the target,
  // and a positive glob makes rg read ignored files.
  if (searchKind === 'rg' && (search.operands.length || !prev) && !search.longs.has('files')) {
    const targets = search.operands.length ? search.operands.flatMap((i) => ex[i].alts) : ['.'];
    // Each operand is kept as rg is given it: globs are matched against that, not the real path.
    const operands = targets.flatMap((t) => {
      const abs = path.resolve(state.vcwd, t);
      if (!P.hasGlob(path.basename(abs))) return [t];
      return P.expandGlobOperand(abs).map((m) => (path.isAbsolute(t) ? m : path.relative(state.vcwd, m)));
    });
    const globs = search.longs.has('glob-case-insensitive') ? search.globs.map((x) => ({ g: x.g.toLowerCase(), neg: x.neg })) : search.globs;
    const hidden = search.longs.has('hidden') || search.shorts.has('.') || search.uCount >= 2 || P.globsReachHidden(globs);
    if (operands.some((t) => P.searchesSettings(t, state.vcwd, globs, hidden))) { // guard-mutation:settings-search-shell
      return R('env-file-read', P.SETTINGS_LABEL, SETTINGS_ROUTE + ' ' + GLOB_ROUTE);
    }
  }

  // Recursive search over a directory that holds an env file.
  if (searchKind === 'grep' || searchKind === 'rg' || (searchKind === 'gitgrep' && search.longs.has('no-index'))) {
    const noIgnore = search.uCount >= 1 || search.longs.has('no-ignore');
    const hidden = search.longs.has('hidden') || search.shorts.has('.');
    const recursive = searchKind === 'gitgrep' ? true : searchKind === 'grep'
      ? (search.shorts.has('r') || search.shorts.has('R') || search.longs.has('recursive') || search.longs.has('dereference-recursive'))
      : (search.uCount >= 2 || (noIgnore && hidden));
    if (recursive) {
      const dirs = search.operands.length ? search.operands.map((i) => ex[i]) : [{ text: '.', alts: ['.'], unknown: false, dynamic: false }];
      const skipDir = (n) => search.excludeDirs.some((g) => P.fnmatch(g, n));
      const hit = walkOperands(dirs, state, searchVisible(search), skipDir);
      if (hit) return walkRefusal(hit); // guard-mutation:recursive-search
    }
  }
  if (prog === 'find') {
    const args = ex.slice(u.progIdx + 1);
    // The command after -exec, -execdir, -ok or -okdir is judged as a command of
    // its own, for every rule.
    for (let i = 0; i < args.length; i++) {
      if (!/^-(exec|execdir|ok|okdir)$/.test(args[i].text)) continue;
      let j = i + 1;
      while (j < args.length && args[j].text !== ';' && args[j].text !== '+') j++;
      const inner = args.slice(i + 1, j).map((e) => "'" + e.text.replace(/'/g, "'\\''") + "'").join(' ');
      if (inner) { // guard-mutation:find-exec
        r = judgeText(inner, ctx, snapshot(state));
        if (r) return r;
      }
    }
    const progs = [];
    for (let i = 0; i < args.length; i++) {
      if (/^-(exec|execdir|ok|okdir)$/.test(args[i].text) && args[i + 1]) progs.push(base(args[i + 1].text));
    }
    const dangerous = progs.some((p) => !METADATA.has(p)) || xargsNext;
    if (dangerous) {
      const starts = [];
      for (const e of args) { if (e.text.startsWith('-') || e.text === '(' || e.text === '!') break; starts.push(e); }
      if (!starts.length) starts.push({ text: '.', alts: ['.'], unknown: false, dynamic: false });
      const pos = []; const neg = [];
      for (let i = 0; i < args.length - 1; i++) {
        if (/^-i?name$/.test(args[i].text)) {
          const before = args[i - 1] ? args[i - 1].text : '';
          (before === '!' || before === '-not' ? neg : pos).push(args[i + 1].text);
        }
      }
      const visible = (n) => (pos.length === 0 || pos.some((g) => takes(g, n))) && !neg.some((g) => P.fnmatch(g, n));
      const hit = walkOperands(starts, state, visible, null);
      if (hit) return walkRefusal(hit); // guard-mutation:find-walk
    }
  }

  // In-place edits, for the roles that have Write/Edit.
  if (ctx.opts.refuseInPlaceEdits && IN_PLACE_AGENTS.has(ctx.agentType)) {
    const reason = inPlaceReason(prog, ex.slice(u.progIdx + 1).map((e) => e.text), code);
    if (reason) return R('in-place-edit', reason, INPLACE_ROUTE); // guard-mutation:in-place-edit
  }
  return null;
}

function judgeShell(command, ctx) {
  const state = { cwd: ctx.cwd, cwdUnknown: false, vcwd: ctx.cwd, stack: [], vars: { PWD: ctx.cwd } };
  return judgeText(command, { ...ctx, depth: -1 }, state);
}

module.exports = { judgeShell, fallbackText, ENV_ROUTE, SETTINGS_ROUTE, GLOB_ROUTE, PROC_ROUTE };
