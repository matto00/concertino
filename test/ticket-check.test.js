'use strict';
// CON-336: the rules of `concertino ticket check`, on invented tickets. Every
// rule is tried in both directions: a false alarm stops work.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { checkTicket, blockedBy } = require('../lib/ticket/check');
const { PARTS, MECHANICAL_LABEL } = require('../lib/ticket/parts');
const { ticketBody } = require('../lib/cli/ticket-command');
const { GOOD, OLD } = require('./support/ready-fixture');

const ROOT = path.resolve(__dirname, '..');
const reasons = (description, over) => checkTicket(Object.assign({ description }, over)).reasons;
const ready = (description, over) => assert.deepStrictEqual(reasons(description, over), [], description);
const one = (description, pattern, over) => {
  const all = reasons(description, over);
  assert.strictEqual(all.length, 1, JSON.stringify(all));
  assert.match(all[0], pattern);
};
const swap = (from, to) => {
  assert.ok(GOOD.includes(from), from);
  return GOOD.replace(from, to);
};
const after = (text) => GOOD + '\n\n' + text;

test('the part list is the definition\'s table: names, order, optional, mechanical', () => {
  const definition = fs.readFileSync(path.join(ROOT, 'core', 'commands', 'ticket.md'), 'utf8');
  const table = definition.split('\n| Part | Rule |\n')[1].split('\n\n')[0].split('\n').slice(1);
  const rows = table.map((line) => {
    const [, label, rule] = line.split('|').map((c) => c.trim());
    return {
      label: label.replace(/`/g, ''),
      optional: /\bOptional\.$/.test(rule),
      mechanical: rule.startsWith('Mechanical work only'),
    };
  });
  assert.deepStrictEqual(rows, PARTS.map((p) => ({ label: p.label, optional: !!p.optional, mechanical: !!p.mechanical })));
  for (const p of PARTS) assert.ok(p.label.includes(p.name), p.label);
});

test('the definition\'s three examples pass as rendered for every provider', () => {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
  for (const kind of ['linear', 'github', 'local']) {
    const body = ticketBody(Object.assign({}, config, { ticketProvider: { kind, idExample: 'ABC-1' } }), path.join(ROOT, 'core'));
    const examples = [...body.matchAll(/```markdown\n([^]*?)\n```\n/g)].map((m) => m[1]);
    assert.strictEqual(examples.length, 3);
    // It says how mechanical work is marked, under the label the check reads.
    assert.ok(body.includes('the label `' + MECHANICAL_LABEL + '`') && body.includes('`concertino ticket check`'), kind);
    assert.ok(examples[0].includes('Agent notes (as of 3f2a1c9'), kind);
    for (const e of examples) assert.deepStrictEqual(checkTicket({ description: e }), { reasons: [], missing: 0, warnings: [] }, kind + '\n' + e);
  }
});

test('an old-format ticket names every part to add', () => {
  const r = checkTicket({ description: OLD });
  assert.strictEqual(r.missing, r.reasons.length);
  const all = r.reasons.join('\n');
  for (const part of ['first line', '**Why:**', '**Done when**', '**Decide:**', '**Surfaces:**']) assert.ok(all.includes(part), part);
  assert.doesNotMatch(all, /Must not|Check/);
  assert.strictEqual(reasons('').length, 5);
  assert.strictEqual(reasons(null).length, 5);
});

test('each missing or empty part is one reason', () => {
  ready(GOOD);
  one(swap('A reading list can be exported as a file.\n\n', ''), /first line/);
  one('# Export\n\n' + GOOD, /first line/);
  one(swap('**Why:** Readers copy the titles by hand. `reported`\n', ''), /add \*\*Why:\*\*/);
  one(swap(' Readers copy the titles by hand. `reported`', ''), /\*\*Why:\*\* is empty/);
  one(swap('**Done when**\n* The file holds every title on the list.\n', ''), /add \*\*Done when\*\*/);
  one(swap('* The file holds', 'The file holds'), /\*\*Done when\*\* needs at least one list item/);
  one(swap('* The file holds every title on the list.', '* [ ]'), /needs at least one list item/);
  one(swap('**Decide:** none\n', ''), /add \*\*Decide:\*\*/);
  one(swap('**Surfaces:** none', ''), /add \*\*Surfaces:\*\*/);
  one(swap('**Surfaces:** none', '**Surfaces:**'), /\*\*Surfaces:\*\* is empty/);
});

test('the forms a part may be written in', () => {
  ready(swap('**Why:**', '**Why**:'));
  ready(swap('**Why:**', '## Why\n'));
  ready(swap('**Done when**', '**Done when:**'));
  ready(swap('**Done when**', '### Done when:'));
  ready(swap('**Done when**\n* The file', '**Done when**\n\n- [ ] The file'));
  ready(swap('**Done when**\n* The file', '**Done when**\n1. The file'));
  ready(swap('**Decide:** none', '**Decide:** `None`.'));
  // Linear keeps a hard line break as a backslash.
  ready(swap('**Decide:** none', '**Decide:** none\\'));
  ready(after('---'));
  ready(swap('**Surfaces:** none', '**Surfaces:**\nnone'));
});

test('an open decision is a reason that quotes it', () => {
  one(swap('**Decide:** none', '**Decide:** CSV or JSON? The owner settles it.'), /Decide:\*\* is open: "CSV or JSON\? The owner settles it\."/);
  one(swap('**Decide:** none', '**Decide:**\n* CSV or JSON?'), /is open/);
  one(swap('**Decide:** none', '**Decide:** none, unless JSON is wanted'), /is open/);
  one(swap('**Decide:** none', '**Decide:**'), /is empty/);
});

test('a later paragraph with a bold label is not part of the part before it', () => {
  ready(swap('**Decide:** none', '**Decide:** none\n\n**Ruled (2026-01-02):** export as CSV.'));
  ready(swap('**Decide:** none', '**Decide:** none\n\n__Ruled__: CSV.'));
  one(after('**Check:** none\n\n**Note:** later.'), /add \*\*Check:\*\*/);
  one(after('**Check:**\n\n**Note:** later.'), /add \*\*Check:\*\*/);
  one(swap('**Decide:** none', '**Decide:**\n\n**Format:** CSV?'), /\*\*Decide:\*\* is empty/);
  // A list of questions, and bold text with no label, stay with Decide.
  one(swap('**Decide:** none', '**Decide:**\n\n* **Format:** CSV or JSON?\n* Who settles it?'), /is open: ".*CSV or JSON\?/);
  one(swap('**Decide:** none', '**Decide:** none\n\n**Unless** JSON is wanted.'), /is open/);
  // Why and Done when may be written under labels of their own.
  ready(swap('**Why:** Readers', '**Why:**\n\n**Today:** Readers'));
  ready(swap('**Done when**\n* The file', '**Done when**\n\n**Export:**\n* The file'));
});

test('origin, related and blocker lines end a part, with any marks', () => {
  for (const line of ['origin_kind: followup', '* `origin_kind`: followup', '- **origin_ticket:** ABC-1', 'Related: [x](https://example.invalid/x)', 'Blocked by: #3']) {
    one(swap('**Surfaces:** none', '**Surfaces:**\n' + line), /\*\*Surfaces:\*\* is empty/);
    one(after('**Check:**\n' + line), /add \*\*Check:\*\*/);
    ready(after(line));
    ready(swap('**Surfaces:** none', '**Surfaces:** none\n' + line));
  }
});

test('mechanical work names its check', () => {
  const labels = ['Mechanical'];
  one(GOOD, /add \*\*Check:\*\*/, { labels });
  one(after('**Check:** none'), /add \*\*Check:\*\*/);
  one(after('**Check:**'), /add \*\*Check:\*\*/, { labels });
  ready(after('**Check:** the export snapshot tests pass unchanged.'), { labels });
  ready(after('**Check:**\n\n```\nnpm test\n```'), { labels });
  ready(GOOD, { labels: ['mechanical-keyboard', 'Bug'] });
});

test('the Agent notes block, in every form, holds no part and any number', () => {
  const inside = 'Look at store.py:42, line 7 and V42__add.sql.\n**Decide:** JSON?';
  const title = 'Agent notes (as of 1a2b3c4, may be stale)';
  const blocks = [
    '+++ ' + title + '\n\n' + inside + '\n\n+++',
    '>>> ' + title + '\n' + inside + '\n>>>',
    '<details><summary>' + title + '</summary>\n\n' + inside + '\n\n</details>',
    '<details>\n<summary>' + title + '</summary>\n\n<details><summary>more</summary>\nx\n</details>\n' + inside + '\n</details>',
    '## ' + title + '\n' + inside + '\n### Files\nstore.py:42',
    // Never closed: it runs to the end.
    '+++ ' + title + '\n' + inside,
    '+++ ' + title + '\n+++ Trace\nx\n+++\n' + inside + '\n+++',
    '+++ ' + title + '\n```diff\n+++\n```\n' + inside + '\n+++',
  ];
  for (const block of blocks) ready(after(block));
  // What follows a closed block is body again.
  for (const block of blocks.slice(0, 4)) one(after(block + '\n\nSee store.py:9'), /line number outside the Agent notes: store\.py:9$/);
  one(after('## ' + title + '\nx\n## Later\nline 3'), /line 3/);
  // Another collapsible block, and a fence that only mentions the format, are body.
  one(after('+++ Trace\nstore.py:42\n+++'), /store\.py:42/);
  one(after('```\n+++ Agent notes\n```\nstore.py:42'), /store\.py:42/);
  one(after('<details><summary>Trace</summary>\nstore.py:42\n</details>'), /store\.py:42/);
  // Parts inside a fenced example do not count.
  assert.strictEqual(reasons('One thing is true.\n\n```\n' + GOOD + '\n```').length, 4);
});

test('line numbers outside the notes', () => {
  for (const [text, quoted] of [
    ['See store.py:42 first.', 'store.py:42'],
    ['See [store.py](<http://store.py>):42 first.', 'store.py:42'],
    ['See `store.py`:42 first.', 'store.py:42'],
    ['See https://example.invalid/blob/main/a.js#L10 first.', '#L10'],
    ['It fails at line 12.', 'line 12'],
    ['It fails on lines 10-20.', 'lines 10'],
    ['```\nat read (store.ts:8:3)\n```', 'store.ts:8'],
  ]) {
    const all = reasons(after(text));
    assert.strictEqual(all.length, 1, text + ' ' + JSON.stringify(all));
    assert.ok(all[0].startsWith('line number outside') && all[0].includes(quoted), text + ' ' + all[0]);
  }
});

test('migration numbers outside the notes', () => {
  for (const text of ['Comes after V42.', 'Add V7__lists.sql.', 'Add V7\\_\\_lists.sql.', 'Undo migration 12.', 'Migrations 3 and 4 clash.']) {
    one(after(text), /^migration number outside the Agent notes: /);
  }
  const r = checkTicket({ description: after('The V8 engine is used.') });
  assert.deepStrictEqual(r.reasons, []);
  assert.strictEqual(r.warnings.length, 1);
  assert.match(r.warnings[0], /^V8 may be a migration number/);
});

test('numbers that are neither are not reported', () => {
  for (const text of [
    'Version v1.4.2 and V12.3 are supported.',
    'The server listens on port 8080 at localhost:3000.',
    'A file holds at most 500 lines.',
    'Wrap at line 80 characters, or lines 80 to 100 chars, or line 2 px.',
    'Follows CON-12, #185 and migration #185.',
    'The deadline 2026 and the pipeline 4 stay.',
    'Starts at 10:30 with a 3:1 ratio, on python:3.12.',
    'A CSV4 reader, UTF8 text and SHA256 sums.',
    'See [the guide](https://example.invalid/V12/guide).',
  ]) {
    const r = checkTicket({ description: after(text) });
    assert.deepStrictEqual(r, { reasons: [], missing: 0, warnings: [] }, text);
  }
});

test('open blockers and unreadable blocker lines are reasons', () => {
  one(GOOD, /^blocker not done: ABC-2, ABC-3$/, { openBlockers: ['ABC-2', 'ABC-3'] });
  one(GOOD, /write the blocker as "Blocked by: #<n>".*"the sync work"/, { unreadableBlockers: ['the sync work'] });
});

test('Blocked by lines name issues, or are unreadable', () => {
  const read = (text) => blockedBy(after(text));
  assert.deepStrictEqual(read('Blocked by: #3').numbers, [3]);
  assert.deepStrictEqual(read('* **Blocked by:** #3, #4 and #5.').numbers, [3, 4, 5]);
  assert.deepStrictEqual(read('`Blocked by`: [#3](https://example.invalid/3)').numbers, [3]);
  // An appended line that lands in an unclosed notes heading still blocks.
  assert.deepStrictEqual(read('## Agent notes\nx\nBlocked by: #3').numbers, [3]);
  assert.deepStrictEqual(read('## Agent notes\nBlocked by: unclear'), { numbers: [], unreadable: [] });
  assert.deepStrictEqual(read('```\nBlocked by: #3\n```'), { numbers: [], unreadable: [] });
  assert.deepStrictEqual(read('It is not blocked by: anything'), { numbers: [], unreadable: [] });
  for (const none of ['Blocked by: none', '**Blocked by:** None.', '- Blocked by: `NONE`']) {
    assert.deepStrictEqual(read(none), { numbers: [], unreadable: [] }, none);
  }
  assert.strictEqual(read('Blocked by: none yet').unreadable.length, 1);
  for (const bad of ['Blocked by: the sync work', 'Blocked by: #3 (the sync work)', 'Blocked by: other/repo#3', 'Blocked by:']) {
    assert.strictEqual(read(bad).unreadable.length, 1, bad);
  }
});
