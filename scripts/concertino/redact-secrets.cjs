#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/redact-secrets.cjs (the next sync overwrites local edits)
'use strict';
// CON-261: mask secret-shaped strings in a file that is about to be kept as evidence.
//
// Usage: node redact-secrets.cjs <source> <dest>
//
// Exit 0: something was masked and the masked copy was written to <dest>.
// Exit 3: nothing matched (or the file holds a NUL byte, so it is not text);
//         <dest> is not written and the caller copies the source as it is.
// Exit 1: it could not run. stderr says why, without any value.
//
// Each match becomes [REDACTED:<kind>]. The source is never changed. stderr
// gets a count, never a masked value. Works on bytes (latin1), so every byte
// outside a match comes out exactly as it went in.
//
// A pattern list cannot recognise every secret. docs/agent-guard.md says what
// it does not cover.

const fs = require('fs');

const mask = (kind) => '[REDACTED:' + kind + ']';

// Fixed-shape tokens, then blocks, then URL passwords. Order matters: the
// Anthropic shape is taken before the broader OpenAI one.
const TOKEN_RULES = [
  ['private-key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g],
  // A block cut off before its END line: the BEGIN line and the lines after it that
  // look like key data (long base64 or a key header), never past a quote. The
  // separator is a newline or a JSON "\n" escape.
  ['private-key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:(?:\r?\n|\\n)[ \t]*(?:[A-Za-z0-9+/=]{20,}|(?:Proc-Type|DEK-Info|Comment|Subject): [^\r\n"\\]*))*/g],
  ['anthropic-key', /sk-ant-[A-Za-z0-9_-]{20,}/g],
  // The body must hold a digit or an upper-case letter, so a long hyphenated slug is kept.
  ['openai-key', /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)?(?=[A-Za-z0-9_-]*[0-9A-Z])[A-Za-z0-9_-]{20,}/g],
  ['google-client-secret', /GOCSPX-[A-Za-z0-9_-]{20,}/g],
  ['google-api-key', /AIza[0-9A-Za-z_-]{35}/g],
  ['github-token', /gh[pousr]_[A-Za-z0-9]{36,}/g],
  ['github-token', /github_pat_[A-Za-z0-9_]{40,}/g],
  ['aws-access-key-id', /(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])/g],
  ['slack-token', /xox[abprs]-[A-Za-z0-9-]{10,}/g],
  ['linear-key', /lin_api_[A-Za-z0-9]{30,}/g],
  ['resend-key', /(?<![A-Za-z0-9_])re_[A-Za-z0-9]{24,}(?![A-Za-z0-9_])/g],
];
// scheme://user:password@host. The user may be empty. The password stops at a
// quote, a backtick, a comma, white space and brackets, so compact JSON and
// markdown around a URL are never widened over.
const URL_PASSWORD = /((?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`,<>()[\]{}|\\]*:)([^\s@/'"`,<>()[\]{}|\\]+)(@)/gi;
// The name ends in one of the words, and may be just the word.
const SECRET_NAME = '(?:[A-Z][A-Z0-9_]*)?(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY|MASTER_KEY)';
// A secret name followed by "=" or by "->" (the form sbt prints a map in).
// A name may also start after a JSON escape (\n, \r, \t, as two characters) and after a
// colour code (ESC[32m or its JSON form), where the letter before it is part of the escape.
const NAME_START = '(?:(?<![A-Za-z0-9_])|(?<=\\\\[nrt])|(?<=\\[[0-9;]*m))';
const NAME_EQ = new RegExp(NAME_START + '(' + SECRET_NAME + ')=(?!=)', 'g');
const NAME_ARROW = new RegExp(NAME_START + '(' + SECRET_NAME + ')([ \\t]*->[ \\t]*)', 'g');
// What may stand before a name that begins its line: white space, a diff or list
// marker, "export", or a grep -n prefix such as "12:" or "file:12:".
const LINE_START = /^(?:[ \t]*[>+*-]?[ \t]*(?:export[ \t]+)?|(?:[^\s:]*:)?\d+:[ \t]*(?:export[ \t]+)?)$/;
// A bare value ends at white space, a quote, a backtick, a backslash, | , ; & or a closing bracket.
const VALUE_END = /[\s"'`\\|,;&)\]}]/;

const placeholder = (v) => v.length < 8 || /^(\[REDACTED|[$<{])/.test(v);

// Where the value that starts at `from` ends. A name that begins its line takes the
// rest of the line (D9). A value in a quote or backtick pair ends at its twin; a
// quoted value ends at its closing quote; anything else ends at VALUE_END.
// The index where a run of backslashes that ends at `close` begins, not before `from`.
function beforeBackslashes(text, close, from) {
  let k = close;
  while (k - 1 >= from && text[k - 1] === '\\') k--;
  return k;
}

// A value that opens with an escaped quote (a JSON string holds NAME=\"value\"): the run of
// backslashes and the quote. Returns the value's start and end, or null.
function escapedQuoted(text, from, lineEnd) {
  const m = /^(\\+)(["'`])/.exec(text.slice(from, from + 40));
  if (!m) return null;
  const start = from + m[0].length;
  const run = m[1].length;
  let i = start;
  while (i < lineEnd) {
    const close = text.indexOf(m[2], i);
    if (close === -1 || close > lineEnd) return null;
    let k = close;
    while (k - 1 >= start && text[k - 1] === '\\') k--;
    if (close - k === run) return [start, k];
    i = close + 1;
  }
  return null;
}

function lineEndOf(text, from) {
  let e = text.indexOf('\n', from);
  if (e === -1) e = text.length;
  return e;
}

function valueEnd(text, from, opener, atLineStart) {
  let lineEnd = text.indexOf('\n', from);
  if (lineEnd === -1) lineEnd = text.length;
  if (text[lineEnd - 1] === '\r') lineEnd--;
  if (opener) { // an escaped quote (a JSON string) ends the value before its backslash
    const close = text.indexOf(opener, from);
    if (close !== -1 && close <= lineEnd) return beforeBackslashes(text, close, from);
  }
  else if (atLineStart) return lineEnd;
  const q = text[from];
  if (q === '"' || q === "'") { const close = text.indexOf(q, from + 1); if (close !== -1 && close < lineEnd) return close + 1; }
  let i = from;
  while (i < lineEnd && !VALUE_END.test(text[i])) i++;
  return i;
}

function maskAssignments(text, bump) {
  let out = ''; let pos = 0;
  for (const re of [NAME_EQ, NAME_ARROW]) {
    out = ''; pos = 0; re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      const arrow = re === NAME_ARROW;
      const valueStart = m.index + m[0].length;
      const lineStart = text.lastIndexOf('\n', m.index - 1) + 1;
      const before = text.slice(lineStart, m.index);
      const last = before.slice(-1);
      const opener = (last === '"' || last === "'" || last === '`') ? last : '';
      const atLineStart = !arrow && !opener && LINE_START.test(before);
      let from = valueStart;
      let end;
      const esc = arrow ? null : escapedQuoted(text, valueStart, lineEndOf(text, valueStart));
      if (esc) { from = esc[0]; end = esc[1]; }
      else end = valueEnd(text, valueStart, opener, atLineStart);
      const value = text.slice(from, end);
      const skip = placeholder(value) || (arrow && /^[A-Z][A-Z0-9_]*$/.test(value));
      if (skip) { re.lastIndex = valueStart; continue; } // look inside the value for a later one
      bump('secret-assignment');
      out += text.slice(pos, from) + mask('secret-assignment');
      pos = end; re.lastIndex = end;
    }
    text = out + text.slice(pos);
  }
  return text;
}

function redact(latin1) {
  let text = latin1;
  const counts = {};
  const bump = (kind) => { counts[kind] = (counts[kind] || 0) + 1; };

  for (const [kind, re] of TOKEN_RULES) {
    text = text.replace(re, () => { bump(kind); return mask(kind); });
  }
  text = text.replace(URL_PASSWORD, (m, head, pass, at) => {
    if (/^(\[REDACTED|[$<{])/.test(pass)) return m;
    bump('url-password');
    return head + mask('url-password') + at;
  });
  text = maskAssignments(text, bump);
  const count = Object.values(counts).reduce((a, b) => a + b, 0);
  return { text, count, counts };
}

function main() {
  const [src, dest] = process.argv.slice(2);
  if (!src || !dest) { process.stderr.write('usage: node redact-secrets.cjs <source> <dest>\n'); process.exit(1); }
  let buf;
  try { buf = fs.readFileSync(src); } catch (e) {
    process.stderr.write('redact-secrets: cannot read the source (' + e.code + ')\n');
    process.exit(1);
  }
  if (buf.includes(0)) process.exit(3);
  const { text, count, counts } = redact(buf.toString('latin1'));
  if (count === 0) process.exit(3);
  try { fs.writeFileSync(dest, Buffer.from(text, 'latin1')); } catch (e) {
    process.stderr.write('redact-secrets: cannot write the copy (' + e.code + ')\n');
    process.exit(1);
  }
  const kinds = Object.keys(counts).sort().join(', ');
  process.stderr.write('redact-secrets: masked ' + count + ' secret-shaped string' + (count === 1 ? '' : 's') + ' (' + kinds + ')\n');
  process.exit(0);
}

if (require.main === module) main();

module.exports = { redact };
