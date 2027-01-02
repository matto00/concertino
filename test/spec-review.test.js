'use strict';

// CON-329: spec material under the planning root is reviewed source.
// The first half tests core/scripts/lib/spec-review.cjs on text; the second
// drives check-gate-verdicts.sh over scratch repositories in the order a run
// really goes: final review, squash, archive, Purpose fill, base merges.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');

// CONCERTINO_TEST_SCRIPTS_DIR points at another copy of core/scripts (mutation runs).
const SCRIPTS = process.env.CONCERTINO_TEST_SCRIPTS_DIR || path.join(__dirname, '..', 'core', 'scripts');
const review = require(path.join(SCRIPTS, 'lib', 'spec-review.cjs'));

const req = (name, text) => `### Requirement: ${name}\n${text || `The tool SHALL ${name.toLowerCase()}.`}\n\n`
  + '#### Scenario: s\n- **WHEN** x\n- **THEN** y\n';
const spec = (capability, reqs, purpose = 'What it is for.') =>
  `# ${capability} Specification\n\n## Purpose\n${purpose}\n\n## Requirements\n\n${reqs.join('\n')}`;
const section = (title, body) => `## ${title} Requirements\n\n${body}\n`;
const renamed = (from, to) => section('RENAMED', `- FROM: \`### Requirement: ${from}\`\n- TO: \`### Requirement: ${to}\``);
const placeholder = (change) => `TBD - created by archiving change ${change}. Update Purpose after archive.`;

// --- unit ------------------------------------------------------------------

const ONE = req('One');
const TWO = req('Two');
const ONE_NEW = req('One', 'The tool SHALL one, better.');
const THREE = req('Three');

function judge(over) {
  const base = spec('cap', [ONE, TWO]);
  return review.judgeSpec(Object.assign({
    b0Text: base, rText: base, b1Text: base, headText: base,
    deltas: [], capability: 'cap', requireApplied: true,
  }, over));
}
const delta = (text, change = 'x') => Object.assign({ change }, review.parseDelta(text));
const MOD = delta(section('MODIFIED', ONE_NEW) + section('ADDED', THREE));
const APPLIED = spec('cap', [ONE_NEW, TWO, THREE]);

test('unit: the applied delta is accepted, the unapplied spec is not', () => {
  assert.strictEqual(judge({ deltas: [MOD], headText: APPLIED }), true);
  assert.strictEqual(judge({ deltas: [MOD] }), false);
  assert.strictEqual(judge({ deltas: [MOD], headText: APPLIED.replace('better', 'worse') }), false);
});

test('unit: order, line endings, trailing space and blank runs carry no meaning', () => {
  const shuffled = spec('cap', [THREE, TWO, ONE_NEW]).replace(/\n\n/g, '\n\n\n').replace(/y\n/g, 'y  \r\n');
  assert.strictEqual(judge({ deltas: [MOD], headText: shuffled }), true);
});

test('unit: a requirement named twice is stale', () => {
  assert.strictEqual(judge({ deltas: [MOD], headText: spec('cap', [ONE_NEW, TWO, THREE, THREE]) }), false);
});

