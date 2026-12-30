'use strict';

// CON-336: what a script can know about whether a ticket is ready to start. Pure:
// it takes the body, the labels and the blockers, and answers with reasons. It
// reads the parts of the ticket definition and never judges the goal.

const { NAMED, NOTES_NAME, MECHANICAL_LABEL, NONE } = require('./parts');

const QUOTE_MAX = 160;

// ---------- reading the body -----------------------------------------------------

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)[\s#]*$/;
const COLLAPSE = /^\s*(\+\+\+|>>>)(?:\s+(.*))?$/;
const DETAILS = /<\/?details\b|<\/?summary\b/i;
const NOTES_TITLE = new RegExp('^[\\s*_`]*' + NOTES_NAME + '\\b', 'i');
const NOTES_SUMMARY = new RegExp('^<details\\b[^>]*>\\s*<summary\\b[^>]*>(?:\\s|<[^>]+>|[*_`#])*' + NOTES_NAME + '\\b', 'i');

const count = (text, re) => (text.match(re) || []).length;
const depthChange = (line) => count(line, /<details\b/gi) - count(line, /<\/details>/gi);

function fenceOpen(line) {
  const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
  return m && !(m[1][0] === '`' && m[2].includes('`')) ? m[1] : null;
}

// The notes block that starts at line `i`, or null.
function notesOpen(lines, i) {
  const line = lines[i];
  const fold = COLLAPSE.exec(line);
  if (fold) return NOTES_TITLE.test(fold[2] || '') ? { marker: fold[1], depth: 1 } : null;
  const head = HEADING.exec(line);
  if (head) return NOTES_TITLE.test(head[2]) ? { level: head[1].length } : null;
  const at = line.search(/<details\b/i);
  if (at < 0) return null;
  // The summary may stand on a following line.
  const from = [line.slice(at)].concat(lines.slice(i + 1, i + 4)).join(' ');
  return NOTES_SUMMARY.test(from) ? { details: true, depth: depthChange(line) } : null;
}

// Each line with two marks: inside the Agent notes block, inside fenced code.
function readLines(description) {
  // Comments are not shown to a reader; keep the line count.
  const source = String(description == null ? '' : description).replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ''));
  const lines = source.split(/\r?\n/);
  const out = [];
  let fence = null;
  let notes = null;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const row = { text, fenced: false, notes: !!notes };
    out.push(row);
    if (fence) {
      row.fenced = true;
      const t = text.trim();
      if (t.startsWith(fence) && t === t[0].repeat(t.length)) fence = null;
      continue;
    }
    const mark = fenceOpen(text);
    if (mark) { fence = mark; row.fenced = true; continue; }
    if (notes && notes.level) {
      const head = HEADING.exec(text);
      if (!head || head[1].length > notes.level) continue;
      notes = null;
      row.notes = false;
    }
    if (!notes) {
      notes = notesOpen(lines, i);
      if (!notes) continue;
      row.notes = true;
      if (notes.details && notes.depth <= 0 && /<\/details>/i.test(text)) notes = null;
    } else if (notes.details) {
      notes.depth += depthChange(text);
      if (notes.depth <= 0 && /<\/details>/i.test(text)) notes = null;
    } else {
      const fold = COLLAPSE.exec(text);
      if (fold && fold[1] === notes.marker) {
        notes.depth += fold[2] && fold[2].trim() ? 1 : -1;
        if (notes.depth === 0) notes = null;
      }
    }
  }
  return out;
}

// ---------- parts ----------------------------------------------------------------

const BY_LOWER = new Map(NAMED.map((n) => [n.toLowerCase(), n]));
const BOLD_PART = new RegExp('^\\s{0,3}(\\*\\*|__)\\s*(' + NAMED.join('|') + ')\\s*:?\\s*\\1\\s*:?(.*)$', 'i');
// Lines the definition puts after the parts, with or without list, bold or code marks.
const AFTER_PARTS = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?[`*_]*(?:origin_kind|origin_ticket|related|blocked by)[`*_]*\s*:/i;
const RULE_LINE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
// An empty checkbox is not a result.
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?!\[[ xX]?\][\s\\]*$)\S/;

