'use strict';
// CON-370: small named plan fixes that go on to building without another plan
// review. Every emit goes through the real emit-event.sh in a linked worktree,
// and the gate answers come from the real gate scripts and `next`.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');
const { answerForm } = require('./support/verified-answer');
const { gather } = require('../lib/next/facts');
const { decide } = require('../lib/next/decide');

const SCRIPTS = path.join(__dirname, '..', 'core', 'scripts');
const T = 'CON-7';
const CHANGE = 'openspec/changes/x';

process.env.CLAUDE_CONFIG_DIR = mkTmpDir('con370-config-');

const env = () => {
  const e = { ...process.env, CONCERTINO_NO_PROJECT_ENV: '1' };
  for (const name of ['CONCERTINO_ROLE', 'CONCERTINO_PROJECT', 'CLAUDE_CODE_SESSION_ID', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) {
    delete e[name];
  }
  return e;
};

function write(root, file, text = 'x\n') {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
}

const git = (cwd, ...args) => execFileSync('git',
  ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: env() }).trim();

// A main checkout with one linked worktree that has code and a test committed.
function world(ticket = T) {
  const main = fs.realpathSync(mkTmpDir('con370-'));
  git(main, 'init', '-q', '-b', 'main');
  write(main, '.gitignore', '.concertino/\n');
  write(main, 'src/a.js');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const wt = path.join(main, '.concertino', 'worktrees', 'x');
  git(main, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  write(wt, `${CHANGE}/ticket.md`, `# ${ticket}: a change\n`);
  write(wt, 'test/a.test.js');
  write(wt, 'openspec/t.test.js');
  fs.symlinkSync('a.test.js', path.join(wt, 'test', 'link.test.js'));
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', 'work');
  const w = { main, wt, ticket, run: path.join(main, '.concertino', 'runs', ticket), n: 0 };
  fs.mkdirSync(path.join(w.run, 'evidence'), { recursive: true });
  // The budgets `next` resolves.
  const speed = { budgets: { executionCycles: 1, skepticFinalRounds: 2, debugAttempts: 2 }, models: {} };
  fs.mkdirSync(path.join(main, 'scripts', 'concertino'), { recursive: true });
  fs.writeFileSync(path.join(main, 'scripts', 'concertino', 'resolve-speed.sh'),
    '#!/bin/sh\necho \'' + JSON.stringify(speed) + '\'\n', { mode: 0o755 });
  ok(emit(w, ['run.start', `ticket=${ticket}`, `worktree=${wt}`, 'branch=feature/x', 'speed=default']));
  return w;
}

function emit(w, args) {
  return spawnSync('bash', [path.join(SCRIPTS, 'emit-event.sh'), ...args], { cwd: w.wt, env: env(), encoding: 'utf8' });
}

const ok = (r) => { assert.strictEqual(r.status, 0, r.stderr); return r; };
const log = (w) => fs.readFileSync(path.join(w.run, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const head = (w) => git(w.wt, 'rev-parse', 'HEAD');
const newReport = (w, text) => write(w.run, `evidence/r${(w.n += 1)}.md`, text);

// A design report as the skeptic role writes it. `over` replaces whole sections.
function reportText(n, over = {}) {
  const requests = over.requests === undefined
    ? Array.from({ length: n }, (_, i) => `${i + 1}. [behaviour] small thing ${i + 1}\n   and how`).join('\n')
    : over.requests;
  const prior = over.prior === undefined ? '- skeptic-design-1.md #1: RESOLVED — "x" (done)' : over.prior;
  return ['## Skeptic Report', '', '### Prior change requests', prior, '', '### Criterion drift', 'unchanged', '',
    '### Verdict: REFUTE', '', '### Change Requests', '', requests, '', '### Non-blocking notes', '- a note', ''].join('\n');
}

const design = (w, verdict, extra, text) => emit(w, ['verdict', `ticket=${w.ticket}`, 'role=skeptic', 'gate=design',
  `verdict=${verdict}`, `ref=${newReport(w, text === undefined ? reportText(1) + w.n : text)}`, ...extra]);
const evaluator = (w, verdict, extra = []) => emit(w, ['verdict', `ticket=${w.ticket}`, 'role=evaluator',
  `verdict=${verdict}`, `ref=${newReport(w, 'evaluation ' + w.n)}`, `head_sha=${head(w)}`, ...extra]);
const lastVerdict = (w) => log(w).filter((e) => e.kind === 'verdict').pop();

const SMALL = ['finding=behaviour:src/a.js', 'fix=return early on an empty list'];
const OTHER = ['finding=contract:src/a.js', 'fix=name the field `n`'];

// A first refusal, then a second one with `extra` and report `text`.
function secondRefusal(w, extra = SMALL, text = reportText(1)) {
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'first'));
  ok(design(w, 'REFUTE', extra, text));
  return lastVerdict(w);
}

const tool = (w, ...args) => spawnSync(process.execPath, [path.join(SCRIPTS, 'lib', 'plan-fixes.cjs'), ...args],
  { cwd: w.wt, env: env(), encoding: 'utf8' });
const gates = (w) => spawnSync('bash', [path.join(SCRIPTS, 'check-gate-verdicts.sh'), w.wt, w.ticket, 'openspec', head(w), 'main'],
  { cwd: w.wt, env: env(), encoding: 'utf8' });
const next = (w) => decide(gather(w.main, w.ticket));
const finalConfirm = (w) => ok(emit(w, ['verdict', `ticket=${w.ticket}`, 'role=skeptic', 'gate=final', 'verdict=CONFIRM',
  `ref=${newReport(w, 'final ' + w.n)}`, `head_sha=${head(w)}`]));
const CHECK = 'fixcheck=F1:yes:test/a.test.js';
// `next`'s answer to "did the owner clear the latest evaluator verdict".
function cleared(w) {
  const state = gather(w.main, w.ticket);
  const at = state.events.map((e) => e.kind === 'verdict' && e.role === 'evaluator').lastIndexOf(true);
  return state.ownerCleared(state.events, at, 'evaluator');
}

// ---------- carrying ---------------------------------------------------------

test('a second refusal of small fixes is carried, passes the gate and starts the executor', () => {
  const w = world();
  // Before building there is no code over the base.
  git(w.main, 'update-ref', 'refs/remotes/origin/main', head(w));
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'first'));
  assert.strictEqual(lastVerdict(w).carried, false, 'the first refusal is never carried');
  assert.notStrictEqual(tool(w, 'carried', T).status, 0);
  assert.strictEqual(next(w).part, 'planning');
  ok(design(w, 'REFUTE', SMALL, reportText(1)));
  const e = lastVerdict(w);
  assert.strictEqual(e.carried, true);
  assert.deepStrictEqual(e.findings, [{ class: 'behaviour', files: ['src/a.js'], fix: 'return early on an empty list' }]);
  assert.deepStrictEqual([e.fix, e.fixcheck], [undefined, undefined]);
  const said = ok(tool(w, 'carried', T));
  assert.strictEqual(said.stdout, 'F1 behaviour src/a.js: return early on an empty list\n');
  assert.strictEqual(ok(tool(w, 'list', T)).stdout, said.stdout);
  // The carried fixes are written into the tasks before the first executor.
  const write = next(w);
  assert.deepStrictEqual([write.action, write.role], ['write', 'fix-tasks'], write.why);
  fs.mkdirSync(path.join(w.wt, 'openspec', 'changes', 'x'), { recursive: true });
  fs.writeFileSync(path.join(w.wt, 'openspec', 'changes', 'x', 'tasks.md'), '- [ ] F1\n');
  ok(emit(w, ['evidence', `ticket=${T}`, 'role=orchestrator', 'ref=tasks.md', 'label=step-fix-tasks']));
  const action = next(w);
  assert.deepStrictEqual([action.action, action.role], ['spawn', 'executor'], action.why);
});

