// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/shell-words.cjs (the next sync overwrites local edits)
'use strict';
// CON-261: a small shell tokenizer for the agent guard.
//
// It turns a command string into a flat list of simple commands. Each command
// holds its words (after quote removal), leading assignments, redirects and
// heredocs. Command substitutions, backticks, process substitutions and
// subshells are parsed recursively and their commands appear in the same list,
// before the command that holds them.
//
// It does not run anything and never touches the file system. When it cannot
// parse the text (an unclosed quote or substitution) it throws ParseError, and
// the guard falls back to a plain text search.
//
// Plain `.cjs` with no dependencies: a consuming repo may set "type": "module",
// and a hook that crashes on require does not block anything.

class ParseError extends Error {}

const SUB = '\u0001'; // stands for text produced by a substitution
const LIT = '\u0002'; // a literal "$" (quoted or escaped), kept apart from an expansion
const MAX_BRACE_RESULTS = 64;

function isBlank(ch) { return ch === ' ' || ch === '\t' || ch === '\r'; }
function isWordEnd(ch) {
  return ch === undefined || isBlank(ch) || ch === '\n' || ch === ';' || ch === '&' || ch === '|' ||
    ch === '<' || ch === '>' || ch === '(' || ch === ')';
}
function isNameStart(ch) { return /[A-Za-z_]/.test(ch || ''); }

