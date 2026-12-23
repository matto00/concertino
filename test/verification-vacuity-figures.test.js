// CON-219: the figures in the verification-vacuity artifact are derived from its
// classified entries. These tests run the check on the tracked document, then on
// temporary copies carrying one deliberate inconsistency each. The tracked
// document is never written.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'vacuity-figures.cjs');
const DOC = path.join(ROOT, 'docs', 'verification-vacuity-2026-09.md');
const ORIGINAL = fs.readFileSync(DOC, 'utf8');

function run(...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// Runs the script on a temporary copy; `after` sees the copy before removal.
function onCopy(source, flags = [], after = () => {}) {
  const file = path.join(mkTmpDir('vacuity-figures-'), 'doc.md');
  fs.writeFileSync(file, source);
  const result = run(...flags, file);
  after(file);
  return result;
}

// Replaces exactly one occurrence, so a mutation can never silently not apply.
function mutate(source, find, replacement) {
  assert.strictEqual(source.split(find).length, 2, `expected exactly one occurrence of ${JSON.stringify(find)}`);
  return source.replace(find, () => replacement);
}

const lineOf = (source, needle) => source.slice(0, source.indexOf(needle)).split('\n').length;

function assertRed(source, ...diagnostics) {
  const r = onCopy(source);
  assert.strictEqual(r.status, 1, `expected a failing check, got:\n${r.stdout}${r.stderr}`);
  for (const d of diagnostics) assert.ok(r.stderr.includes(d), `missing "${d}" in:\n${r.stderr}`);
  return r.stderr;
}

const NEW_B = [
  '15. **A further instance.** Added by the test.',
  '    - R1+R2: missed — the test says so.',
  '    - R3: caught',
  '    - R4: missed',
  '    - Family: added family',
  '',
].join('\n');
const NEW_E = ['12. A further probe failure.', '    - R3: caught', ''].join('\n');
const addB = (source, entry) => mutate(source, '## C. Testing', `${entry}\n## C. Testing`);
const addE = (source, entry) => mutate(source, 'Item 11 is a case', `${entry}\nItem 11 is a case`);

test('the tracked document matches its entries', () => {
  const r = run();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /ok: 7 generated blocks match/);
});

test('control: an unmutated copy passes through the same invocation', () => {
  const r = onCopy(ORIGINAL);
  assert.strictEqual(r.status, 0, r.stderr);
});

test('a reclassified instance makes the dependent blocks stale', () => {
  const source = mutate(ORIGINAL, '- R1+R2: caught — R1 — nothing reds', '- R1+R2: missed — reclassified.\n    - Family: added family');
  assertRed(source,
    'stale generated block: r1r2-caught',
    'stale generated block: r1r2-missed',
    'stale generated block: r1r2-partition');
});

test('a changed R4 verdict makes the R4 block stale', () => {
  const source = mutate(ORIGINAL, '- R4: caught', '- R4: missed');
  const stderr = assertRed(source, 'stale generated block: r4-coverage');
  assert.strictEqual(stderr.trim(), 'stale generated block: r4-coverage');
});

test('an added instance makes the totals stale', () => {
  assertRed(addB(ORIGINAL, NEW_B), 'stale generated block: instance-total', 'stale generated block: r1r2-partition');
  assertRed(addE(ORIGINAL, NEW_E), 'stale generated block: probe-total', 'stale generated block: r3-coverage');
});

test('an added instance passes after --write, with updated totals', () => {
  let written;
  const r = onCopy(addE(addB(ORIGINAL, NEW_B), NEW_E), ['--write'], (file) => {
    written = fs.readFileSync(file, 'utf8');
    assert.strictEqual(run(file).status, 0, run(file).stderr);
  });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(written.includes('Instances enumerated in this section: **15**.'));
  assert.ok(written.includes('Probe failures recorded in this section: **12**.'));
  assert.ok(written.includes('6 caught / 9 missed'));
  assert.ok(written.includes('- added family: #15'));
  assert.ok(written.includes('#1, #5, #9 and #15'));
});

test('an unclassified instance is an error naming the entry', () => {
  assertRed(addB(ORIGINAL, '15. **Unclassified.** No lines.\n'),
    '§B entry #15: missing R1+R2 line',
    '§B entry #15: missing R3 line',
    '§B entry #15: missing R4 line');
  assertRed(addE(ORIGINAL, '12. Unclassified.\n'), '§E entry #12: missing R3 line');
});