test('a finding without a fix, and a second refusal with the same report, are not carried', () => {
  let w = world();
  assert.strictEqual(secondRefusal(w, ['finding=behaviour:src/a.js']).carried, false);
  w = world();
  assert.strictEqual(secondRefusal(w, SMALL.concat('finding=proof'), reportText(2)).carried, false);
  w = world();
  assert.strictEqual(secondRefusal(w, SMALL, reportText(2)).carried, false, 'a request with no finding');
  w = world();
  assert.strictEqual(secondRefusal(w, SMALL.concat(OTHER), reportText(2)).carried, true, 'control: both named');
  w = world();
  ok(design(w, 'REFUTE', SMALL, reportText(1)));
  ok(design(w, 'REFUTE', SMALL.concat('note=again'), reportText(1)));
  assert.strictEqual(lastVerdict(w).carried, false, 'a copy of the first report');
});

test('a fix is refused on a security or record finding, off a design REFUTE, or out of place', () => {
  const w = world();
  const refused = (verdict, extra, why) => {
    const before = log(w).length;
    const r = design(w, verdict, extra);
    assert.notStrictEqual(r.status, 0, extra.join(' '));
    assert.match(r.stderr, why);
    assert.strictEqual(log(w).length, before);
  };
  refused('REFUTE', ['finding=security:src/a.js', 'fix=escape it'], /security finding takes no fix/);
  refused('REFUTE', ['finding=behaviour', `finding=record:${CHANGE}/ticket.md`, 'fix=x'], /record finding takes no fix/);
  refused('CONFIRM', ['fix=x'], /only a design-gate REFUTE/);
  refused('ESCALATION', SMALL, /only a design-gate REFUTE/);
  refused('REFUTE', ['fix=x', 'finding=behaviour'], /directly follow/);
  refused('REFUTE', ['finding=behaviour', 'note=1', 'fix=x'], /directly follow/);
  refused('REFUTE', SMALL.concat('fix=another'), /directly follow/);
  refused('REFUTE', ['finding=behaviour', 'fix= '], /empty/);
  refused('REFUTE', ['finding=behaviour', 'fix=a\nb'], /more than one line/);
  refused('REFUTE', ['finding=behaviour', 'fix=' + 'x'.repeat(501)], /over 500/);
});