// { name, rest } when the line starts a part.
function partAt(line) {
  const bold = BOLD_PART.exec(line);
  if (bold) return { name: BY_LOWER.get(bold[2].toLowerCase()), rest: bold[3] };
  const head = HEADING.exec(line);
  if (!head) return null;
  const title = head[2].replace(/[*_`]/g, '').replace(/:\s*$/, '').trim().toLowerCase();
  return BY_LOWER.has(title) ? { name: BY_LOWER.get(title), rest: '' } : null;
}

const tidy = (s) => s.replace(/\\\s*$/, '').trim();

// A paragraph that opens with a bold label (`**Note:**`) is not part of the part
// before it. `Why` and `Done when` go on until they hold something, because their
// own text may be written under such labels.
const BOLD_LABEL = /^\s{0,3}(\*\*|__)(?:(?!\1).)+?(?::\s*\1|\1\s*:)/;
const stillEmpty = (part) => (part.name === 'Why' && !part.text) || (part.name === 'Done when' && !part.items);

// name -> { text, items }; a part that is written twice holds both.
function readParts(rows) {
  const parts = new Map();
  let current = null;
  const take = (text) => { const t = tidy(text); if (t) current.text = current.text ? current.text + ' ' + t : t; };
  let blank = false;
  for (const row of rows) {
    const paragraph = blank;
    blank = !row.fenced && !row.text.trim();
    if (row.notes) { current = null; continue; }
    if (row.fenced) {
      if (current && !/^\s*(`{3,}|~{3,})/.test(row.text)) take(row.text);
      continue;
    }
    const start = partAt(row.text);
    if (start) {
      current = parts.get(start.name) || { name: start.name, text: '', items: 0 };
      parts.set(start.name, current);
      take(start.rest);
      continue;
    }
    if (HEADING.test(row.text) || AFTER_PARTS.test(row.text) || COLLAPSE.test(row.text) || DETAILS.test(row.text)) {
      current = null;
      continue;
    }
    if (current && paragraph && BOLD_LABEL.test(row.text) && !stillEmpty(current)) current = null;
    if (!current || RULE_LINE.test(row.text)) continue;
    if (LIST_ITEM.test(row.text)) current.items++;
    take(row.text);
  }
  return parts;
}

function hasFirstLine(rows) {
  const first = rows.find((r) => r.text.trim());
  return !!first && !first.notes && !first.fenced && !HEADING.test(first.text) && !partAt(first.text)
    && !COLLAPSE.test(first.text) && !DETAILS.test(first.text);
}