test('unit: headers inside a code fence are not headers', () => {
  const fenced = req('One', 'The tool SHALL show:\n\n```\n## Purpose\n### Requirement: Two\n```');
  const parsed = review.parseSpec(spec('cap', [fenced, TWO]));
  assert.deepStrictEqual([...parsed.parts.keys()].filter((k) => k.startsWith('req:')), ['req:One', 'req:Two']);
  const d = review.parseDelta(section('MODIFIED', fenced));
  assert.strictEqual(d.modified.length, 1);
  assert.match(d.modified[0].raw, /### Requirement: Two\n```/);
});

test('unit: applying is idempotent, and a missing or colliding target is not', () => {
  const parts = review.parseSpec(APPLIED).parts;
  assert.strictEqual(review.applyDelta(parts, MOD).error, undefined);
  assert.strictEqual(review.applyDelta(parts, delta(section('REMOVED', '### Requirement: Gone'))).error, undefined);
  assert.strictEqual(review.applyDelta(parts, delta(renamed('Old', 'Two'))).error, undefined);
  assert.match(review.applyDelta(parts, delta(renamed('Old', 'Newer'))).error, /RENAMED/);
  assert.match(review.applyDelta(parts, delta(section('MODIFIED', req('Nope')))).error, /MODIFIED/);
  assert.match(review.applyDelta(parts, delta(section('ADDED', req('Two', 'Other.')))).error, /ADDED/);
});

test('unit: REMOVED as a bullet list, and RENAMED then MODIFIED', () => {
  const d = delta(section('REMOVED', '- `### Requirement: Two`') + renamed('One', 'Uno')
    + section('MODIFIED', req('Uno', 'Changed.')));
  assert.strictEqual(judge({ deltas: [d], headText: spec('cap', [req('Uno', 'Changed.')]) }), true);
});

test('unit: a capability with no requirement left may be absent', () => {
  const d = delta(section('REMOVED', '### Requirement: One\n### Requirement: Two'));
  assert.strictEqual(judge({ deltas: [d], headText: null }), true);
  assert.strictEqual(judge({ headText: null }), false, 'control: a deleted spec with no delta is stale');
});

test('unit: a base change on the FROM side of RENAMED is stale', () => {
  const d = delta(renamed('One', 'Uno'));
  const b1 = spec('cap', [req('One', 'The base changed this.'), TWO]);
  const head = spec('cap', [req('Uno', 'The base changed this.'), TWO]);
  assert.strictEqual(judge({ deltas: [d], b1Text: b1, headText: head }), false);
  assert.strictEqual(judge({ deltas: [d], headText: spec('cap', [req('Uno', 'The tool SHALL one.'), TWO]) }), true,
    'control: the same rename over an unchanged base');
});

test('unit: a base change under a delta is stale even when a non-openspec head has no delta applied', () => {
  const b1 = spec('cap', [req('One', 'The base changed this.'), TWO]);
  const over = { b1Text: b1, headText: b1, requireApplied: false };
  assert.strictEqual(judge(Object.assign({ deltas: [MOD] }, over)), false);
  assert.strictEqual(judge(Object.assign({ deltas: [delta(section('ADDED', THREE))] }, over)), true,
    'control: a delta that replaces nothing');
});

test('unit: the Purpose allowance', () => {
  const d = delta(section('ADDED', THREE), 'x');
  const create = (purpose, deltas = [d]) => judge({
    b0Text: null, rText: null, b1Text: null, deltas, capability: 'new',
    headText: spec('new', [THREE], purpose),
  });
  assert.strictEqual(create(placeholder('x')), true);
  assert.strictEqual(create('One paragraph\nover two lines.'), true);
  assert.strictEqual(create(''), false);
  assert.strictEqual(create('One.\n\nTwo.'), false);
  assert.strictEqual(create('Text.\n\n### Sneaky'), false);
  assert.strictEqual(create('Text.\n```\ncode\n```'), false);
  assert.strictEqual(create('Text. <!-- hidden'), false);
  assert.strictEqual(create('Text\n---'), false);
  const own = delta('## Purpose\nThe authored one.\n\n' + section('ADDED', THREE));
  assert.strictEqual(create('The authored one.', [own]), true);
  assert.strictEqual(create(placeholder('x'), [own]), true);
  assert.strictEqual(create('Something else.', [own]), false);
});

// --- integration -----------------------------------------------------------

const sh = (cwd, args) => execFileSync('git', ['-C', cwd, '-c', 'user.email=t@t.test', '-c', 'user.name=t'].concat(args),
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: cleanEnv() });
function cleanEnv() {
  const env = {};
  Object.keys(process.env).forEach((k) => { if (!k.startsWith('GIT_')) env[k] = process.env[k]; });
  return env;
}