test('fix= on a final-gate or evaluator refusal is ignored and the verdict is recorded', () => {
  const w = world();
  for (const who of [['role=skeptic', 'gate=final', 'verdict=REFUTE'], ['role=evaluator', 'verdict=FAIL']]) {
    ok(emit(w, ['verdict', `ticket=${T}`, ...who, `ref=${newReport(w, 'r')}`, 'finding=security', 'fix=x']));
    assert.deepStrictEqual(lastVerdict(w).findings, [{ class: 'security' }]);
    assert.strictEqual(lastVerdict(w).carried, undefined);
  }
});

test('caller-set carried and checked are dropped, and a retried emit stays one verdict', () => {
  const w = world();
  ok(design(w, 'REFUTE', ['finding=behaviour', 'carried=true'], reportText(1) + 'first'));
  assert.strictEqual(lastVerdict(w).carried, false);
  const args = ['verdict', `ticket=${T}`, 'role=skeptic', 'gate=design', 'verdict=REFUTE',
    `ref=${newReport(w, reportText(1))}`, ...SMALL];
  ok(emit(w, args));
  ok(emit(w, ['agent.spawn', `ticket=${T}`, 'agent=executor']));
  ok(emit(w, args));
  assert.strictEqual(lastVerdict(w).carried, false, 'the retry is computed afresh');
  ok(tool(w, 'carried', T));
  ok(evaluator(w, 'FAIL', ['finding=behaviour', 'checked=[{"id":"F1"}]']));
  assert.deepStrictEqual(lastVerdict(w).checked, []);
});

test('each unreadable report shape is not carried', () => {
  const two = SMALL.concat(OTHER);
  const requests = (second) => `1. [behaviour] one\n${second}`;
  const shapes = {
    'a second heading': { requests: requests('### Also\n2. two') },
    'a fence': { requests: requests('```\n2. two\n```') },
    'a dash item': { requests: requests('- two') },
    'a paren item': { requests: requests('2) two') },
    'a bold item': { requests: requests('**2.** two') },
    'a plain line': { requests: requests('and another thing') },
    'a skipped number': { requests: requests('3. two') },
    'a bare carriage return': { requests: requests('   more\r2. two') },
  };
  for (const [name, over] of Object.entries(shapes)) {
    const w = world();
    assert.strictEqual(secondRefusal(w, two, reportText(2, over)).carried, false, name);
  }
  for (const [name, text] of Object.entries({
    'two change request sections': reportText(1) + '### Change Requests\n1. more\n',
    'no change request section': reportText(1).replace('### Change Requests', '### Changes'),
    'two criterion drift lines': reportText(1) + '### Criterion drift\n',
    'no prior section': reportText(1).replace('### Prior change requests', '### Prior'),
    'the template heading, not exact': reportText(1).replace('### Prior change requests', '### Prior change requests  (x)'),
  })) {
    const w = world();
    assert.strictEqual(secondRefusal(w, SMALL, text).carried, false, name);
  }
});

test('an open earlier request that is left out, or a list that cannot be read, is not carried', () => {
  const restated = (prior, request) => reportText(1, { prior, requests: `1. [behaviour] ${request}` });
  const open = '- skeptic-design-1.md #1: UNRESOLVED — "x"\n  - detail';
  const cases = [
    [restated(open, 'something else'), false],
    [restated(open, 'x (prior: skeptic-design-1.md #10)'), false],
    [restated(open, 'x (prior: old-skeptic-design-1.md #1)'), false],
    [restated(open, 'x (prior: skeptic-design-1.md #1)'), true],
    [reportText(1, { prior: '* skeptic-design-1.md #1: UNRESOLVED' }), false],
    [reportText(1, { prior: '> 1. x - UNRESOLVED' }), false],
    [reportText(1, { prior: '1. x - RESOLVED' }), false],
    [reportText(1, { prior: '- skeptic-design-1.md #1: RESOLVED\n#### more\n- a.md #2: UNRESOLVED' }), false],
    [reportText(1, { prior: '' }), false],
  ];
  for (const [text, carried] of cases) {
    const w = world();
    assert.strictEqual(secondRefusal(w, SMALL, text).carried, carried, text);
  }
});

