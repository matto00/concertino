'use strict';
// CON-328: the classes, round and tree of a skeptic or evaluator verdict, the
// files a `record` finding may name, and what may change after a confirmation.
// Every emit goes through the real emit-event.sh in a linked worktree.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');
const { withoutRepeats } = require('../core/scripts/lib/verdict-repeats.cjs');
const { judge, GATES } = require('../core/scripts/lib/gate-verdicts.cjs');

const SCRIPTS = path.join(__dirname, '..', 'core', 'scripts');
const T = 'CON-7';
const CHANGE = 'openspec/changes/x';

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

function commit(w, message = 'c') {
  git(w.wt, 'add', '-A');
  git(w.wt, 'commit', '-q', '--allow-empty', '-m', message);
  return git(w.wt, 'rev-parse', 'HEAD');
}

// A main checkout with one linked worktree that holds a change for T.
function world(scripts = SCRIPTS) {
  const main = fs.realpathSync(mkTmpDir('con328-'));
  git(main, 'init', '-q', '-b', 'main');
  write(main, '.gitignore', '.concertino/\n');
  write(main, 'concertino.config.json', '{"specProvider":{"kind":"openspec"}}\n');
  write(main, 'src/a.js');
  write(main, 'core/roles/skeptic.md');
  write(main, 'README.md');
  write(main, 'openspec/specs/cap/spec.md');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  const wt = path.join(main, '.concertino', 'worktrees', 'x');
  git(main, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  write(wt, `${CHANGE}/ticket.md`, `# ${T}: a change\n\ntext\n`);
  for (const f of ['proposal.md', 'design.md', 'tasks.md', 'changed-files.md', `specs/cap/spec.md`]) write(wt, `${CHANGE}/${f}`);
  write(wt, 'openspec/changes/other/ticket.md', '# CON-71: another\n');
  write(wt, 'openspec/changes/other/design.md');
  const w = { main, wt, scripts, run: path.join(main, '.concertino', 'runs', T), n: 0 };
  fs.mkdirSync(path.join(w.run, 'evidence'), { recursive: true });
  emit(w, ['run.start', `ticket=${T}`]);
  return w;
}

function emit(w, args) {
  return spawnSync('bash', [path.join(w.scripts, 'emit-event.sh'), ...args], { cwd: w.wt, env: env(), encoding: 'utf8' });
}

const log = (w) => fs.readFileSync(path.join(w.run, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const report = (w) => write(w.run, `evidence/r${(w.n += 1)}.md`);

// One verdict with a fresh report. `who` is [role, gate].
function verdict(w, who, v, extra = []) {
  const [role, gate] = who;
  const args = ['verdict', `ticket=${T}`, `role=${role}`, `verdict=${v}`];
  if (gate) args.push(`gate=${gate}`);
  if (!extra.some((a) => a.startsWith('ref='))) args.push(`ref=${report(w)}`);
  return emit(w, args.concat(extra.filter((a) => a !== 'ref=')));
}

function recorded(w, who, v, extra = []) {
  const r = verdict(w, who, v, extra);
  assert.strictEqual(r.status, 0, r.stderr);
  return log(w).filter((e) => e.kind === 'verdict').pop();
}

function refused(w, who, v, extra, why) {
  const before = log(w).length;
  const r = verdict(w, who, v, extra);
  assert.notStrictEqual(r.status, 0, `accepted: ${v} ${extra.join(' ')}`);
  assert.strictEqual(r.stdout, '');
  assert.match(r.stderr, why);
  assert.strictEqual(log(w).length, before);
}

function tool(w, ...args) {
  return spawnSync(process.execPath, [path.join(w.scripts, 'lib', 'verdict-findings.cjs'), ...args],
    { cwd: w.wt, env: env(), encoding: 'utf8' });
}

function ask(w, who) {
  const r = tool(w, 'round', T, ...who.filter(Boolean));
  assert.strictEqual(r.status, 0, r.stderr);
  const of = (key) => r.stdout.split('\n').filter((l) => l.startsWith(key + ' ')).map((l) => l.slice(key.length + 1));
  return { round: Number(of('ROUND')[0]), reports: of('REPORT'), since: of('SINCE')[0], now: of('NOW')[0] };
}

const DESIGN = ['skeptic', 'design'];
const FINAL = ['skeptic', 'final'];
const EVAL = ['evaluator', ''];
const BAD = ['finding=behaviour:src/a.js'];

test('a verdict carries round, findings and tree; no category is needed', () => {
  const w = world();
  const e = recorded(w, FINAL, 'REFUTE', [`finding=behaviour:src/a.js,src/b.js`, `finding=record:${CHANGE}/design.md`,
    'finding=proof', 'round=9', 'tree=forged', 'findings=forged']);
  assert.strictEqual(e.round, 1);
  assert.deepStrictEqual(e.findings, [
    { class: 'behaviour', files: ['src/a.js', 'src/b.js'] },
    { class: 'record', files: [`${CHANGE}/design.md`] },
    { class: 'proof' },
  ]);
  assert.match(e.tree, /^[0-9a-f]{40}$/);
  assert.strictEqual(e.finding, undefined);
  assert.strictEqual(e.category, undefined);
  assert.deepStrictEqual(recorded(w, EVAL, 'PASS').findings, []);
});

test('the snapshot leaves the real index alone', () => {
  const w = world();
  write(w.wt, 'new.txt');
  const before = git(w.wt, 'status', '--porcelain');
  recorded(w, EVAL, 'PASS');
  assert.strictEqual(git(w.wt, 'status', '--porcelain'), before);
});

test('other events keep fields of the same names, and an auditor still needs a category', () => {
  const w = world();
  assert.strictEqual(emit(w, ['phase.enter', `ticket=${T}`, 'round=3', 'tree=t']).status, 0);
  assert.strictEqual(log(w).pop().round, 3);
  refused(w, ['auditor', ''], 'MERGE', [], /invalid or missing category/);
  const e = recorded(w, ['auditor', ''], 'MERGE', ['category=mechanical', 'finding=behaviour', 'round=2']);
  assert.deepStrictEqual([e.round, e.findings, e.finding], [undefined, undefined, undefined]);
  refused(w, EVAL, 'PASS', ['category=nonsense'], /invalid or missing category/);
});

test('the verdict follows the findings', () => {
  const w = world();
  const record = `finding=record:${CHANGE}/design.md`;
  for (const v of ['REFUTE', 'FAIL']) {
    refused(w, FINAL, v, [], /needs a finding=<class>/);
    refused(w, FINAL, v, [record], /record findings alone do not refuse/);
  }
  for (const v of ['CONFIRM', 'PASS']) {
    refused(w, FINAL, v, BAD, /cannot carry a blocking finding \(behaviour\)/);
    recorded(w, FINAL, v, [record]);
  }
  refused(w, FINAL, 'REFUTE', ['finding=style'], /finding class 'style' is not one of/);
  refused(w, FINAL, 'BLOCKER', ['finding=style'], /not one of/);
  recorded(w, FINAL, 'BLOCKER');
  recorded(w, FINAL, 'ESCALATION', BAD);
  for (const cls of ['behaviour', 'security', 'contract', 'proof']) recorded(w, FINAL, 'REFUTE', [`finding=${cls}`]);
});

test('a record finding may name the change\'s own documents, reports and evidence', () => {
  const w = world();
  const names = ['proposal.md', 'design.md', 'tasks.md', 'changed-files.md', 'files-modified.md', 'evaluation-2.md',
    'skeptic-design-1.md', 'skeptic-final-3.md', 'evidence/a.md', 'evidence/b/c.txt', 'evidence/d.log', 'evidence/e.json',
    'evidence/f.png'].map((n) => `${CHANGE}/${n}`);
  for (const n of names) write(w.wt, n);
  const persisted = ['evidence/premise-validation.md', 'evidence/run.log', 'evidence/shot.png',
    `evidence/${CHANGE}/design.md`, `evidence/${CHANGE}/skeptic-final-1.md`].map((n) => path.join(w.run, n));
  write(w.run, `evidence/${CHANGE}/ticket.md`, `# ${T}: copy\n`);
  for (const n of persisted) write('/', n);
  recorded(w, FINAL, 'CONFIRM', [`finding=record:${names.join(',')}`, `finding=record:${persisted.join(',')}`,
    `finding=record:${path.join(w.wt, CHANGE, 'design.md')}`]);
});

test('a record finding on anything else is refused', () => {
  const w = world();
  for (const n of ['notes.md', 'x.sh', 'evidence/tool.sh', 'evidence/specs/a.md', 'specs/design.md', 'sub/design.md',
    'workflow-state.md', 'proposal-2.md']) write(w.wt, `${CHANGE}/${n}`);
  fs.symlinkSync(path.join(w.wt, 'src/a.js'), path.join(w.wt, CHANGE, 'evaluation-1.md'));
  for (const n of ['ticket.md', `${CHANGE}/specs/cap/spec.md`, `${CHANGE}/ticket.md`, 'design.md', 'evidence/specs/a.md',
    'evidence/.concertino/notes.md', 'evidence/openspec/changes/x/specs/cap/spec.md', 'evidence/src/a.js',
    'evidence/notes.md', 'evidence/openspec/changes/x/notes.md']) {
    write(w.run, n.startsWith('evidence') ? n : `evidence/${n}`);
  }
  write(w.run, `evidence/${CHANGE}/ticket.md`, `# ${T}: copy\n`);
  write(w.run, 'design.md');
  const inRun = (n) => path.join(w.run, n);
  const bad = [
    `${CHANGE}/specs/cap/spec.md`, `${CHANGE}/specs/design.md`, `${CHANGE}/evidence/specs/a.md`, `${CHANGE}/ticket.md`,
    `${CHANGE}/workflow-state.md`, `${CHANGE}/notes.md`, `${CHANGE}/x.sh`, `${CHANGE}/evidence/tool.sh`, `${CHANGE}/sub/design.md`,
    'core/roles/skeptic.md', 'README.md', 'openspec/specs/cap/spec.md', 'src/a.js',
    'openspec/changes/other/design.md', `${CHANGE}/../other/design.md`, `${CHANGE}/../../../src/a.js`,
    `${CHANGE}/evaluation-1.md`, CHANGE, `${CHANGE}/proposal-2.md`,
    inRun(`evidence/${CHANGE}/specs/cap/spec.md`), inRun(`evidence/${CHANGE}/ticket.md`), inRun('evidence/src/a.js'),
    inRun('evidence/notes.md'), inRun(`evidence/${CHANGE}/notes.md`), inRun('design.md'),
  ];
  for (const n of bad) refused(w, FINAL, 'CONFIRM', [`finding=record:${n}`], /refused: not (the change|a regular)/);
  refused(w, FINAL, 'CONFIRM', [`finding=record:${CHANGE}/gone.md`], /no such file/);
  refused(w, FINAL, 'CONFIRM', ['finding=record'], /must name its file/);
  refused(w, FINAL, 'CONFIRM', ['finding=record:'], /must name its file/);
  refused(w, FINAL, 'REFUTE', [...BAD, `finding=record:${CHANGE}/design.md,src/a.js`], /record finding on 'src\/a.js'/);
});

test('a change belongs to the ticket its heading names, not one it mentions', () => {
  const w = world();
  const named = (heading) => {
    write(w.wt, 'openspec/changes/other/ticket.md', `${heading}\n\ntext\n`);
    return ['finding=record:openspec/changes/other/design.md'];
  };
  for (const heading of [`# CON-71: follow-up to ${T}`, `# CON-71 follow-up to ${T}`, `${T}: no heading`, `## ${T}: deeper`,
    `# ${T}1: longer id`, `# ${T}-b: suffixed`, `# Follow-up to ${T}`]) {
    refused(w, FINAL, 'CONFIRM', named(heading), /refused: not the change/);
  }
  for (const heading of [`# ${T}: title`, `# ${T} title`, `# ${T}`, `# ${T}\r`, `# ${T.toLowerCase()}: title`]) {
    recorded(w, FINAL, 'CONFIRM', named(heading));
  }
});

test('a stack review takes no record finding', () => {
  const w = world();
  write(w.wt, `${CHANGE}/ticket.md`, '# STACK-1: x\n');
  const run = path.join(w.main, '.concertino', 'runs', 'STACK-1');
  assert.strictEqual(emit(w, ['run.start', 'ticket=STACK-1', `stack=${T}`]).status, 0);
  const r = emit(w, ['verdict', 'ticket=STACK-1', 'role=skeptic', 'gate=final', 'verdict=CONFIRM',
    `finding=record:${CHANGE}/design.md`]);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /a stack review takes no record finding/);
  assert.strictEqual(fs.readFileSync(path.join(run, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).length, 1);
});

test('a line over the cap is refused whole, never cut', () => {
  const w = world();
  refused(w, FINAL, 'REFUTE', [`finding=behaviour:${'p'.repeat(4100)}`], /over 4000 bytes/);
});

test('round counts earlier refusals with a report, and nothing else', () => {
  const w = world();
  assert.deepStrictEqual(ask(w, DESIGN).reports, []);
  recorded(w, DESIGN, 'BLOCKER');
  recorded(w, DESIGN, 'ESCALATION');
  recorded(w, DESIGN, 'CONFIRM');
  recorded(w, DESIGN, 'REFUTE', [...BAD, 'ref=']);
  recorded(w, DESIGN, 'REFUTE', [...BAD, `ref=${path.join(w.run, 'evidence', 'missing.md')}`]);
  recorded(w, FINAL, 'REFUTE', BAD);
  recorded(w, EVAL, 'FAIL', BAD);
  assert.strictEqual(ask(w, DESIGN).round, 1);
  const first = recorded(w, DESIGN, 'REFUTE', BAD);
  assert.strictEqual(first.round, 1);
  const next = ask(w, DESIGN);
  assert.deepStrictEqual([next.round, next.reports, next.since], [2, [first.ref], first.tree]);
  assert.strictEqual(recorded(w, DESIGN, 'CONFIRM').round, 2);
  assert.strictEqual(ask(w, EVAL).round, 2);
  emit(w, ['run.start', `ticket=${T}`]);
  assert.strictEqual(ask(w, DESIGN).round, 1);
});

test('two design refusals on one commit are two rounds; unchanged text shows against since', () => {
  const w = world();
  recorded(w, DESIGN, 'REFUTE', BAD);
  write(w.wt, `${CHANGE}/design.md`, 'revised\n');
  const second = recorded(w, DESIGN, 'REFUTE', BAD);
  assert.strictEqual(second.round, 2);
  const third = ask(w, DESIGN);
  assert.deepStrictEqual([third.round, third.since, third.now], [3, second.tree, second.tree]);
  write(w.wt, `${CHANGE}/tasks.md`, 'revised\n');
  const changed = git(w.wt, 'diff', '--name-only', third.since, ask(w, DESIGN).now);
  assert.strictEqual(changed, `${CHANGE}/tasks.md`);
});

// What the orchestrator writes when it records a verdict (CON-161), between the
// two final-gate skeptics of the slow speed. HEAD does not move.
function orchestratorRecords(w, n) {
  write(w.wt, `${CHANGE}/workflow-state.md`, `SKEPTIC_VERDICTS_TOTAL: ${n}\n`);
  fs.appendFileSync(path.join(w.wt, CHANGE, 'tasks.md'), `\n## Standing Constraints\n- C${n}: probe it\n`);
}

function siblings(scripts) {
  const w = world(scripts);
  const seen = {};
  commit(w);
  seen.first = recorded(w, FINAL, 'REFUTE', BAD);
  orchestratorRecords(w, 1);
  seen.askSecond = ask(w, FINAL);
  seen.second = recorded(w, FINAL, 'REFUTE', BAD);
  orchestratorRecords(w, 2);
  write(w.wt, 'src/a.js', 'fixed\n');
  commit(w, 'fix');
  seen.third = recorded(w, FINAL, 'REFUTE', BAD);
  orchestratorRecords(w, 3);
  seen.askFourth = ask(w, FINAL);
  seen.fourth = recorded(w, FINAL, 'REFUTE', BAD);
  seen.codeSince = git(w.wt, 'diff', '--name-only', seen.askFourth.since, seen.askFourth.now, '--', 'src');
  return seen;
}

test('two final-gate refusals of one reviewed commit are one round, before and after a fix', () => {
  const s = siblings();
  assert.deepStrictEqual([s.first.round, s.second.round, s.third.round, s.fourth.round], [1, 1, 2, 2]);
  assert.deepStrictEqual([s.askSecond.round, s.askSecond.reports, s.askSecond.since], [1, [], 'none']);
  assert.deepStrictEqual(s.askFourth.reports, [s.first.ref, s.second.ref]);
  assert.strictEqual(s.askFourth.since, s.first.tree);
  assert.strictEqual(s.codeSince, 'src/a.js');
});

test('a second skeptic that confirms records the round of the first', () => {
  const w = world();
  commit(w);
  recorded(w, FINAL, 'REFUTE', BAD);
  orchestratorRecords(w, 1);
  assert.strictEqual(recorded(w, FINAL, 'CONFIRM').round, 1);
});

// A copy of the scripts with one line changed, to show that a check can fail.
function mutant(from, to) {
  const dir = mkTmpDir('con328-mutant-');
  fs.cpSync(SCRIPTS, dir, { recursive: true });
  const file = path.join(dir, 'lib', 'verdict-findings.cjs');
  const source = fs.readFileSync(file, 'utf8');
  assert.strictEqual(source.split(from).length, 2, `not exactly one: ${from}`);
  fs.writeFileSync(file, source.replace(from, to));
  return dir;
}

test('without the same-commit grouping the sibling case fails', () => {
  const s = siblings(mutant("const commit = final ? sha(e.head_sha) : '';", "const commit = '';"));
  assert.deepStrictEqual([s.first.round, s.second.round, s.third.round, s.fourth.round], [1, 2, 3, 4]);
  assert.strictEqual(s.askFourth.since, s.third.tree);
  assert.strictEqual(s.codeSince, '');
});

test('each refusal depends on its own check', () => {
  const design = `finding=record:${CHANGE}/design.md`;
  const cases = [
    ['if (!CLASSES.includes(cls))', 'if (false)', 'BLOCKER', ['finding=style']],
    ['if (REFUSALS.includes(verdict) && !blocking.length)', 'if (false)', 'REFUTE', [design]],
    ['if (CONFIRMS.includes(verdict) && blocking.length)', 'if (false)', 'CONFIRM', BAD],
    ["if (!f.files) throw new Refused('a record", "if (!f.files) continue;\n    if (0) throw new Refused('a record", 'CONFIRM', ['finding=record']],
    ['if (problem) throw', 'if (0) throw', 'CONFIRM', ['finding=record:src/a.js']],
    ['if (stack) throw', 'if (0) throw', null, null],
  ];
  for (const [from, to, v, extra] of cases.filter((c) => c[2])) {
    assert.notStrictEqual(verdict(world(), FINAL, v, extra).status, 0, from);
    const r = verdict(world(mutant(from, to)), FINAL, v, extra);
    assert.strictEqual(r.status, 0, `${from}: ${r.stderr}`);
  }
  const w = world(mutant('if (stack) throw', 'if (0) throw'));
  write(w.wt, `${CHANGE}/ticket.md`, '# STACK-1: x\n');
  emit(w, ['run.start', 'ticket=STACK-1', `stack=${T}`]);
  const r = emit(w, ['verdict', 'ticket=STACK-1', 'role=skeptic', 'gate=final', 'verdict=CONFIRM', design]);
  assert.strictEqual(r.status, 0, r.stderr);
});

test('a retried refusal is one refusal, and the next review is round 2', () => {
  const w = world();
  commit(w);
  const ref = `ref=${report(w)}`;
  const first = recorded(w, DESIGN, 'REFUTE', [...BAD, ref]);
  write(w.wt, 'between.txt');
  const again = recorded(w, DESIGN, 'REFUTE', [...BAD, ref]);
  assert.notStrictEqual(again.round, first.round);
  assert.notStrictEqual(again.tree, first.tree);
  assert.strictEqual(withoutRepeats(log(w)).filter((e) => e.kind === 'verdict').length, 1);
  assert.strictEqual(ask(w, DESIGN).round, 2);
  assert.strictEqual(recorded(w, DESIGN, 'CONFIRM').round, 2);
});

test('round says SINCE none for an old event or a tree that is gone', () => {
  const w = world();
  const ref = report(w);
  fs.appendFileSync(path.join(w.run, 'events.jsonl'),
    JSON.stringify({ t: Date.now(), kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'REFUTE', ref }) + '\n');
  assert.deepStrictEqual([ask(w, DESIGN).round, ask(w, DESIGN).since], [2, 'none']);
  fs.appendFileSync(path.join(w.run, 'events.jsonl'),
    JSON.stringify({ t: Date.now(), kind: 'verdict', role: 'evaluator', verdict: 'FAIL', ref, tree: 'f'.repeat(40) }) + '\n');
  assert.deepStrictEqual([ask(w, EVAL).round, ask(w, EVAL).since], [2, 'none']);
});

test('a record finding under a ticket.md outside the change folders is refused', () => {
  const w = world();
  write(w.wt, 'src/ticket.md', `# ${T}: planted\n`);
  write(w.wt, 'src/design.md');
  write(w.run, 'evidence/src/ticket.md', `# ${T}: planted\n`);
  const copy = write(w.run, 'evidence/src/design.md');
  for (const name of ['src/design.md', copy]) {
    refused(w, FINAL, 'CONFIRM', [`finding=record:${name}`], /record finding on .* refused: not the change's own/);
  }
});

test('a log without round or findings is judged as before', () => {
  const w = world();
  const ref = report(w);
  const old = GATES.map((g) => Object.assign({ t: 2, kind: 'verdict', role: g.role, verdict: g.ok, ref, clean: true },
    g.gate ? { gate: g.gate } : {}));
  const events = [{ t: 1, kind: 'run.start' }, ...old];
  for (const g of GATES) assert.strictEqual(judge(events, [w.run], g).split('|')[2], 'ok', g.id);
});

// A committed change with its planning documents, then a snapshot.
function confirmed() {
  const w = world();
  commit(w);
  write(w.wt, `${CHANGE}/workflow-state.md`, 'counters\n');
  write(w.wt, `${CHANGE}/skeptic-final-1.md`);
  const r = tool(w, 'snapshot');
  assert.strictEqual(r.status, 0, r.stderr);
  w.since = r.stdout.trim();
  w.check = () => tool(w, 'check-since', T, w.since);
  return w;
}

test('check-since passes on design and report edits, committed or not', () => {
  const w = confirmed();
  assert.strictEqual(w.check().status, 0);
  write(w.wt, `${CHANGE}/design.md`, 'reworded\n');
  write(w.wt, `${CHANGE}/skeptic-final-1.md`, 'reworded\n');
  assert.strictEqual(w.check().status, 0, w.check().stdout);
  // Committing what was already there, workflow-state.md included, is no change.
  commit(w);
  assert.strictEqual(w.check().stdout, 'OK\n');
});

test('check-since fails on anything a record finding may not name', () => {
  const cases = [
    ['an uncommitted spec delta', (w) => write(w.wt, `${CHANGE}/specs/cap/spec.md`, 'other\n'), `${CHANGE}/specs/cap/spec.md`],
    ['a committed ticket.md', (w) => { write(w.wt, `${CHANGE}/ticket.md`, `# ${T}: other\n`); commit(w); }, `${CHANGE}/ticket.md`],
    ['workflow-state.md', (w) => write(w.wt, `${CHANGE}/workflow-state.md`, 'more\n'), `${CHANGE}/workflow-state.md`],
    ['a deletion', (w) => fs.rmSync(path.join(w.wt, CHANGE, 'proposal.md')), `${CHANGE}/proposal.md`],
    ['code', (w) => write(w.wt, 'src/a.js', 'other\n'), 'src/a.js'],
    ['an untracked file', (w) => write(w.wt, 'src/new.js'), 'src/new.js'],
    ['code committed, then put back uncommitted', (w) => {
      write(w.wt, 'src/a.js', 'other\n');
      commit(w);
      write(w.wt, 'src/a.js');
    }, 'src/a.js'],
    ['a document turned into a link', (w) => {
      fs.rmSync(path.join(w.wt, CHANGE, 'design.md'));
      fs.symlinkSync('proposal.md', path.join(w.wt, CHANGE, 'design.md'));
    }, `${CHANGE}/design.md`],
  ];
  for (const [name, change, file] of cases) {
    const w = confirmed();
    change(w);
    const r = w.check();
    assert.strictEqual(r.status, 1, `${name}: ${r.stdout}${r.stderr}`);
    assert.ok(r.stdout.split('\n').some((l) => l.startsWith(`FAIL ${file}: `)), `${name}: ${r.stdout}`);
  }
});

test('check-since fails when it cannot read the snapshot', () => {
  const w = confirmed();
  for (const id of ['f'.repeat(40), 'nonsense', git(w.wt, 'rev-parse', 'HEAD^{tree}')]) {
    const r = tool(w, 'check-since', T, id);
    assert.notStrictEqual(r.status, 0, id);
    assert.strictEqual(r.stdout, '');
  }
});

// CON-341, R4.1: a fix that is not committed leaves the commit as it was.
test('a final review after an executor run is a new round on the same commit', () => {
  const w = world();
  commit(w);
  const first = recorded(w, FINAL, 'REFUTE', BAD);
  assert.strictEqual(emit(w, ['agent.return', `ticket=${T}`, 'role=orchestrator', 'agent=executor', 'outcome=finished']).status, 0);
  write(w.wt, `${CHANGE}/design.md`, 'fixed\n');
  const asked = ask(w, FINAL);
  assert.deepStrictEqual([asked.round, asked.reports, asked.since], [2, [first.ref], first.tree]);
  assert.strictEqual(recorded(w, FINAL, 'REFUTE', BAD).round, 2);
  // And the second reviewer of that state is in the same round.
  assert.strictEqual(ask(w, FINAL).round, 2);
});