// A repository with `main` and a branch `work` holding the reviewed commit of a
// change `x`: code, planning files and one delta per entry of `deltas`.
function project(opts = {}) {
  const dir = mkTmpDir('con329-');
  const root = opts.root || 'openspec';
  const kind = opts.kind || 'openspec';
  const p = {
    dir,
    root,
    change: `${root}/changes/x`,
    cap: `${root}/specs/cap/spec.md`,
    fresh: `${root}/specs/new/spec.md`,
    git: (...args) => sh(dir, args),
    write(files) {
      for (const [file, text] of Object.entries(files)) {
        const full = path.join(dir, file);
        if (text === null) { fs.rmSync(full); continue; }
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, text);
      }
    },
    commit(files, message = 'c') {
      p.write(files);
      p.git('add', '-A', '--', '.', ':(exclude).concertino', ':(exclude)concertino.config.json');
      p.git('commit', '-q', '--allow-empty', '-m', message);
    },
    head: () => p.git('rev-parse', 'HEAD').trim(),
    log(ticket, events) {
      const run = path.join(dir, '.concertino', 'runs', ticket);
      fs.mkdirSync(run, { recursive: true });
      const lines = events.map((e, i) => {
        const out = Object.assign({ t: 10 + i, ticket }, e);
        if (e.kind === 'verdict') {
          out.ref = path.join(run, `report-${i}.md`);
          fs.writeFileSync(out.ref, '### Ticket M-1\nreport\n');
          out.clean = true; // what emit-event.sh records for a clean worktree
        }
        return JSON.stringify(out);
      });
      fs.writeFileSync(path.join(run, 'events.jsonl'), lines.join('\n') + '\n');
    },
    review(sha = p.head()) {
      p.log('SR-1', [{ kind: 'run.start' },
        { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', head_sha: sha },
        { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: sha },
        { kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', head_sha: sha }]);
    },
    squash() {
      p.git('reset', '-q', '--soft', p.git('merge-base', 'main', 'HEAD').trim());
      p.git('commit', '-q', '-m', 'squashed');
    },
    archive(specs = {}, to = `${root}/changes/archive/2031-01-02-x`) {
      fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
      p.git('mv', p.change, to);
      p.commit(specs, 'archive');
    },
    onBase(files) {
      p.git('checkout', '-q', 'main');
      p.commit(files, 'base moves');
      p.git('checkout', '-q', 'work');
    },
    // Merge main; `files` is the resolution, committed with the merge.
    mergeBase(files = {}) {
      spawnSync('git', ['-C', dir, '-c', 'user.email=t@t.test', '-c', 'user.name=t', 'merge', '-q', '--no-commit', '--no-ff', 'main'], { env: cleanEnv() });
      p.commit(files, 'merge main');
    },
    check(ticket = 'SR-1', scripts = SCRIPTS) {
      const r = spawnSync(path.join(scripts, 'check-gate-verdicts.sh'), [dir, ticket, root, p.head(), 'main'],
        { encoding: 'utf8', env: cleanEnv() });
      return { rc: r.status, err: r.stderr, out: r.stdout };
    },
  };
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { env: cleanEnv() });
  p.write({ 'concertino.config.json': JSON.stringify({ specProvider: { kind } }) });
  p.commit({ [p.cap]: spec('cap', [ONE, TWO]), [`${root}/specs/other/spec.md`]: spec('other', [ONE]) }, 'init');
  p.git('checkout', '-q', '-b', 'work');
  const files = {
    'src/a.txt': 'code\n',
    [`${p.change}/proposal.md`]: 'why\n',
    [`${p.change}/design.md`]: 'how\n',
    [`${p.change}/tasks.md`]: '- [ ] 1\n',
  };
  const deltas = opts.deltas || {
    'cap/spec.md': section('MODIFIED', ONE_NEW) + section('ADDED', THREE),
    'new/spec.md': section('ADDED', THREE),
  };
  for (const [rel, text] of Object.entries(deltas)) files[`${p.change}/specs/${rel}`] = text;
  p.commit(files, 'the change');
  if (opts.review !== false) p.review();
  return p;
}

// What `openspec archive` writes for the default deltas.
const archived = (p, over = {}) => Object.assign({
  [p.cap]: spec('cap', [ONE_NEW, TWO, THREE]),
  [p.fresh]: spec('new', [THREE], placeholder('x')),
}, over);

function passes(p, ticket) {
  const r = p.check(ticket);
  assert.strictEqual(r.rc, 0, r.err);
}
function stale(p, ...files) {
  const r = p.check();
  assert.strictEqual(r.rc, 4, `expected STALE, got ${r.rc}: ${r.out}${r.err}`);
  const line = /changed=(.*)$/m.exec(r.err);
  assert.ok(line, r.err);
  assert.deepStrictEqual(line[1].split(',').sort(), files.sort(), r.err);
}

test('order of events: review, squash, archive on another day, Purpose fill all pass', () => {
  const p = project();
  passes(p);
  p.squash();
  passes(p);
  p.archive(archived(p));
  passes(p);
  p.commit({ [p.fresh]: spec('new', [THREE], 'Filled in from the proposal.') }, 'purpose');
  passes(p);
});

test('planning artifacts edited after the review are ignored, before and after the archive', () => {
  const p = project();
  p.commit({ [`${p.change}/proposal.md`]: 'why, again\n', [`${p.change}/design.md`]: 'how, again\n',
    [`${p.change}/tasks.md`]: '- [x] 1\n', [`${p.change}/skeptic-final-1.md`]: 'report\n',
    [`${p.change}/evidence/log.txt`]: 'evidence\n' });
  passes(p);
  p.archive(archived(p));
  p.commit({ [`${p.root}/changes/archive/2031-01-02-x/evaluation-2.md`]: 'report\n',
    [`${p.root}/changes/archive/2031-01-02-x/design.md`]: 'how, once more\n' });
  passes(p);
});

test('a binding spec edited after the archive is stale', () => {
  const p = project();
  p.archive(archived(p, { [p.cap]: spec('cap', [ONE_NEW, TWO, req('Three', 'The tool SHALL do anything.')]) }));
  stale(p, p.cap);
});

test('the Purpose of an existing spec, and a long one on a new spec, are stale', () => {
  const p = project();
  p.archive(archived(p, {
    [p.cap]: spec('cap', [ONE_NEW, TWO, THREE], 'Now for something else.'),
    [p.fresh]: spec('new', [THREE], 'One.\n\nTwo.'),
  }));
  stale(p, p.cap, p.fresh);
});

test('a binding spec edited after the review with no delta for it is stale', () => {
  const p = project();
  const other = `${p.root}/specs/other/spec.md`;
  p.commit({ [other]: spec('other', [ONE, TWO]) });
  stale(p, other);
});

test('a delta edited, added or deleted after the review is stale', () => {
  const edited = project();
  edited.archive(archived(edited));
  const at = `${edited.root}/changes/archive/2031-01-02-x/specs/new/spec.md`;
  edited.commit({ [at]: section('ADDED', THREE) + 'More.\n' });
  // The edited file no longer counts as the archived delta, so the spec it
  // produced is unexplained too.
  stale(edited, at, `${edited.change}/specs/new/spec.md`, edited.fresh);

  const added = project();
  added.commit({ [`${added.change}/specs/late/spec.md`]: section('ADDED', TWO) });
  stale(added, `${added.change}/specs/late/spec.md`);

  const extra = project();
  extra.archive(archived(extra));
  const late = `${extra.root}/changes/archive/2031-01-02-x/specs/late/spec.md`;
  extra.commit({ [late]: section('ADDED', TWO) });
  stale(extra, late);

  const deleted = project();
  deleted.commit({ [`${deleted.change}/specs/new/spec.md`]: null });
  stale(deleted, `${deleted.change}/specs/new/spec.md`);
});

test('an archive that did not update the specs (--skip-specs) is stale', () => {
  const p = project();
  p.archive();
  stale(p, p.cap, p.fresh);
});

test('a base change to another spec is not this run\'s edit', () => {
  const p = project();
  p.onBase({ [`${p.root}/specs/other/spec.md`]: spec('other', [ONE, TWO]) });
  p.mergeBase();
  passes(p);
  p.archive(archived(p));
  passes(p);
});

test('a base that added another requirement to the same spec, merged before the archive', () => {
  const p = project();
  p.onBase({ [p.cap]: spec('cap', [ONE, TWO, req('Four')]) });
  p.mergeBase();
  passes(p);
  p.archive(archived(p, { [p.cap]: spec('cap', [ONE_NEW, TWO, req('Four'), THREE]) }));
  passes(p);
});

test('a base that added another requirement to the same spec, merged after the archive', () => {
  const p = project();
  p.archive(archived(p));
  p.onBase({ [p.cap]: spec('cap', [ONE, TWO, req('Four')]) });
  p.mergeBase({ [p.cap]: spec('cap', [ONE_NEW, TWO, THREE, req('Four')]) });
  passes(p);
});

test('a re-review after an archive (reviewed spec differs from its base), then a base merge', () => {
  const p = project();
  p.archive(archived(p));
  p.review();
  p.onBase({ [p.cap]: spec('cap', [ONE, TWO, req('Four')]) });
  p.mergeBase({ [p.cap]: spec('cap', [ONE_NEW, TWO, THREE, req('Four')]) });
  passes(p);
  p.commit({ [p.cap]: spec('cap', [ONE_NEW, TWO, THREE]) }, 'drops what the base added');
  stale(p, p.cap);
});

test('a re-review after an archive, then the base changes the same requirement', () => {
  const p = project();
  p.archive(archived(p));
  p.review();
  p.onBase({ [p.cap]: spec('cap', [req('One', 'The base changed this.'), TWO]) });
  p.mergeBase({ [p.cap]: spec('cap', [ONE_NEW, TWO, THREE]) });
  stale(p, p.cap);
});

for (const [op, text, result] of [
  ['MODIFIES', section('MODIFIED', ONE_NEW), [ONE_NEW, TWO]],
  ['REMOVES', section('REMOVED', '### Requirement: One'), [TWO]],
]) {
  const changed = req('One', 'The base changed this.');
  test(`the base changed a requirement the delta ${op}, merged before the archive`, () => {
    const p = project({ deltas: { 'cap/spec.md': text } });
    p.onBase({ [p.cap]: spec('cap', [changed, TWO]) });
    p.mergeBase();
    p.archive({ [p.cap]: spec('cap', result) });
    stale(p, p.cap);
  });
  test(`the base changed a requirement the delta ${op}, merged after the archive`, () => {
    const p = project({ deltas: { 'cap/spec.md': text } });
    p.archive({ [p.cap]: spec('cap', result) });
    p.onBase({ [p.cap]: spec('cap', [changed, TWO]) });
    p.mergeBase({ [p.cap]: spec('cap', result) });
    stale(p, p.cap);
  });
  test(`the base already holds what the delta that ${op} gives`, () => {
    const p = project({ deltas: { 'cap/spec.md': text } });
    p.archive({ [p.cap]: spec('cap', result) });
    p.onBase({ [p.cap]: spec('cap', result) });
    p.mergeBase();
    passes(p);
  });
}

test('a planning root other than openspec', () => {
  const p = project({ root: 'docs/planning' });
  p.archive(archived(p));
  passes(p);
  p.commit({ [p.cap]: spec('cap', [ONE_NEW, TWO]) });
  stale(p, p.cap);
});

test('a none provider: an undated archive move, delta notes with no operations', () => {
  const p = project({ kind: 'none', root: 'spec', deltas: { 'cap/spec.md': 'Notes on the change.\n' } });
  p.archive({}, 'spec/archive/x');
  passes(p);
  p.commit({ 'spec/archive/x/specs/cap/spec.md': 'Other notes.\n' });
  stale(p, 'spec/archive/x/specs/cap/spec.md', 'spec/changes/x/specs/cap/spec.md');
});

test('a none provider: a delta with operations may be left unapplied or applied, nothing else', () => {
  const p = project({ kind: 'none', root: 'spec', deltas: { 'cap/spec.md': section('ADDED', THREE) } });
  p.archive({}, 'spec/archive/x');
  passes(p);
  p.commit({ [p.cap]: spec('cap', [ONE, TWO, THREE]) });
  passes(p);
  p.commit({ [p.cap]: spec('cap', [ONE, THREE]) });
  stale(p, p.cap);
});

test('a stack run: deltas archived before the review pass, a later spec edit does not', () => {
  const p = project({ review: false });
  p.archive(archived(p));
  p.squash();
  const sha = p.head();
  p.log('M-1', [{ kind: 'run.start' },
    { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', head_sha: sha },
    { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: sha }]);
  p.log('STACK-1', [{ kind: 'run.start', stack: 'M-1' },
    { kind: 'verdict', role: 'evaluator', verdict: 'PASS', head_sha: sha },
    { kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', head_sha: sha }]);
  passes(p, 'STACK-1');
  p.commit({ [p.cap]: spec('cap', [ONE_NEW, TWO]) }, 'edit after the stack review');
  const r = p.check('STACK-1');
  assert.strictEqual(r.rc, 4, r.err);
  assert.match(r.err, new RegExp('changed=' + p.cap));
});

test('a helper that cannot compare is stale, never a pass', () => {
  const p = project();
  const copy = mkTmpDir('con329-scripts-');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'lib', 'spec-review.cjs'), 'process.stdout.write("boom\\n"); process.exit(1);\n');
  const r = p.check('SR-1', copy);
  assert.strictEqual(r.rc, 4, r.err);
  assert.match(r.err, /STALE skeptic could not compare the spec material: boom/);
});