test('a disposition is read only at the start of the entry, and every id it names is checked', () => {
  const head = '- skeptic-design-1.md #1';
  const second = '\n- skeptic-design-1.md #2: RESOLVED — "y"';
  const carried = (prior, requests = '1. [behaviour] something else') => secondRefusal(world(), SMALL,
    reportText(1, { prior, requests })).carried;
  const one = '1. [behaviour] x (prior: skeptic-design-1.md #1)';
  const both = '1. [behaviour] x (prior: skeptic-design-1.md #1) (prior: skeptic-design-1.md #2)';
  for (const [prior, requests] of [
    [`${head}: "x" - NOT RESOLVED`],
    [`${head}: "x" - PARTIALLY RESOLVED`],
    [`${head}: "mark it RESOLVED" - still open`],
    [`${head}: "x" - RESOLVED: (a). NOT RESOLVED: (b)`],
    [`${head} and #2: UNRESOLVED`, one],
    [`${head}: RESOLVED — "x"\n  (b) is Partially\n  resolved`],
    [`${head}: RESOLVED (partly)`],
    [`${head}: RESOLVEDISH`],
    [`${head}: UNRESOLVED — and #2`, both],
    [`${head}: UNRESOLVED — and #2${second}`, one],
    [`${head}: RESOLVED — see other.md #3`],
    [`${head}: RESOLVED — "x"\n  - (b) UNRESOLVED`],
  ]) assert.strictEqual(carried(prior, requests), false, prior);
  // Controls: the same forms, read.
  assert.strictEqual(carried(`${head}: RESOLVED`), true);
  assert.strictEqual(carried(`${head}: RESOLVED - "x"`), true);
  assert.strictEqual(carried(`${head}: RESOLVED — "x (prior: skeptic-design-1.md #2)"${second}`), true);
  assert.strictEqual(carried(`${head}: UNRESOLVED — and #2${second}`, both), true);
});

test('markup around a word or between a report and its number only refuses more', () => {
  const w = world();
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'first'));
  const one = '- skeptic-design-1.md #1';
  const two = '- skeptic-design-2.md #1';
  const first = `\n${one}: RESOLVED — "y"`;
  const findings = [{ class: 'behaviour', fix: 'x' }];
  const { carries } = require('../core/scripts/lib/plan-fixes.cjs');
  const events = log(w);
  const carried = (prior, request = 'x (prior: skeptic-design-2.md #1)') => carries(events, findings,
    newReport(w, reportText(1, { prior, requests: `1. [behaviour] ${request}` })), () => '');
  for (const prior of [
    `${one}: RESOLVED — _partially resolved_`,
    `${one}: RESOLVED\n  - argument 2: __UNRESOLVED__`,
    `${one}: RESOLVED\n  - argument 2: _not resolved_`,
  ]) assert.strictEqual(carried(prior, 'something else'), false, prior);
  for (const tail of [
    '**not** resolved', 'not "resolved"', "'partly' resolved", 'not_resolved', 'NOT ~~resolved~~',
    '[not](http://x) resolved', 'not [resolved](#x)', '<em>partially</em> resolved', 'not&nbsp;resolved',
    'part\u00adly resolved', '**un**resolved', 'un-resolved', 'un\u200bresolved', '[un](u)resolved',
  ]) assert.strictEqual(carried(`${one}: RESOLVED — ${tail}`, 'something else'), false, tail);
  // A second report's request named, with no entry of its own.
  for (const name of [
    'skeptic-design-1.md#1', '`skeptic-design-1.md`#1', '"skeptic-design-1.md"#1', 'skeptic-design-1.md, #1',
    'skeptic-design-1.md: #1', 'skeptic-design-1.md (#1)', 'skeptic-design-1.md - #1', 'skeptic-design-1.md # 1',
    '**skeptic-design-1.md**#1', '_skeptic-design-1.md_ #1', '[skeptic-design-1.md](u) #1', '<skeptic-design-1.md> #1',
    'skeptic-design-**1**.md #1', 'skeptic\u2011design\u20111.md, #1', 'SKEPTIC-DESIGN-1.MD #1', 'skeptic-design-1 #1',
    '#1 of skeptic-design-1.md', 'skeptic-design-1.md \\#1', 'skeptic-design-\uff11.md, #1',
  ]) assert.strictEqual(carried(`${two}: UNRESOLVED — same gap as ${name}`), false, name);
  // Controls: plain forms are read, and an ordinary file needs no number.
  assert.strictEqual(carried(`${two}: UNRESOLVED — same gap as skeptic-design-1.md #1${first}`,
    'x (prior: skeptic-design-2.md #1) (prior: skeptic-design-1.md #1)'), true);
  assert.strictEqual(carried(`${two}: RESOLVED — see design.md and \`skeptic-design-1.md\` #1${first}`), true);
});

test('an evaluator verdict with no report checks nothing, also with an owner answer', () => {
  const w = world();
  secondRefusal(w);
  ok(emit(w, ['verdict', `ticket=${T}`, 'role=evaluator', 'verdict=PASS', `head_sha=${head(w)}`, CHECK]));
  assert.strictEqual(lastVerdict(w).clean, true);
  assert.match(ok(tool(w, 'pr', T)).stdout, /not recorded as checked/);
  answerForm(w.main, T, { options: ['proceed-past-evaluation', 'halt'], head: head(w) });
  assert.strictEqual(cleared(w), null);
  finalConfirm(w);
  assert.match(gates(w).stderr, /FAIL evaluator gate not passed.*plan fixes not recorded as checked: F1\./);
});