// Brace expansion of an unquoted word: a{b,c}d -> abd, acd. Bounded.
function braceExpand(text) {
  const out = [];
  const walk = (s) => {
    if (out.length >= MAX_BRACE_RESULTS) return;
    let depth = 0; let start = -1;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '{') { if (depth === 0) start = i; depth++; }
      else if (ch === '}' && depth > 0) {
        depth--;
        if (depth === 0) {
          const inner = s.slice(start + 1, i);
          const parts = splitTopLevel(inner);
          if (parts.length > 1) {
            for (const part of parts) walk(s.slice(0, start) + part + s.slice(i + 1));
            return;
          }
        }
      }
    }
    out.push(s);
  };
  walk(text);
  return out;
}
function splitTopLevel(inner) {
  const parts = []; let depth = 0; let cur = '';
  for (const ch of inner) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

class Parser {
  constructor(src, out, depth) {
    this.s = src;
    this.i = 0;
    this.out = out;
    this.depth = depth || 0;
    this.pending = []; // heredocs waiting for their body
    if (this.depth > 24) throw new ParseError('nesting too deep');
  }

  // Pipeline ids are unique across nested parsers, so stages never collide.
  nextPid() { this.out.pidCounter = (this.out.pidCounter || 0) + 1; return this.out.pidCounter; }

  peek(o) { return this.s[this.i + (o || 0)]; }

  // Parses commands until `closer` (')' for a substitution or subshell) or the end of input.
  // Commands of a subshell, a substitution or a backtick get a shared id in cmd.subs, so
  // the judge can undo a cd (and variables) made inside once the group is over.
  parseList(closer) {
    const mark = this.out.length;
    const r = this.parseListInner(closer);
    if (closer === ')') this.tagSub(mark);
    return r;
  }

  tagSub(mark) {
    this.out.subCounter = (this.out.subCounter || 0) + 1;
    for (let k = mark; k < this.out.length; k++) (this.out[k].subs = this.out[k].subs || []).push(this.out.subCounter);
  }

  parseListInner(closer) {
    let pipeline = this.nextPid(); let stage = 0; let cmd = null;
    const newCmd = () => {
      cmd = { words: [], assigns: [], redirs: [], heredocs: [], hereStrings: [], pipeline, stage, nested: this.depth };
      return cmd;
    };
    const finish = () => {
      if (cmd && (cmd.words.length || cmd.assigns.length || cmd.redirs.length || cmd.heredocs.length || cmd.hereStrings.length)) this.out.push(cmd);
      cmd = null;
    };
    for (;;) {
      const ch = this.peek();
      if (ch === undefined) {
        if (closer) throw new ParseError('unclosed ' + closer);
        finish(); return;
      }
      if (isBlank(ch)) { this.i++; continue; }
      if (ch === '\\' && this.peek(1) === '\n') { this.i += 2; continue; }
      if (ch === '\n') {
        this.i++;
        this.readHeredocBodies();
        finish(); pipeline = this.nextPid(); stage = 0; continue;
      }
      if (ch === '#') {
        // A "#" reaches this point only at a word start, so it opens a comment.
        while (this.peek() !== undefined && this.peek() !== '\n') this.i++;
        continue;
      }
      if (ch === ')') {
        this.i++;
        if (closer === ')') { finish(); return; }
        finish(); pipeline = this.nextPid(); stage = 0; continue; // a stray ")" (a case pattern): treat as a separator
      }
      if (ch === ';' || (ch === '&' && this.peek(1) !== '>')) {
        this.i++;
        if ((ch === ';' && this.peek() === ';') || (ch === '&' && this.peek() === '&')) this.i++;
        if (ch === ';' && this.peek() === '&') this.i++;
        finish(); pipeline = this.nextPid(); stage = 0; continue;
      }
      if (ch === '|') {
        this.i++;
        if (this.peek() === '|') { this.i++; finish(); pipeline = this.nextPid(); stage = 0; continue; }
        if (this.peek() === '&') this.i++;
        finish(); stage++; // same pipeline, next stage
        continue;
      }
      if (ch === '(') {
        this.i++;
        finish();
        this.parseList(')');
        pipeline = this.nextPid(); stage = 0;
        continue;
      }
      if (!cmd) newCmd();
      if (this.tryRedirect(cmd)) continue;
      const w = this.parseWord();
      if (cmd.words.length === 0 && w.assignName !== undefined) cmd.assigns.push({ name: w.assignName, word: w });
      else cmd.words.push(w);
    }
  }

  readHeredocBodies() {
    while (this.pending.length) {
      const h = this.pending.shift();
      const lines = [];
      for (;;) {
        if (this.i >= this.s.length) break;
        let j = this.s.indexOf('\n', this.i);
        const line = j === -1 ? this.s.slice(this.i) : this.s.slice(this.i, j);
        this.i = j === -1 ? this.s.length : j + 1;
        const cmp = h.strip ? line.replace(/^\t+/, '') : line;
        if (cmp === h.delim) break;
        lines.push(line);
      }
      h.entry.body = lines.join('\n');
      if (!h.quoted) this.scanExpandable(h.entry.body);
    }
  }

  // Parses $(...) and `...` inside text that the shell would expand (an unquoted heredoc).
  scanExpandable(text) {
    for (let k = 0; k < text.length; k++) {
      const ch = text[k];
      if (ch === '\\') { k++; continue; }
      if (ch === '$' && text[k + 1] === '(' && text[k + 2] !== '(') {
        const p = new Parser(text, this.out, this.depth + 1);
        p.i = k + 2; p.parseList(')'); k = p.i - 1;
      } else if (ch === '`') {
        const end = this.findBacktick(text, k + 1);
        this.subParse(text.slice(k + 1, end).replace(/\\([`$\\])/g, '$1'));
        k = end;
      }
    }
  }

  findBacktick(s, from) {
    for (let k = from; k < s.length; k++) {
      if (s[k] === '\\') { k++; continue; }
      if (s[k] === '`') return k;
    }
    throw new ParseError('unclosed backtick');
  }

  subParse(text) {
    const mark = this.out.length;
    const p = new Parser(text, this.out, this.depth + 1);
    p.parseList(null);
    this.tagSub(mark);
  }

  // Redirects: [fd]<, >, >>, >|, <<, <<-, <<<, <&, >&, &>, &>>, <(, >(.
  tryRedirect(cmd) {
    const start = this.i;
    let k = this.i;
    while (/[0-9]/.test(this.s[k] || '')) k++;
    let op = null;
    const c = this.s[k]; const c1 = this.s[k + 1]; const c2 = this.s[k + 2];
    if (k === this.i && c === '&' && c1 === '>') op = c2 === '>' ? '&>>' : '&>';
    else if (c === '<' && c1 === '<' && c2 === '<') op = '<<<';
    else if (c === '<' && c1 === '<' && c2 === '-') op = '<<-';
    else if (c === '<' && c1 === '<') op = '<<';
    else if (c === '<' && c1 === '(' && k === this.i) op = '<(';
    else if (c === '>' && c1 === '(' && k === this.i) op = '>(';
    else if (c === '<' && c1 === '&') op = '<&';
    else if (c === '>' && c1 === '&') op = '>&';
    else if (c === '>' && c1 === '>') op = '>>';
    else if (c === '>' && c1 === '|') op = '>|';
    else if (c === '<' && c1 === '>') op = '<>';
    else if (c === '<') op = '<';
    else if (c === '>') op = '>';
    if (!op) { this.i = start; return false; }
    this.i = k + op.length;
    if (op === '<(' || op === '>(') {
      this.parseList(')');
      cmd.words.push({ text: SUB, vtext: SUB, quoted: false, dynamic: true, alts: [SUB] });
      return true;
    }
    while (isBlank(this.peek())) this.i++;
    if (op === '<<' || op === '<<-') {
      const raw = this.parseWord({ keepQuoteInfo: true });
      const entry = { delim: raw.text, quoted: raw.quoted, strip: op === '<<-', body: '' };
      cmd.heredocs.push(entry);
      this.pending.push({ entry, delim: raw.text, quoted: raw.quoted, strip: op === '<<-' });
      return true;
    }
    const target = this.parseWord();
    if (op === '<<<') { cmd.hereStrings.push(target); return true; }
    if ((op === '<&' || op === '>&') && /^(\d+|-)$/.test(target.text)) return true;
    cmd.redirs.push({ op, target });
    return true;
  }

  parseWord() {
    let text = ''; let vtext = ''; let quoted = false; let dynamic = false; let braceable = true;
    let rawName = '';  // unquoted prefix, to detect NAME=value
    let assignName; let assignLen = 0;
    let nameOpen = true;
    const add = (t, v, q) => {
      text += t; vtext += (v === undefined ? t : v);
      if (q) { quoted = true; braceable = false; }
    };
    while (!isWordEnd(this.peek())) {
      const ch = this.peek();
      if (ch === '\\') {
        const n = this.peek(1);
        if (n === '\n') { this.i += 2; continue; }
        if (n === undefined) { this.i++; add('\\', '\\', true); continue; }
        this.i += 2;
        add(n, n === '$' ? LIT : n, true); nameOpen = false;
        continue;
      }
      if (ch === "'") {
        const end = this.s.indexOf("'", this.i + 1);
        if (end === -1) throw new ParseError('unclosed single quote');
        const body = this.s.slice(this.i + 1, end);
        this.i = end + 1;
        add(body, body.split('$').join(LIT), true); nameOpen = false;
        continue;
      }
      if (ch === '"') { this.i++; const r = this.parseDouble(); text += r.text; vtext += r.vtext; quoted = true; braceable = false; dynamic = dynamic || r.dynamic; nameOpen = false; continue; }
      if (ch === '$') {
        const n = this.peek(1);
        if (n === "'") { // $'...' ANSI-C quoting
          let k = this.i + 2; let body = '';
          for (; k < this.s.length && this.s[k] !== "'"; k++) {
            if (this.s[k] === '\\' && k + 1 < this.s.length) k++;
            body += this.s[k];
          }
          if (k >= this.s.length) throw new ParseError('unclosed $quote');
          this.i = k + 1; add(body, body.split('$').join(LIT), true); nameOpen = false; continue;
        }
        if (n === '"') { this.i += 2; const r = this.parseDouble(); text += r.text; vtext += r.vtext; quoted = true; braceable = false; dynamic = dynamic || r.dynamic; nameOpen = false; continue; }
        if (n === '(' && this.peek(2) === '(') { this.skipArithmetic(); text += SUB; vtext += SUB; dynamic = true; nameOpen = false; continue; }
        if (n === '(') {
          const from = this.i + 2;
          this.i += 2; this.parseList(')');
          if (this.s.slice(from, this.i - 1).trim() === 'pwd') { text += '$PWD'; vtext += '$PWD'; nameOpen = false; continue; } // $(pwd) is $PWD
          text += SUB; vtext += SUB; dynamic = true; nameOpen = false; continue;
        }
        if (n === '{') {
          const end = this.skipBraceVar();
          const raw = this.s.slice(this.i, end);
          this.scanNested(raw, 0);
          this.i = end; text += raw; vtext += raw; nameOpen = false;
          continue;
        }
        if (isNameStart(n) || /[0-9@*#?!$-]/.test(n || '')) {
          let k = this.i + 1;
          if (isNameStart(n)) { while (/[A-Za-z0-9_]/.test(this.s[k] || '')) k++; } else k++;
          const raw = this.s.slice(this.i, k);
          this.i = k; text += raw; vtext += raw; nameOpen = false;
          continue;
        }
        this.i++; add('$', LIT); nameOpen = false; continue;
      }
      if (ch === '`') {
        const end = this.findBacktick(this.s, this.i + 1);
        this.subParse(this.s.slice(this.i + 1, end).replace(/\\([`$\\])/g, '$1'));
        this.i = end + 1; text += SUB; vtext += SUB; dynamic = true; nameOpen = false; continue;
      }
      if (nameOpen) {
        if (/[A-Za-z0-9_]/.test(ch) && !(rawName === '' && /[0-9]/.test(ch))) rawName += ch;
        else if ((ch === '=' || (ch === '+' && this.peek(1) === '=')) && rawName !== '') {
          // NAME=value or NAME+=value: remember the name and keep reading the value in this word.
          assignName = rawName;
          const op = ch === '+' ? '+=' : '=';
          this.i += op.length;
          text += op; vtext += op;
          assignLen = text.length;
          nameOpen = false;
          continue;
        } else nameOpen = false;
      }
      this.i++; text += ch; vtext += ch;
    }
    return this.finishWord(text, vtext, quoted, dynamic, braceable, assignName, assignLen);
  }

  finishWord(text, vtext, quoted, dynamic, braceable, assignName, assignLen) {
    const w = { text, vtext, quoted, dynamic };
    if (assignName !== undefined) {
      w.assignName = assignName;
      w.value = { text: text.slice(assignLen), vtext: vtext.slice(assignLen), quoted, dynamic };
    }
    w.alts = braceable && /\{[^}]*[,}]/.test(text) ? braceExpand(text) : [text];
    return w;
  }

  skipArithmetic() {
    // at "$(("
    let depth = 0; let k = this.i + 1;
    for (; k < this.s.length; k++) {
      if (this.s[k] === '(') depth++;
      else if (this.s[k] === ')') { depth--; if (depth === 0) { if (this.s[k - 1] === ')') { this.scanNested(this.s.slice(this.i + 3, k - 1), 0); this.i = k + 1; return; } } }
    }
    throw new ParseError('unclosed arithmetic');
  }

  // Command substitutions inside text that is otherwise skipped (an arithmetic
  // expansion, a ${...} default) still run, so each one is parsed as a list.
  scanNested(raw, from) {
    for (let k = raw.indexOf('$(', from); k !== -1; k = raw.indexOf('$(', k + 1)) {
      if (raw[k + 2] === '(') continue;
      let depth = 0; let e = k + 1;
      for (; e < raw.length; e++) {
        if (raw[e] === '(') depth++;
        else if (raw[e] === ')') { depth--; if (depth === 0) break; }
      }
      if (e >= raw.length) throw new ParseError('unclosed substitution');
      this.subParse(raw.slice(k + 2, e));
      k = e;
    }
  }

  // inDouble: inside double quotes a single quote is an ordinary character.
  skipBraceVar(inDouble) {
    let depth = 0;
    // Start after the opening brace of "${".
    for (let k = this.i + 2; k < this.s.length; k++) {
      const ch = this.s[k];
      if (ch === '\\') { k++; continue; }
      if (ch === "'" && !inDouble) { const e = this.s.indexOf("'", k + 1); if (e === -1) throw new ParseError('unclosed ${'); k = e; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') { if (depth === 0) return k + 1; depth--; }
    }
    throw new ParseError('unclosed ${');
  }

  // Inside double quotes. Returns text and the "$"-marked text.
  parseDouble() {
    let text = ''; let vtext = ''; let dynamic = false;
    for (;;) {
      const ch = this.peek();
      if (ch === undefined) throw new ParseError('unclosed double quote');
      if (ch === '"') { this.i++; return { text, vtext, dynamic }; }
      if (ch === '\\') {
        const n = this.peek(1);
        if (n === undefined) throw new ParseError('unclosed double quote');
        if (n === '\n') { this.i += 2; continue; }
        if ('$`"\\'.includes(n)) { this.i += 2; text += n; vtext += (n === '$' ? LIT : n); continue; }
        this.i++; text += '\\'; vtext += '\\'; continue;
      }
      if (ch === '`') {
        const end = this.findBacktick(this.s, this.i + 1);
        this.subParse(this.s.slice(this.i + 1, end).replace(/\\([`$\\])/g, '$1'));
        this.i = end + 1; text += SUB; vtext += SUB; dynamic = true; continue;
      }
      if (ch === '$') {
        const n = this.peek(1);
        if (n === '(' && this.peek(2) === '(') { this.skipArithmetic(); text += SUB; vtext += SUB; dynamic = true; continue; }
        if (n === '(') {
          const from = this.i + 2;
          this.i += 2; this.parseList(')');
          if (this.s.slice(from, this.i - 1).trim() === 'pwd') { text += '$PWD'; vtext += '$PWD'; continue; }
          text += SUB; vtext += SUB; dynamic = true; continue;
        }
        if (n === '{') { const end = this.skipBraceVar(true); const raw = this.s.slice(this.i, end); this.scanNested(raw, 0); this.i = end; text += raw; vtext += raw; continue; }
        if (isNameStart(n)) { let k = this.i + 1; while (/[A-Za-z0-9_]/.test(this.s[k] || '')) k++; const raw = this.s.slice(this.i, k); this.i = k; text += raw; vtext += raw; continue; }
        if (/[0-9@*#?!$-]/.test(n || '')) { const raw = '$' + n; this.i += 2; text += raw; vtext += raw; continue; }
        this.i++; text += '$'; vtext += LIT; continue;
      }
      this.i++; text += ch; vtext += ch;
    }
  }
}

function parse(src) {
  const out = [];
  const p = new Parser(String(src), out, 0);
  p.parseList(null);
  return { commands: out };
}

module.exports = { parse, ParseError, braceExpand, SUB, LIT };
