#!/usr/bin/env node
// CON-219: the instance figures in docs/verification-vacuity-2026-09.md are
// derived from the classified entries in sections B and E.
//
//   node scripts/vacuity-figures.cjs [file]          check; exit 1 on any problem
//   node scripts/vacuity-figures.cjs --print [file]  print the generated blocks
//   node scripts/vacuity-figures.cjs --write [file]  rewrite the generated blocks
//
// Each entry ends with classification bullets:
//   - R1+R2: caught|missed — <why>     (section B; the reason is required)
//   - R3: caught|missed [— <why>]      (B and E; reason required for a missed E)
//   - R4: caught|missed [— <why>]      (section B)
//   - Family: <name>                   (section B, exactly when R1+R2 missed)
// There are no defaults: an unclassified entry is an error.
//
// LIMIT: the hand-typed-count scan is a heuristic. It recognises a fixed set of
// phrasings (see countPatterns); a count worded another way passes it.

'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_DOC = path.join(__dirname, '..', 'docs', 'verification-vacuity-2026-09.md');
const EXEMPT = '<!-- not-an-instance-count -->';
const OPEN = /^<!-- generated:([a-z0-9-]+) -->$/;
const CLOSE = /^<!-- \/generated:([a-z0-9-]+) -->$/;

// The one accepted entry form is STRICT_ENTRY. In sections B and E a line that
// otherwise reads as an entry is an error, so no instance is silently skipped.
const STRICT_ENTRY = /^(\d+)\. /;
const ENTRY_LIKE = [
  /^[ \t]{0,3}(?:\*\*|__)?#?\d+[.)](?=[ \t*_]|$)/,
  /^[ \t]{0,3}(?:#{1,6}[ \t]+|[-*+][ \t]+)(?:\*\*|__)?(?:Instance |Item )?#?\d+/,
];
const CLASSIFICATION = /^[ \t]*[-*+][ \t]*(?:\*\*|__)?(?:R1\+R2|R3|R4|Family)(?:\*\*|__)?[ \t]*:/;

const isRejectedEntry = (line) => !STRICT_ENTRY.test(line) && ENTRY_LIKE.some((re) => re.test(line));

// ---- document structure ----------------------------------------------------

// Tags every line with its section letter and whether it is generated output.
function scanLines(lines, errors) {
  const info = [];
  const blocks = [];
  let section = null;
  let open = null;
  lines.forEach((line, i) => {
    const opening = OPEN.exec(line);
    const closing = CLOSE.exec(line);
    // Checked before the heading below can move the line out of the section.
    if (!open && (section === 'B' || section === 'E') && isRejectedEntry(line)) {
      errors.push(`§${section} line ${i + 1}: looks like an entry but is not the "N. " form: "${line.trim()}"`);
    }
    if (!open && /^## /.test(line)) {
      const m = /^## ([A-Z])\. /.exec(line);
      section = m ? m[1] : null;
    }
    let generated = Boolean(open);
    if (opening) {
      if (open) errors.push(`unterminated generated block: ${open.name}`);
      open = { name: opening[1], start: i };
      generated = true;
    } else if (closing) {
      if (!open || open.name !== closing[1]) {
        errors.push(`unmatched closing marker at line ${i + 1}: ${closing[1]}`);
      } else {
        blocks.push({ name: open.name, start: open.start, end: i });
        open = null;
      }
      generated = true;
    }
    info.push({ section, generated });
  });
  if (open) errors.push(`unterminated generated block: ${open.name}`);
  return { info, blocks };
}

// ---- entries ----------------------------------------------------------------

function parseEntries(lines, info, section, errors) {
  const entries = [];
  let entry = null;
  lines.forEach((line, i) => {
    if (info[i].section !== section || info[i].generated || isRejectedEntry(line)) {
      entry = null;
      return;
    }
    const start = STRICT_ENTRY.exec(line);
    if (start) {
      entry = { number: Number(start[1]), lines: [], indices: [] };
      entries.push(entry);
    } else if (entry && line !== '' && !/^\s/.test(line)) {
      entry = null;
    } else if (entry) {
      entry.lines.push(line);
      entry.indices.push(i);
    }
  });
  if (entries.length === 0) errors.push(`§${section}: no numbered entries found`);
  entries.forEach((e, i) => {
    if (e.number !== i + 1) {
      errors.push(`§${section} entry #${e.number}: numbering is not contiguous (expected #${i + 1})`);
    }
  });
  return entries;
}

// Reads the classification bullets; a deeper-indented line continues a value.
function readFields(entry, label, errors) {
  const fields = {};
  let current = null;
  for (const line of entry.lines) {
    const m = /^(\s+)- (R1\+R2|R3|R4|Family):(.*)$/.exec(line);
    if (m) {
      const key = m[2];
      if (key in fields) errors.push(`${label}: duplicate ${key} line`);
      fields[key] = m[3].trim();
      current = { key, indent: m[1].length };
    } else if (current && line.trim() !== '' && /^\s*/.exec(line)[0].length > current.indent) {
      fields[current.key] = `${fields[current.key]} ${line.trim()}`.trim();
    } else {
      current = null;
    }
  }
  return fields;
}

function verdict(fields, key, label, errors, reasonFor) {
  if (!(key in fields)) {
    errors.push(`${label}: missing ${key} line`);
    return null;
  }
  const m = /^(caught|missed)(?: — (.+))?$/.exec(fields[key]);
  if (!m) {
    errors.push(`${label}: unknown ${key} value "${fields[key]}" (expected caught or missed, optionally " — reason")`);
    return null;
  }
  const value = { caught: m[1] === 'caught', reason: m[2] || '' };
  if (reasonFor(value) && !value.reason) errors.push(`${label}: ${key} ${m[1]} needs a reason`);
  return value;
}

// A classification bullet that no parsed entry owns would be counted nowhere.
function reportOrphans(lines, info, entries, errors) {
  const owned = new Set(entries.flatMap((entry) => entry.indices));
  lines.forEach((line, i) => {
    if (!info[i].generated && !owned.has(i) && CLASSIFICATION.test(line)) {
      errors.push(`line ${i + 1}: classification bullet belongs to no entry: "${line.trim()}"`);
    }
  });
}

function classify(lines, info, errors) {
  const bEntries = parseEntries(lines, info, 'B', errors);
  const eEntries = parseEntries(lines, info, 'E', errors);
  reportOrphans(lines, info, [...bEntries, ...eEntries], errors);
  const b = bEntries.map((entry) => {
    const label = `§B entry #${entry.number}`;
    const fields = readFields(entry, label, errors);
    const r12 = verdict(fields, 'R1+R2', label, errors, () => true);
    const r3 = verdict(fields, 'R3', label, errors, () => false);
    const r4 = verdict(fields, 'R4', label, errors, () => false);
    const family = fields.Family || '';
    if (r12 && !r12.caught && !family) errors.push(`${label}: missing Family line`);
    if (r12 && r12.caught && 'Family' in fields) errors.push(`${label}: Family given for a caught entry`);
    return { number: entry.number, r12, r3, r4, family };
  });
  const e = eEntries.map((entry) => {
    const label = `§E entry #${entry.number}`;
    const fields = readFields(entry, label, errors);
    for (const key of ['R1+R2', 'R4', 'Family']) {
      if (key in fields) errors.push(`${label}: ${key} does not apply in §E`);
    }
    const r3 = verdict(fields, 'R3', label, errors, (v) => !v.caught);
    return { number: entry.number, r3 };
  });
  return { b, e };
}

// ---- generated blocks --------------------------------------------------------

function wrap(text, indent = '') {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    // Never start a continuation line with something Markdown reads as a list.
    if (line && candidate.length + indent.length > 76 && !/^([-+*]|\d+\.)$/.test(word)) {
      out.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  out.push(line);
  return out.map((l, i) => (i === 0 ? l : indent + l));
}

function joinList(items) {
  if (items.length === 0) return 'none';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const ids = (entries) => joinList(entries.map((x) => `#${x.number}`));
const bullet = (text) => wrap(`- ${text}`, '  ');

function renderBlocks({ b, e }) {
  const caught = b.filter((x) => x.r12.caught);
  const missed = b.filter((x) => !x.r12.caught);
  const families = new Map();
  for (const x of missed) {
    if (!families.has(x.family)) families.set(x.family, []);
    families.get(x.family).push(x);
  }
  const r3b = b.filter((x) => x.r3.caught);
  const r3e = e.filter((x) => x.r3.caught);
  const r3eMissed = e.filter((x) => !x.r3.caught);
  const r4 = b.filter((x) => x.r4.caught);

  return {
    'instance-total': wrap(`Instances enumerated in this section: **${b.length}**.`),
    'r1r2-caught': [
      ...wrap(`**Would have caught — ${caught.length} of the ${b.length} enumerated instances:**`),
      ...caught.flatMap((x) => bullet(`**#${x.number}** (${x.r12.reason})`)),
    ],
    'r1r2-missed': missed.flatMap((x) => bullet(`**#${x.number}.** ${x.r12.reason}`)),
    'r1r2-partition': [
      ...wrap(`**So R1+R2 catch ${caught.length} of ${b.length} — the partition is ${caught.length} caught / ${missed.length} missed, disjoint, summing to ${b.length}.** The missed instances fall into the following families (${families.size} in all):`),
      '',
      ...[...families].flatMap(([name, members]) => bullet(`${name}: ${ids(members)}`)),
    ],
    'r3-coverage': [
      ...wrap(`R3 would have caught these §B instances: ${ids(r3b)}. It would have caught ${r3e.length} of the ${e.length} §E probe failures (items ${joinList(r3e.map((x) => String(x.number)))}), and misses the following ${r3eMissed.length}:`),
      '',
      ...r3eMissed.flatMap((x) => bullet(`item ${x.number}: ${x.r3.reason}`)),
      '',
      ...wrap(`That is ${r3e.length} caught and ${r3eMissed.length} missed, summing to the ${e.length} entries §E contains.`),
    ],
    'r4-coverage': wrap(`R4 would have caught these §B instances: ${ids(r4)}.`),
    'probe-total': wrap(`Probe failures recorded in this section: **${e.length}**.`),
  };
}

// ---- hand-typed counts -------------------------------------------------------

const WORDS = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
const NUM = `(?<![\\w#§.:/-])(?:\\d+|(?:${WORDS})(?:-(?:one|two|three|four|five|six|seven|eight|nine))?)(?![\\w-])`;
const ORDINAL = '(?<![\\w-])(?:\\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)';

const countPatterns = [
  `${NUM}\\s+(?:[a-z'-]+\\s+){0,2}(?:instances|probe failures|families|caught|missed)\\b`,
  `${NUM}\\s+of\\s+(?:(?:the|those|these)\\s+)?${NUM}`,
  `\\bof\\s+(?:the|those|these)\\s+${NUM}`,
  `${ORDINAL}\\s+(?:consecutive|instance|probe failure)\\b`,
  `\\b(?:instances|probe failures)\\s*\\(\\s*${NUM}\\s*\\)`,
];

// Scans hand-written prose outside section F. Hard-wrapped lines are joined,
// so a count split across a line break is still seen.
function findHandTypedCounts(lines, info) {
  const paragraphs = [];
  let paragraph = null;
  lines.forEach((line, i) => {
    if (info[i].generated || info[i].section === 'F' || line.trim() === '') {
      paragraph = null;
      return;
    }
    if (!paragraph || /^(#|\s{0,4}(?:[-*+]|\d+\.)\s)/.test(line)) {
      paragraph = { text: '', starts: [] };
      paragraphs.push(paragraph);
    }
    const text = line.split(EXEMPT).join('').replace(/[*`]/g, ' ').trim();
    paragraph.starts.push({ offset: paragraph.text.length, line: i });
    paragraph.text += `${text} `;
    if (/^#/.test(line)) paragraph = null;
  });

  const hits = new Map();
  for (const { text, starts } of paragraphs) {
    const lineAt = (offset) => starts.filter((s) => s.offset <= offset).pop().line;
    for (const pattern of countPatterns) {
      for (const m of text.matchAll(new RegExp(pattern, 'gi'))) {
        const first = lineAt(m.index);
        const last = lineAt(m.index + m[0].length - 1);
        if (lines.slice(first, last + 1).some((l) => l.includes(EXEMPT))) continue;
        const phrase = m[0].replace(/\s+/g, ' ');
        hits.set(`${first}:${phrase}`, `hand-typed count at line ${first + 1}: "${phrase}"`);
      }
    }
  }
  return [...hits.values()];
}

// ---- check / write -----------------------------------------------------------

function analyse(source) {
  const lines = source.split('\n');
  const errors = [];
  const { info, blocks } = scanLines(lines, errors);
  const entries = classify(lines, info, errors);
  const rendered = errors.length ? null : renderBlocks(entries);
  if (rendered) {
    for (const name of Object.keys(rendered)) {
      const found = blocks.filter((x) => x.name === name).length;
      if (found === 0) errors.push(`missing generated block: ${name}`);
      if (found > 1) errors.push(`duplicate generated block: ${name}`);
    }
    for (const block of blocks) {
      if (!(block.name in rendered)) errors.push(`unknown generated block: ${block.name}`);
    }
  }
  return { lines, info, blocks, rendered, errors };
}

function staleBlocks({ lines, blocks, rendered }) {
  return blocks.filter((x) => lines.slice(x.start + 1, x.end).join('\n') !== rendered[x.name].join('\n'));
}

function main(argv) {
  const flags = argv.filter((a) => a.startsWith('--'));
  const files = argv.filter((a) => !a.startsWith('--'));
  if (files.length > 1 || flags.length > 1 || flags.some((f) => f !== '--write' && f !== '--print')) {
    console.error('usage: vacuity-figures.cjs [--write | --print] [file]');
    return 2;
  }
  const file = files[0] || DEFAULT_DOC;
  const doc = analyse(fs.readFileSync(file, 'utf8'));

  if (flags[0] === '--print') {
    if (!doc.rendered) {
      doc.errors.forEach((e) => console.error(e));
      return 1;
    }
    for (const [name, body] of Object.entries(doc.rendered)) {
      console.log([`<!-- generated:${name} -->`, ...body, `<!-- /generated:${name} -->`, ''].join('\n'));
    }
    return 0;
  }

  const problems = [...doc.errors];
  if (!problems.length) {
    const stale = staleBlocks(doc);
    if (flags[0] === '--write') {
      // Replace from the bottom up so earlier line numbers stay valid.
      const out = [...doc.lines];
      for (const x of [...stale].reverse()) {
        out.splice(x.start + 1, x.end - x.start - 1, ...doc.rendered[x.name]);
      }
      if (stale.length) fs.writeFileSync(file, out.join('\n'));
    } else {
      problems.push(...stale.map((x) => `stale generated block: ${x.name}`));
    }
  }
  problems.push(...findHandTypedCounts(doc.lines, doc.info));

  if (problems.length) {
    problems.forEach((p) => console.error(p));
    return 1;
  }
  console.log(`ok: ${Object.keys(doc.rendered).length} generated blocks match the entries`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