const evaluatorWith = (w, verdict, ref, extra) => emit(w, ['verdict', `ticket=${T}`, 'role=evaluator',
  `verdict=${verdict}`, `ref=${ref}`, `head_sha=${head(w)}`, ...extra]);
const copyOf = (w, file) => newReport(w, fs.readFileSync(file, 'utf8'));

test('answers on a report another verdict used check nothing, by path or by content', () => {
  for (const [name, earlier] of [
    ['its own earlier FAIL', (w) => { ok(evaluator(w, 'FAIL', ['finding=behaviour', 'fixcheck=F1:no'])); return lastVerdict(w).ref; }],
    ['the carried refusal', (w, carried) => carried.ref],
    ['the first design refusal', (w) => log(w).find((e) => e.kind === 'verdict').ref],
  ]) {
    for (const reuse of [(w, ref) => ref, copyOf]) {
      const w = world();
      const used = earlier(w, secondRefusal(w));
      ok(evaluatorWith(w, 'PASS', reuse(w, used), [CHECK]));
      finalConfirm(w);
      const r = gates(w);
      assert.strictEqual(r.status, 1, name);
      assert.match(r.stderr, /FAIL evaluator gate not passed.*plan fixes not recorded as checked: F1\./, name);
      assert.match(ok(tool(w, 'pr', T)).stdout, /not recorded as checked/, name);
      ok(evaluator(w, 'PASS', [CHECK]));
      finalConfirm(w);
      assert.strictEqual(ok(gates(w)).stdout, 'PASS\n', 'control: a new report counts');
    }
  }
});

test('with plan fixes, no passing verdict counts on a report another verdict used', () => {
  const built = () => {
    const w = world();
    secondRefusal(w);
    ok(evaluator(w, 'PASS', [CHECK]));
    return w;
  };
  const confirm = (w, gate, ref) => ok(emit(w, ['verdict', `ticket=${T}`, 'role=skeptic', `gate=${gate}`, 'verdict=CONFIRM',
    `ref=${ref}`, `head_sha=${head(w)}`]));
  for (const reuse of [(w, ref) => ref, copyOf]) {
    let w = built();
    confirm(w, 'final', reuse(w, lastVerdict(w).ref));
    assert.match(gates(w).stderr, /FAIL skeptic gate not confirmed.*already used/, 'the evaluator\'s report');
    finalConfirm(w);
    assert.strictEqual(ok(gates(w)).stdout, 'PASS\n', 'control');
    w = built();
    confirm(w, 'final', reuse(w, log(w).find((e) => e.kind === 'verdict').ref));
    assert.match(gates(w).stderr, /FAIL skeptic gate not confirmed.*already used/, 'a design report');
  }
});

test('a plan once confirmed or built is never carried, across delivery and restart', () => {
  let w = world();
  ok(design(w, 'CONFIRM', [], 'confirmed'));
  assert.strictEqual(secondRefusal(w).carried, false);
  for (const restart of [false, true]) {
    for (const built of ['agent.spawn', 'agent.resume', 'agent.return']) {
      w = world();
      ok(emit(w, [built, `ticket=${T}`, 'agent=executor']));
      ok(emit(w, ['run.end', `ticket=${T}`, 'status=delivered']));
      if (restart) ok(emit(w, ['run.start', `ticket=${T}`]));
      assert.strictEqual(secondRefusal(w).carried, false, `${built} restart=${restart}`);
    }
  }
  w = world();
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'first'));
  ok(emit(w, ['run.start', `ticket=${T}`, `worktree=${w.wt}`]));
  ok(design(w, 'REFUTE', SMALL, reportText(1)));
  assert.strictEqual(lastVerdict(w).carried, false, 'the count starts at the last run.start');
});

test('a later uncarried refusal takes the gate back', () => {
  const w = world();
  assert.strictEqual(secondRefusal(w).carried, true);
  ok(tool(w, 'carried', T));
  ok(design(w, 'REFUTE', ['finding=security'], 'worse'));
  const r = tool(w, 'carried', T);
  assert.strictEqual(r.status, 1, r.stderr);
  assert.match(gates(w).stderr, /FAIL skeptic gate not confirmed/);
});

test('a carried refusal whose report is gone does not pass', () => {
  const w = world();
  const e = secondRefusal(w);
  fs.rmSync(e.ref);
  assert.strictEqual(tool(w, 'carried', T).status, 1);
  assert.match(gates(w).stderr, /report missing/);
});

