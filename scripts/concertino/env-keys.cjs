#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/env-keys.cjs (the next sync overwrites local edits)
'use strict';
// CON-261: print the key names an env file sets, and nothing else.
//
// Usage: node env-keys.cjs <file>
//
// Only upper-case names that stand before "=" are printed, one per line. A
// quoted value may run over several lines (a PEM body, for one): the quote
// state is tracked, so a continuation line is never mistaken for a key and
// never printed. Lines that are not blank, not a comment and not a KEY=value
// line are not printed; their count goes to stderr.
//
// This is the sanctioned way for an agent to look at an env file. It is the
// reason the guard allows `node scripts/concertino/env-keys.cjs <file>`.

const fs = require('fs');

const ASSIGN = /^(?:export[ \t]+)?([A-Z][A-Z0-9_]*)=(.*)$/;

// Whether a value, starting at its first character, leaves a quote open.
// Returns the quote character still open at the end of the line, or null.
function openQuoteAfter(value, quote) {
  let q = quote;
  let i = 0;
  if (!q) {
    if (value[0] === "'" || value[0] === '"') { q = value[0]; i = 1; } else return null;
  }
  for (; i < value.length; i++) {
    const ch = value[i];
    if (q === '"' && ch === '\\') { i++; continue; }
    if (ch === q) return null;
  }
  return q;
}

function keysOf(text) {
  const names = [];
  let skipped = 0;
  let open = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (open) { open = openQuoteAfter(line, open); continue; }
    const trimmed = line.replace(/^[ \t]+/, '');
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const m = ASSIGN.exec(trimmed);
    if (!m) {
      // A skipped line can still open a quote that runs over later lines.
      skipped++;
      const eq = trimmed.indexOf('=');
      if (eq >= 0) open = openQuoteAfter(trimmed.slice(eq + 1).replace(/^[ \t]+/, ''), null);
      continue;
    }
    names.push(m[1]);
    open = openQuoteAfter(m[2], null);
  }
  return { names, skipped };
}

function main() {
  const file = process.argv[2];
  if (!file) { process.stderr.write('usage: node env-keys.cjs <file>\n'); process.exit(1); }
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    process.stderr.write('env-keys: cannot read ' + file + ' (' + e.code + ')\n');
    process.exit(1);
  }
  const { names, skipped } = keysOf(text);
  if (names.length) process.stdout.write(names.join('\n') + '\n');
  if (skipped) process.stderr.write('env-keys: skipped ' + skipped + ' line' + (skipped === 1 ? '' : 's') + ' that are not KEY=value lines\n');
}

if (require.main === module) main();

module.exports = { keysOf };