const CLASSIFIED = NEW_B.slice(NEW_B.indexOf('\n') + 1);
const rejected = (source, section, line) =>
  `§${section} line ${lineOf(source, line)}: looks like an entry but is not the "N. " form: "${line.trim()}"`;
const orphan = (source, after) =>
  `line ${lineOf(source, after) + 1}: classification bullet belongs to no entry: "- R1+R2: missed`;

for (const [name, head] of [
  ['with a ")" delimiter', '15) **Skipped.** y'],
  ['with a leading space', ' 15. **Skipped.** unclassified'],
  ['as a numbered heading', '### 15. Skipped'],
  ['as a second-level heading', '## 15. Skipped'],
  ['as a bullet', '- **#15** Skipped.'],
  ['in bold', '**15.** Skipped.'],
]) {
  test(`a §B entry written ${name} is an error, not a silent skip`, () => {
    const bare = addB(ORIGINAL, `${head}\n`);
    assertRed(bare, rejected(bare, 'B', head));
    const full = addB(ORIGINAL, `${head}\n${CLASSIFIED}`);
    assertRed(full, rejected(full, 'B', head), orphan(full, head));
  });
}

test('a §E entry in a rejected form is an error', () => {
  const source = addE(ORIGINAL, '12) A skipped probe failure.\n');
  assertRed(source, rejected(source, 'E', '12) A skipped probe failure.'));
});

test('a classification bullet that belongs to no entry is an error', () => {
  for (const head of ['**A further instance.** No number.', 'Fifteenth: no number.']) {
    const source = addB(ORIGINAL, `${head}\n${CLASSIFIED}`);
    assertRed(source, orphan(source, head));
  }
});

test('missing reasons, families and unknown values are errors', () => {
  assertRed(mutate(ORIGINAL, '    - Family: consumer-contract gap\n', ''), '§B entry #13: missing Family line');
  assertRed(mutate(ORIGINAL, '- R4: caught', '- R4: maybe'), '§B entry #13: unknown R4 value "maybe"');
  assertRed(mutate(ORIGINAL, '- R3: missed — resolved by reading the code rather than by any control.', '- R3: missed'),
    '§E entry #4: R3 missed needs a reason');
  assertRed(addB(ORIGINAL, NEW_B.replace('15.', '16.')), '§B entry #16: numbering is not contiguous');
});

for (const [name, typed] of [
  ['on one line', 'There are 14 verified instances here.'],
  ['wrapped across lines', 'There are 14\nverified instances here.'],
  ['as number words', 'It caught eight of the\neleven here.'],
  ['as an ordinal', 'This is the eleventh\nconsecutive case.'],
  ['in a heading', '### Probe failures (11)'],
]) {
  test(`a hand-typed count ${name} is reported with its line`, () => {
    const source = mutate(ORIGINAL, '## C. Testing', `${typed}\n\n## C. Testing`);
    assertRed(source, `hand-typed count at line ${lineOf(source, typed)}:`);
  });
}

test('removing an exemption comment exposes the count it covered', () => {
  const source = mutate(ORIGINAL, '24 of the 25 <!-- not-an-instance-count -->', '24 of the 25');
  assertRed(source, `hand-typed count at line ${lineOf(source, '24 of the 25')}: "24 of the 25"`);
});

test('an edited generated block is stale', () => {
  const source = mutate(ORIGINAL, 'Instances enumerated in this section: **14**.', 'Instances enumerated in this section: **13**.');
  assertRed(source, 'stale generated block: instance-total');
});

test('a removed block is reported as missing', () => {
  const block = /<!-- generated:r4-coverage -->[\s\S]*?<!-- \/generated:r4-coverage -->\n/;
  assert.match(ORIGINAL, block);
  assertRed(ORIGINAL.replace(block, ''), 'missing generated block: r4-coverage');
});

test('a duplicated block is reported', () => {
  const block = /<!-- generated:r4-coverage -->[\s\S]*?<!-- \/generated:r4-coverage -->\n/.exec(ORIGINAL)[0];
  assertRed(mutate(ORIGINAL, block, `${block}\n${block}`), 'duplicate generated block: r4-coverage');
});

test('the tracked document was not modified by these tests', () => {
  assert.strictEqual(fs.readFileSync(DOC, 'utf8'), ORIGINAL);
});