test('a list item indented 1-2 spaces, and a prior entry with no disposition, are not carried', () => {
  const two = SMALL.concat(OTHER);
  const indented = (line) => reportText(1, { requests: `1. [behaviour] one\n${line}` });
  for (const line of [' 2. two', '  2) two', ' - two', '  * two', ' + two']) {
    assert.strictEqual(secondRefusal(world(), SMALL, indented(line)).carried, false, line);
  }
  for (const line of ['   - a detail', '\t- a detail', '  and on']) {
    assert.strictEqual(secondRefusal(world(), SMALL, indented(line)).carried, true, line);
  }
  for (const prior of ['- skeptic-design-1.md #1: still open', '- skeptic-design-1.md #1: resolved',
    '- a.md #1: RESOLVED\n- skeptic-design-1.md #2: PARTLY']) {
    assert.strictEqual(secondRefusal(world(), two, reportText(2, { prior })).carried, false, prior);
  }
});

test('a review of code in the log counts as built', () => {
  for (const who of [['role=evaluator', 'verdict=BLOCKER'], ['role=skeptic', 'gate=final', 'verdict=CONFIRM']]) {
    const w = world();
    ok(emit(w, ['verdict', `ticket=${T}`, ...who, `ref=${newReport(w, 'code review')}`]));
    assert.strictEqual(secondRefusal(w).carried, false, who.join(' '));
  }
});

// ---------- the clean worktree and the report (CON-352) ----------------------

const append = (w, event) => fs.appendFileSync(path.join(w.run, 'events.jsonl'),
  JSON.stringify({ t: Date.now(), kind: 'verdict', ticket: T, head_sha: head(w), ...event }) + '\n');

test('a refusal over a worktree that is not clean carries nothing, also emitted again', () => {
  const w = world();
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'first'));
  write(w.wt, 'stray.txt');
  const args = ['verdict', `ticket=${T}`, 'role=skeptic', 'gate=design', 'verdict=REFUTE',
    `ref=${newReport(w, reportText(1))}`, ...SMALL, 'clean=true'];
  ok(emit(w, args));
  assert.deepStrictEqual([lastVerdict(w).clean, lastVerdict(w).carried], [false, false]);
  assert.strictEqual(tool(w, 'carried', T).status, 1);
  fs.rmSync(path.join(w.wt, 'stray.txt'));
  ok(emit(w, args.concat('note=later')));
  assert.deepStrictEqual([lastVerdict(w).clean, lastVerdict(w).carried], [true, false], 'the report is used');
  ok(design(w, 'REFUTE', SMALL, reportText(1) + 'third'));
  assert.strictEqual(lastVerdict(w).carried, true, 'control: a new report');
});

test('the gate check holds a carried record to a clean worktree and its own report', () => {
  const carried = (over) => {
    const w = world();
    ok(design(w, 'REFUTE', SMALL, 'first'));
    const used = lastVerdict(w).ref;
    append(w, { role: 'skeptic', gate: 'design', verdict: 'REFUTE', carried: true, ref: newReport(w, 'second'),
      findings: [{ class: 'behaviour', fix: 'x' }], ...over(used) });
    return [tool(w, 'carried', T).status, gates(w).stderr];
  };
  assert.strictEqual(carried(() => ({ clean: true }))[0], 0, 'control');
  for (const [over, why] of [
    [() => ({}), /records no worktree state/],
    [() => ({ clean: false, dirty: 'a.txt' }), /was not clean \(a\.txt\)/],
    [(used) => ({ clean: true, ref: used }), /already used by an earlier verdict/],
  ]) {
    const [status, stderr] = carried(over);
    assert.strictEqual(status, 1);
    assert.match(stderr, why);
  }
});