const isNone = (text) => text.replace(/`/g, '').trim().replace(/\.$/, '').trim().toLowerCase() === NONE;
const quote = (text) => '"' + (text.length > QUOTE_MAX ? text.slice(0, QUOTE_MAX) + '...' : text) + '"';

// Reasons about the parts themselves; they come before every other reason.
function partReasons(rows, labels) {
  const parts = readParts(rows);
  const reasons = [];
  const need = (name, missing, empty) => {
    const part = parts.get(name);
    if (!part) reasons.push(missing);
    else if (!part.text) reasons.push(empty);
  };
  if (!hasFirstLine(rows)) reasons.push('add a first line: one sentence, no heading, saying what is true afterwards');
  need('Why', 'add **Why:** with the reason', '**Why:** is empty');
  const done = parts.get('Done when');
  if (!done) reasons.push('add **Done when** with a list of observable results');
  else if (!done.items) reasons.push('**Done when** needs at least one list item');
  need('Decide', 'add **Decide:** none, or the open question', '**Decide:** is empty: write none, or the open question');
  need('Surfaces', 'add **Surfaces:** none, or the surfaces it touches', '**Surfaces:** is empty: write none, or the surfaces');
  const mechanical = labels.some((l) => String(l).trim().toLowerCase() === MECHANICAL_LABEL) || parts.has('Check');
  if (mechanical) {
    const check = parts.get('Check');
    if (!check || !check.text || isNone(check.text)) {
      reasons.push('add **Check:** with the command that proves nothing changed (the ticket is mechanical work)');
    }
  }
  const decide = parts.get('Decide');
  return { reasons, open: decide && decide.text && !isNone(decide.text) ? decide.text : null };
}

// ---------- line and migration numbers -------------------------------------------

const EXTENSIONS = 'js|cjs|mjs|jsx|ts|tsx|py|scala|sbt|java|kt|go|rs|rb|c|h|cc|cpp|hpp|cs|swift|php|sh|bash|zsh|fish|sql|md|json|ya?ml|toml|css|scss|html|vue|svelte|qml|lua|exs?|clj|hs|ml|tf|proto|gradle|xml|ini|cfg';
// The name lengths are bounded so that a very long word cannot stall the match.
const FILE_LINE = new RegExp('[\\w-]{1,120}\\.(?:' + EXTENSIONS + '):\\d+(?![\\w]|\\.\\d)', 'g');
const ANCHOR = /[\w./-]{0,120}#L\d+/g;
// A number followed by one of these is a length, not a line number.
const UNIT = '(?!(?:\\s*(?:-|to)\\s*\\d+)?\\s*-?\\s*(?:%|(?:characters?|chars?|columns?|px|ms|bytes?)\\b))';
const LINE_WORD = new RegExp('\\blines?\\s+\\d+(?![\\w]|[.,]\\d)' + UNIT, 'gi');
const MIGRATION_WORD = new RegExp('\\bmigrations?\\s+\\d+(?![\\w]|[.,]\\d)' + UNIT, 'gi');
const MIGRATION_V = /(?<![\w.-])V\d{2,}(?!\w|\.\d)/g;
const MIGRATION_FILE = /(?<![A-Za-z0-9])V\d+(?:[._]\d+)*__\w+/g;
const SHORT_V = /(?<![\w.-])V\d(?!\w|\.\d)/g;
const LINK = /!?\[((?:[^[\]]|\[[^\]]*\])*)\]\((?:<[^>]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+"[^"]*")?\)/g;

const unescape = (s) => s.replace(/\\([\\`*_[\]()#+\-.!~>|])/g, '$1');
// A markdown link is read as its text, so an auto-linked file name still matches.
const reduce = (s) => s.replace(LINK, '$1').replace(/<?\bhttps?:\/\/\S+/g, ' ').replace(/`|\*\*/g, '');

const found = (texts, ...patterns) => [...new Set(patterns.flatMap((re) => texts.flatMap((t) => t.match(re) || [])))];
const list = (all) => all.slice(0, 5).join(', ') + (all.length > 5 ? ' and ' + (all.length - 5) + ' more' : '');

function numberReasons(rows) {
  const raw = rows.filter((r) => !r.notes).map((r) => unescape(r.text));
  const read = raw.map(reduce);
  const lines = found(read, FILE_LINE, LINE_WORD).concat(found(raw, ANCHOR));
  const migrations = found(read, MIGRATION_FILE, MIGRATION_V, MIGRATION_WORD);
  const short = found(read, SHORT_V);
  const reasons = [];
  if (lines.length) reasons.push('line number outside the Agent notes: ' + list(lines));
  if (migrations.length) reasons.push('migration number outside the Agent notes: ' + list(migrations));
  return { reasons, warnings: short.length ? [list(short) + ' may be a migration number; if so, move it to the Agent notes'] : [] };
}

// ---------- GitHub blockers -------------------------------------------------------

const BLOCKED_BY = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?[`*_]*blocked by[`*_]*\s*:(.*)$/i;
const REFS = /^#\d+(?:(?:\s*(?:,|and\b|&))*\s*#\d+)*$/i;

// The `Blocked by: #<n>` lines of a body. A line outside the notes that cannot be
// read is returned, so that it is never taken for "no blocker".
function blockedBy(description) {
  const numbers = new Set();
  const unreadable = [];
  for (const row of readLines(description)) {
    if (row.fenced) continue;
    const m = BLOCKED_BY.exec(row.text);
    if (!m) continue;
    const rest = tidy(unescape(m[1]).replace(LINK, '$1').replace(/[`*_]/g, '')).replace(/\.$/, '').trim();
    if (rest.toLowerCase() === NONE) continue;
    if (REFS.test(rest)) for (const n of rest.match(/\d+/g)) numbers.add(Number(n));
    else if (!row.notes) unreadable.push(rest);
  }
  return { numbers: [...numbers], unreadable };
}

// ---------- the check -------------------------------------------------------------

// `openBlockers` names the blockers that are not settled; `unreadableBlockers`
// holds the `Blocked by:` lines that name no issue. `missing` counts the reasons
// about parts, which are first.
function checkTicket({ description, labels = [], openBlockers = [], unreadableBlockers = [] }) {
  const rows = readLines(description);
  const parts = partReasons(rows, labels);
  const numbers = numberReasons(rows);
  const reasons = parts.reasons.slice();
  if (parts.open !== null) reasons.push('**Decide:** is open: ' + quote(parts.open));
  if (openBlockers.length) reasons.push('blocker not done: ' + openBlockers.join(', '));
  for (const line of unreadableBlockers) reasons.push('write the blocker as "Blocked by: #<n>", or remove the line: ' + quote(line));
  return { reasons: reasons.concat(numbers.reasons), missing: parts.reasons.length, warnings: numbers.warnings };
}

module.exports = { checkTicket, blockedBy };