test('a carried refusal\'s report does not pass a gate again', () => {
  const w = world();
  const e = secondRefusal(w);
  ok(design(w, 'REFUTE', ['finding=security'], 'worse'));
  ok(emit(w, ['verdict', `ticket=${T}`, 'role=skeptic', 'gate=design', 'verdict=CONFIRM', `ref=${e.ref}`]));
  assert.match(gates(w).stderr, /FAIL skeptic gate not confirmed.*by a carried refusal/);
  ok(design(w, 'CONFIRM', [], 'new'));
  assert.doesNotMatch(gates(w).stderr, /skeptic gate not confirmed \(latest role=skeptic gate=design/);
});

test('answers given over a worktree that is not clean check nothing', () => {
  const w = world();
  secondRefusal(w);
  write(w.wt, 'stray.txt');
  ok(evaluator(w, 'FAIL', ['finding=behaviour', CHECK]));
  assert.strictEqual(lastVerdict(w).clean, false);
  assert.strictEqual(next(w).ticket, T);
  answerForm(w.main, T, { options: ['proceed-past-evaluation', 'halt'], head: head(w) });
  assert.strictEqual(cleared(w), null);
  assert.match(gates(w).stderr, /plan fixes not recorded as checked: F1/);
  assert.match(ok(tool(w, 'pr', T)).stdout, /not recorded as checked/);
  ok(evaluator(w, 'PASS', [CHECK]));
  assert.match(gates(w).stderr, /was not clean.*plan fixes not recorded as checked: F1/);
});

test('a FAIL whose answers do not fit the line is recorded with nothing checked', () => {
  const w = world();
  const long = 'test/' + Array.from({ length: 7 }, (_, i) => String(i).repeat(200)).join('/') + '/a.test.js';
  write(w.wt, long);
  git(w.wt, 'add', '-A');
  git(w.wt, 'commit', '-q', '-m', 'long');
  const three = SMALL.concat(OTHER, 'finding=proof', 'fix=add the test');
  assert.strictEqual(secondRefusal(w, three, reportText(3)).carried, true);
  const answers = ['F1', 'F2', 'F3'].map((id) => `fixcheck=${id}:yes:${long}`);
  ok(evaluator(w, 'FAIL', ['finding=behaviour', answers[0]]));
  assert.strictEqual(lastVerdict(w).checked.length, 1, 'control: one answer fits');
  const r = ok(evaluator(w, 'FAIL', ['finding=behaviour', ...answers]));
  assert.match(r.stderr, /recorded without them/);
  assert.deepStrictEqual([lastVerdict(w).checked, lastVerdict(w).findings], [[], [{ class: 'behaviour' }]]);
  const before = log(w).length;
  const pass = evaluator(w, 'PASS', answers);
  assert.notStrictEqual(pass.status, 0);
  assert.match(pass.stderr, /over 4000 bytes/);
  assert.strictEqual(log(w).length, before);
});

// ---------- the code review --------------------------------------------------

test('a PASS needs every fix checked with a tracked test; the gate check then passes', () => {
  const w = world();
  assert.strictEqual(secondRefusal(w, SMALL.concat(OTHER), reportText(2)).carried, true);
  const refused = (extra, why) => {
    const before = log(w).length;
    const r = evaluator(w, 'PASS', extra);
    assert.notStrictEqual(r.status, 0, extra.join(' '));
    assert.match(r.stderr, why);
    assert.strictEqual(log(w).length, before);
  };
  const second = 'fixcheck=F2:yes:test/a.test.js';
  refused([], /F1 is not answered; F2 is not answered/);
  refused([CHECK], /F2 is not answered/);
  refused([CHECK, 'fixcheck=F2:no'], /F2 is answered no/);
  refused([CHECK, second, second], /answered more than once/);
  refused([CHECK, second, 'fixcheck=F3:yes:test/a.test.js'], /F3 is not a listed fix/);
  refused([CHECK, second, 'fixcheck=F2'], /unreadable answer/);
  write(w.wt, 'test/untracked.test.js');
  for (const file of ['test/untracked.test.js', 'test/missing.test.js', 'openspec/t.test.js', 'test/link.test.js',
    'test', 'test/', './test/a.test.js', '../x', path.join(w.wt, 'test/a.test.js')]) {
    refused([CHECK, 'fixcheck=F2:yes:' + file], /F2: its test is not a tracked file/);
  }
  fs.rmSync(path.join(w.wt, 'test/untracked.test.js'));
  ok(evaluator(w, 'PASS', [CHECK, second]));
  assert.deepStrictEqual(lastVerdict(w).checked, [{ id: 'F1', test: 'test/a.test.js' }, { id: 'F2', test: 'test/a.test.js' }]);
  finalConfirm(w);
  const r = ok(gates(w));
  assert.strictEqual(r.stdout, 'PASS\n');
  assert.match(r.stderr, /NOTE skeptic design gate passed on a carried refusal, plan fixes F1, F2/);
  write(w.wt, 'src/a.js', 'changed\n');
  git(w.wt, 'commit', '-q', '-am', 'later');
  const stale = gates(w);
  assert.strictEqual(stale.status, 4, stale.stderr);
});

test('a FAIL is recorded whatever it answers, and only a good yes counts', () => {
  const w = world();
  secondRefusal(w, SMALL.concat(OTHER), reportText(2));
  for (const extra of [[], ['fixcheck=nonsense'], ['fixcheck=F9:yes:no/file'], [CHECK, 'fixcheck=F1:no'],
    ['fixcheck=F1:yes:test/untracked.test.js']]) {
    ok(evaluator(w, 'FAIL', ['finding=behaviour', ...extra]));
    assert.deepStrictEqual(lastVerdict(w).checked, [], extra.join(' '));
  }
  ok(evaluator(w, 'FAIL', ['finding=behaviour', CHECK, 'fixcheck=F2:no']));
  assert.deepStrictEqual(lastVerdict(w).checked, [{ id: 'F1', test: 'test/a.test.js' }]);
});

test('a restart and a later CONFIRM keep the list, and a PASS from before does not cover it', () => {
  const w = world();
  secondRefusal(w);
  ok(emit(w, ['run.start', `ticket=${T}`, `worktree=${w.wt}`]));
  ok(design(w, 'CONFIRM', [], 'confirmed later'));
  assert.strictEqual(ok(tool(w, 'list', T)).stdout.split('\n')[0].slice(0, 2), 'F1');
  assert.notStrictEqual(evaluator(w, 'PASS').status, 0);
  // A PASS that reached the log without the answers.
  fs.appendFileSync(path.join(w.run, 'events.jsonl'), JSON.stringify({ t: Date.now(), kind: 'verdict', ticket: T,
    role: 'evaluator', verdict: 'PASS', head_sha: head(w), ref: newReport(w, 'forged') }) + '\n');
  finalConfirm(w);
  assert.match(gates(w).stderr, /FAIL evaluator gate not passed.*plan fixes not recorded as checked: F1\./);
  // Delivered: the next delivery owes nothing.
  ok(emit(w, ['run.end', `ticket=${T}`, 'status=delivered']));
  assert.strictEqual(ok(tool(w, 'list', T)).stdout, '');
});

test('the owner cannot pass over an unchecked fix, and `next` does not offer it', () => {
  const w = world();
  secondRefusal(w);
  ok(emit(w, ['agent.spawn', `ticket=${T}`, 'agent=executor', 'agent_id=e']));
  ok(emit(w, ['agent.return', `ticket=${T}`, 'agent=executor', 'agent_id=e', 'outcome=finished']));
  ok(evaluator(w, 'FAIL', ['finding=behaviour']));
  const spent = next(w);
  assert.deepStrictEqual(spent.inputs.options, ['extend-evaluator-gate', 'halt'], spent.why);
  assert.match(spent.why, /plan fixes are not recorded as checked: F1/);
  answerForm(w.main, T, { options: ['proceed-past-evaluation', 'halt'], head: head(w) });
  assert.strictEqual(cleared(w), null, '`next` asks the same rule as the gate check');
  finalConfirm(w);
  assert.match(gates(w).stderr, /FAIL evaluator gate not passed.*plan fixes not recorded as checked: F1\./);
});

test('control: with the fix checked, `next` offers the pass and the owner answer clears it', () => {
  const w = world();
  secondRefusal(w);
  ok(emit(w, ['agent.spawn', `ticket=${T}`, 'agent=executor', 'agent_id=e']));
  ok(emit(w, ['agent.return', `ticket=${T}`, 'agent=executor', 'agent_id=e', 'outcome=finished']));
  ok(evaluator(w, 'FAIL', ['finding=behaviour', CHECK]));
  const spent = next(w);
  assert.deepStrictEqual(spent.inputs.options, ['proceed-past-evaluation', 'extend-evaluator-gate', 'halt'], spent.why);
  answerForm(w.main, T, { options: ['proceed-past-evaluation', 'halt'], head: head(w) });
  assert.ok(cleared(w));
  finalConfirm(w);
  assert.match(ok(gates(w)).stderr, /evaluator gate cleared by owner override/);
});

test('the pull request section names each fix and whether it was checked; it is empty without one', () => {
  const w = world();
  assert.strictEqual(ok(tool(w, 'pr', T)).stdout, '');
  secondRefusal(w, SMALL.concat(OTHER), reportText(2));
  ok(evaluator(w, 'FAIL', ['finding=behaviour', CHECK]));
  const out = ok(tool(w, 'pr', T)).stdout;
  assert.match(out, /^## Plan fixes carried without another plan review\n/);
  assert.match(out, /- F1 \(behaviour, `src\/a\.js`\): `return early on an empty list`: checked by the code review, test `test\/a\.test\.js`/);
  assert.match(out, /- F2 \(contract, `src\/a\.js`\): `name the field  n `: not recorded as checked/);
});

test('a stack member is held to its carried fixes', () => {
  const w = world();
  secondRefusal(w);
  const stack = 'STACK-1';
  const runs = path.dirname(w.run);
  write(runs, `${stack}/events.jsonl`, JSON.stringify({ t: 1, kind: 'run.start', ticket: stack, stack: T }) + '\n');
  const lines = () => spawnSync(process.execPath, [path.join(SCRIPTS, 'lib', 'gate-verdicts.cjs'),
    path.join(runs, stack, 'events.jsonl'), runs, stack], { env: env(), encoding: 'utf8' }).stdout.split('\n');
  const member = (gate) => lines().find((l) => l.startsWith(`MEMBER|${T}|${gate}|`)).split('|');
  assert.deepStrictEqual([member('design')[3], member('design')[6]], ['ok', 'F1']);
  fs.appendFileSync(path.join(w.run, 'events.jsonl'), JSON.stringify({ t: Date.now(), kind: 'verdict', ticket: T,
    role: 'evaluator', verdict: 'PASS', head_sha: head(w), ref: newReport(w, 'old') }) + '\n');
  assert.strictEqual(member('evaluator')[3], 'fail');
  assert.match(member('evaluator')[6], /not recorded as checked: F1/);
  ok(evaluator(w, 'PASS', [CHECK]));
  assert.strictEqual(member('evaluator')[3], 'ok');
});
