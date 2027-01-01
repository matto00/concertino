'use strict';
// CON-352: every verdict records whether the run's worktree was clean. Every
// emit goes through the real emit-event.sh against a linked worktree.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');
const { judge, GATES } = require('../core/scripts/lib/gate-verdicts.cjs');
const { ownWorktree } = require('../core/scripts/lib/own-worktree.cjs');

const SCRIPTS = path.join(__dirname, '..', 'core', 'scripts');
const T = 'CON-7';
const CHANGE = 'openspec/changes/x';
const DESIGN = ['skeptic', 'design'];
const FINAL = ['skeptic', 'final'];
const EVAL = ['evaluator', ''];
const AUDITOR = ['auditor', 'merge'];

const env = (extra) => {
  const e = { ...process.env, CONCERTINO_NO_PROJECT_ENV: '1', ...extra };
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

// A main checkout with one linked worktree whose change for T is committed.
function world({ start = true, worktree = null, scripts = SCRIPTS, config = { specProvider: { kind: 'openspec' } } } = {}) {
  const main = fs.realpathSync(mkTmpDir('con352-'));
  git(main, 'init', '-q', '-b', 'main');
  write(main, '.gitignore', '.concertino/\n*.ignored\n');
  if (config !== null) write(main, 'concertino.config.json', JSON.stringify(config));
  write(main, 'src/a.js');
  write(main, 'src/b.js');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  const wt = path.join(main, '.concertino', 'worktrees', 'x');
  git(main, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  write(wt, `${CHANGE}/ticket.md`, `# ${T}: a change\n\ntext\n`);
  write(wt, `${CHANGE}/design.md`);
  write(wt, `${CHANGE}/specs/cap/spec.md`);
  write(wt, 'openspec/changes/other/ticket.md', '# CON-71: another\n');
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', 'change');
  const w = { main, wt, scripts, run: path.join(main, '.concertino', 'runs', T), n: 0 };
  fs.mkdirSync(path.join(w.run, 'evidence'), { recursive: true });
  if (start) emit(w, ['run.start', `ticket=${T}`, `worktree=${worktree === null ? wt : worktree}`, 'branch=feature/x']);
  return w;
}

function emit(w, args, { cwd = w.wt, extra = {} } = {}) {
  return spawnSync('bash', [path.join(w.scripts, 'emit-event.sh'), ...args], { cwd, env: env(extra), encoding: 'utf8' });
}

const log = (w) => fs.readFileSync(path.join(w.run, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

// One passing verdict with a fresh report; the recorded event and stderr.
function recorded(w, who, extra = [], opts) {
  const [role, gate] = who;
  const args = ['verdict', `ticket=${T}`, `role=${role}`,
    `verdict=${role === 'evaluator' ? 'PASS' : role === 'auditor' ? 'MERGE' : 'CONFIRM'}`];
  if (gate) args.push(`gate=${gate}`);
  if (role === 'auditor') args.push('category=mechanical');
  if (!extra.some((a) => a.startsWith('ref='))) args.push(`ref=${write(w.run, `evidence/r${(w.n += 1)}.md`)}`);
  const r = emit(w, args.concat(extra), opts);
  assert.strictEqual(r.status, 0, r.stderr);
  return Object.assign({ stderr: r.stderr }, log(w).filter((e) => e.kind === 'verdict').pop());
}

const state = (e) => [e.clean, e.dirty];
const CLEAN = [true, undefined];

test('planning files, reports, evidence and ignored files do not make a worktree unclean', () => {
  const w = world();
  for (const f of ['workflow-state.md', 'evaluation-1.md', 'skeptic-final-1.md', 'evidence/shot.png']) write(w.wt, `${CHANGE}/${f}`);
  write(w.wt, `${CHANGE}/ticket.md`, `# ${T}: a change\n\nedited\n`);
  write(w.wt, 'build.ignored');
  for (const who of [DESIGN, EVAL, FINAL, AUDITOR]) assert.deepStrictEqual(state(recorded(w, who)), CLEAN, who.join(' '));
});

test('an uncommitted edit, an untracked file and a staged rename are named', () => {
  const edit = world();
  write(edit.wt, 'src/a.js', 'fixed\n');
  for (const who of [DESIGN, EVAL, FINAL, AUDITOR]) assert.deepStrictEqual(state(recorded(edit, who)), [false, 'src/a.js'], who.join(' '));
  const added = world();
  write(added.wt, 'src/new.js');
  assert.deepStrictEqual(state(recorded(added, FINAL)), [false, 'src/new.js']);
  const other = world();
  write(other.wt, 'openspec/changes/other/design.md');
  assert.deepStrictEqual(state(recorded(other, FINAL)), [false, 'openspec/changes/other/design.md']);
  // Both names of a rename count: the old one is outside the change folder.
  const moved = world();
  git(moved.wt, 'mv', 'src/a.js', `${CHANGE}/a.js`);
  assert.deepStrictEqual(state(recorded(moved, FINAL)), [false, 'src/a.js']);
});

const HEADING = `# ${T}: a change\n`;

test('a ticket.md outside the configured change folders exempts nothing', () => {
  for (const [planted, file] of [['src/ticket.md', 'src/a.js'], ['src/ticket.md', 'src/new.js'], ['ticket.md', 'new.js'],
    ['openspec/ticket.md', 'openspec/specs/cap/spec.md'], ['openspec/changes/ticket.md', 'openspec/changes/loose.js'],
    ['openspec/changes/archive/ticket.md', 'openspec/changes/archive/loose.js']]) {
    const w = world();
    write(w.wt, planted, HEADING);
    write(w.wt, file, 'fixed\n');
    const e = recorded(w, FINAL);
    assert.strictEqual(e.clean, false, `${planted} and ${file}`);
    assert.ok([planted, file].includes(e.dirty), e.dirty);
  }
  // A link is not the folder's own ticket.md.
  const w = world();
  write(w.wt, 'openspec/changes/y/notes.md');
  fs.symlinkSync('../x/ticket.md', path.join(w.wt, 'openspec/changes/y/ticket.md'));
  assert.strictEqual(recorded(w, FINAL).clean, false);
});

test('an archived change folder is one too', () => {
  const w = world();
  const dir = 'openspec/changes/archive/2031-01-02-x';
  write(w.wt, `${dir}/ticket.md`, HEADING);
  write(w.wt, `${dir}/skeptic-final-1.md`);
  assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN);
});

test('change folders are where specProvider.changeDir puts them', () => {
  const w = world({ config: { specProvider: { kind: 'none', changeDir: './plans/<CHANGE_NAME>/' } } });
  write(w.wt, 'plans/y/ticket.md', HEADING);
  write(w.wt, 'plans/y/workflow-state.md');
  assert.deepStrictEqual(state(recorded(w, DESIGN)), CLEAN);
  write(w.wt, `${CHANGE}/workflow-state.md`);
  assert.deepStrictEqual(state(recorded(w, DESIGN)), [false, `${CHANGE}/workflow-state.md`]);
});

test('without a config that says where, nothing is exempt and the record says why', () => {
  for (const [config, why] of [[null, /concertino\.config\.json cannot be read/],
    [{ specProvider: { changeDir: '<CHANGE_NAME>' } }, /changeDir gives no fixed folder/]]) {
    const w = world({ config });
    assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN, 'nothing to exempt');
    write(w.wt, `${CHANGE}/workflow-state.md`);
    const e = recorded(w, FINAL);
    assert.strictEqual(e.clean, false);
    assert.ok(e.dirty.startsWith(`${CHANGE}/workflow-state.md (no change folder is exempt: `), e.dirty);
    assert.match(e.dirty, why);
  }
});

const gateLine = (w) => judge(log(w), [w.run], GATES.find((g) => g.id === 'final'), { root: w.main, ticket: T });

// Moves every recorded event back, as if time had passed.
const age = (w) => fs.writeFileSync(path.join(w.run, 'events.jsonl'),
  log(w).map((e) => JSON.stringify(Object.assign(e, { t: e.t - 120000 }))).join('\n') + '\n');

test('a report used by an unclean verdict does not count again, however much later', () => {
  const w = world();
  write(w.wt, 'src/a.js', 'fixed\n');
  const first = recorded(w, FINAL);
  git(w.wt, 'checkout', '-q', 'src/a.js');
  age(w);
  assert.deepStrictEqual(state(recorded(w, FINAL, [`ref=${first.ref}`])), CLEAN);
  assert.match(gateLine(w), /^GATE\|final\|fail\|.*already used/);
  write(w.run, 'evidence/new.md', 'a new review\n');
  recorded(w, FINAL, [`ref=${path.join(w.run, 'evidence', 'new.md')}`]);
  assert.match(gateLine(w), /^GATE\|final\|ok\|/);
});

test('the same report under other findings, commit, path or name is the same report', () => {
  const w = world();
  const ref = write(w.run, 'evidence/old.md', 'the old review\n');
  const copy = write(w.run, 'evidence/copy.md', 'the old review\n');
  const other = write(w.run, 'evidence/other.md', 'another review\n');
  const link = path.join(w.run, 'evidence', 'link.md');
  fs.symlinkSync(ref, link);
  const v = (over) => Object.assign({ kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', ref, clean: true }, over);
  const line = (...verdicts) => judge([{ t: 1, kind: 'run.start' }, ...verdicts.map((e, i) => Object.assign({ t: (i + 1) * 100000 }, e))],
    [w.run], GATES.find((g) => g.id === 'final'));
  const unclean = v({ clean: false, dirty: 'src/a.js' });
  for (const over of [{}, { findings: [{ class: 'record' }] }, { head_sha: 'b'.repeat(40) }, { ref: copy }, { ref: link },
    { ref: `${path.dirname(ref)}/./old.md` }]) {
    assert.match(line(unclean, v(over)), /^GATE\|final\|fail\|.*already used/, JSON.stringify(over));
  }
  // An unrecorded verdict and an unclean refusal use up their report too.
  for (const earlier of [v({ clean: undefined }), v({ verdict: 'REFUTE', clean: false })]) {
    assert.match(line(earlier, v({})), /already used/);
  }
  assert.match(line(unclean, v({ ref: other })), /^GATE\|final\|ok\|/, 'a new report');
  assert.match(line(v({}), v({ head_sha: 'b'.repeat(40) })), /^GATE\|final\|ok\|/, 'a clean review used it');
  assert.match(line(v({ gate: 'design', clean: false }), v({})), /^GATE\|final\|ok\|/, 'another gate');
  assert.match(line(unclean, { kind: 'run.start' }, v({})), /^GATE\|final\|fail\|.*already used/, 'a restart');
});

test('the emitter says on stderr that an unclean verdict has to be given again', () => {
  const w = world();
  write(w.wt, 'src/a.js', 'fixed\n');
  assert.match(recorded(w, FINAL).stderr, /not clean \(src\/a\.js\).*run that gate again with a new report/);
  git(w.wt, 'checkout', '-q', 'src/a.js');
  assert.strictEqual(recorded(w, FINAL).stderr, '');
});

test('an uncommitted spec delta counts at every gate after design', () => {
  const w = world();
  write(w.wt, `${CHANGE}/specs/cap/spec.md`, 'edited\n');
  assert.deepStrictEqual(state(recorded(w, DESIGN)), CLEAN);
  for (const who of [EVAL, FINAL, AUDITOR]) {
    assert.deepStrictEqual(state(recorded(w, who)), [false, `${CHANGE}/specs/cap/spec.md`], who.join(' '));
  }
});

test('a hidden file counts, except an absent skip-worktree one', () => {
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    const w = world();
    git(w.wt, 'update-index', flag, 'src/a.js');
    write(w.wt, 'src/a.js', 'hidden\n');
    assert.deepStrictEqual(state(recorded(w, FINAL)), [false, 'src/a.js'], flag);
  }
});

// Marks src/a.js skip-worktree and deletes it, by hand.
function markAndDelete(w) {
  git(w.wt, 'update-index', '--skip-worktree', 'src/a.js');
  fs.rmSync(path.join(w.wt, 'src/a.js'));
}

test('an absent skip-worktree file counts where no sparse checkout leaves it out', () => {
  const plain = world();
  markAndDelete(plain);
  assert.deepStrictEqual(state(recorded(plain, FINAL)), [false, 'src/a.js']);
  // Patterns left behind by a sparse checkout that was switched off.
  const off = world();
  git(off.wt, 'sparse-checkout', 'set', 'openspec');
  git(off.wt, 'sparse-checkout', 'disable');
  markAndDelete(off);
  assert.deepStrictEqual(state(recorded(off, FINAL)), [false, 'src/a.js']);
});

test('a sparse checkout is clean, but not where its patterns keep the file', () => {
  for (const [out, kept] of [[['openspec'], ['src']], [['--no-cone', '/*', '!/src/'], ['--no-cone', '/*']]]) {
    const w = world();
    git(w.wt, 'sparse-checkout', 'set', ...out);
    assert.ok(!fs.existsSync(path.join(w.wt, 'src/a.js')), 'left out');
    assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN, out.join(' '));
    const full = world();
    git(full.wt, 'sparse-checkout', 'set', ...kept);
    markAndDelete(full);
    assert.deepStrictEqual(state(recorded(full, FINAL)), [false, 'src/a.js'], kept.join(' '));
  }
});

test('sparse patterns git cannot be asked about leave the file counting', () => {
  const w = world();
  git(w.wt, 'sparse-checkout', 'set', 'openspec');
  const e = recorded(w, FINAL, [], { extra: silentGit('check-rules') });
  assert.strictEqual(e.clean, false);
  assert.match(e.dirty, /^src\/[ab]\.js$/);
});

test('the run\'s worktree has to be a worktree of the project, on the run\'s branch', () => {
  // Another repository, itself clean.
  const elsewhere = world();
  const foreign = world({ start: false });
  emit(foreign, ['run.start', `ticket=${T}`, `worktree=${elsewhere.wt}`, 'branch=feature/x']);
  assert.match(recorded(foreign, FINAL).dirty, /not a worktree of this project/);
  // Still listed, but the folder now holds a repository of its own.
  const swapped = world();
  fs.rmSync(path.join(swapped.wt, '.git'));
  git(swapped.wt, 'init', '-q', '-b', 'feature/x');
  git(swapped.wt, 'add', '-A');
  git(swapped.wt, 'commit', '-q', '-m', 'own');
  assert.match(recorded(swapped, FINAL, [], { cwd: swapped.main }).dirty, /not a worktree of this project/);
  for (const move of [['checkout', '-q', '-b', 'other'], ['checkout', '-q', '--detach']]) {
    const w = world();
    git(w.wt, ...move);
    assert.match(recorded(w, AUDITOR).dirty, /not on the run's branch feature\/x/, move.join(' '));
  }
});

// Every link to the project holds, but git reads another, clean folder.
test('a worktree whose git config reads another folder is not clean', () => {
  for (const where of ['linked', 'main']) {
    const other = world().wt;
    const w = world({ start: false });
    const worktree = where === 'main' ? w.main : w.wt;
    const branch = where === 'main' ? 'main' : 'feature/x';
    emit(w, ['run.start', `ticket=${T}`, `worktree=${worktree}`, `branch=${branch}`]);
    write(worktree, 'src/a.js', 'not committed\n');
    git(worktree, 'config', 'extensions.worktreeConfig', 'true');
    git(worktree, 'config', '--worktree', 'core.worktree', other);
    const e = recorded(w, AUDITOR, [], { cwd: w.main });
    assert.strictEqual(e.clean, false, where);
    assert.match(e.dirty, /not a worktree of this project/, where);
  }
});

test('a new file that differs only in case from a tracked one is seen', () => {
  const w = world();
  git(w.main, 'config', 'core.ignoreCase', 'true');
  write(w.wt, 'src/A.js', 'not committed\n');
  assert.deepStrictEqual(state(recorded(w, FINAL)), [false, 'src/A.js']);
});

test('what core.ignoreCase brings out of an ignore rule still counts', () => {
  const w = world();
  git(w.main, 'config', 'core.ignoreCase', 'true');
  write(w.main, '.git/info/exclude', '*.tmp\n!KEEP.tmp\n');
  write(w.wt, 'keep.tmp', 'not committed\n');
  assert.deepStrictEqual(state(recorded(w, FINAL)), [false, 'keep.tmp']);
});

// A repository told to compare little, with src/a.js recorded in the index under
// an old mtime. git compares ctime in whole seconds, so a second passes before
// the caller changes anything.
function littleCompared() {
  const w = world();
  const file = path.join(w.wt, 'src/a.js');
  const old = new Date('2001-01-01T00:00:00Z');
  fs.utimesSync(file, old, old);
  git(w.wt, 'status', '--porcelain');
  git(w.main, 'config', 'core.checkStat', 'minimal');
  git(w.main, 'config', 'core.trustctime', 'false');
  execFileSync('sleep', ['1.1']);
  return { w, file, old };
}

test('an edit of the same size under the old mtime is seen', () => {
  const { w, file, old } = littleCompared();
  fs.writeFileSync(file, 'y\n');
  fs.utimesSync(file, old, old);
  assert.deepStrictEqual(state(recorded(w, FINAL)), [false, 'src/a.js']);
});

test('a file whose stat data changed, but not its content, is not a change', () => {
  const { w, file, old } = littleCompared();
  fs.writeFileSync(file, 'x\n');
  fs.chmodSync(file, 0o600);
  fs.chmodSync(file, 0o644);
  fs.utimesSync(file, old, old);
  assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN, 'ctime only');
  fs.utimesSync(file, new Date(), new Date());
  assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN, 'touched');
  // Another file under the same name: a new inode.
  fs.writeFileSync(file + '.new', 'x\n');
  fs.renameSync(file + '.new', file);
  fs.utimesSync(file, old, old);
  assert.deepStrictEqual(state(recorded(w, FINAL)), CLEAN, 'replaced');
});

// A git older than 2.36: `worktree list` knows no -z.
function oldGit() {
  const bin = mkTmpDir('con352-oldgit-');
  const real = execFileSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'git'), '#!/usr/bin/env bash\n'
    + 'case " $* " in *" worktree list "*" -z "*) echo "error: unknown switch \\`z\'" >&2; exit 129 ;; esac\n'
    + `exec ${real} "$@"\n`, { mode: 0o755 });
  return { PATH: `${bin}:${process.env.PATH}` };
}

test('a git without `worktree list -z` still records a clean worktree', () => {
  const w = world();
  const extra = oldGit();
  assert.deepStrictEqual(state(recorded(w, FINAL, [], { extra })), CLEAN);
  write(w.wt, 'src/a.js', 'fixed\n');
  assert.deepStrictEqual(state(recorded(w, FINAL, [], { extra })), [false, 'src/a.js']);
});

test('a path the plain listing cannot carry, or no listing at all, is refused', () => {
  const dir = fs.realpathSync(mkTmpDir('con352-list-'));
  // What the plain form prints for a worktree whose path is `<dir>\nsuffix`.
  const listing = (text) => (cwd, args) => {
    if (args.includes('-z') || text === null) return { status: 129, stdout: '' };
    return { status: 0, stdout: args[0] === 'worktree' ? text : `${dir}\n` };
  };
  assert.strictEqual(ownWorktree(listing(`worktree ${dir}\nHEAD ${'a'.repeat(40)}\n`), dir, dir), dir, 'control');
  assert.strictEqual(ownWorktree(listing(`worktree ${dir}\nsuffix\nHEAD ${'a'.repeat(40)}\n`), dir, dir), null);
  assert.strictEqual(ownWorktree(listing(null), dir, dir), null);
});

test('the repository\'s fsmonitor command is not run', () => {
  const w = world();
  const marker = path.join(w.main, '.concertino', 'ran');
  const hook = write(w.main, '.concertino/fsmonitor.sh', `#!/bin/sh\ntouch ${marker}\n`);
  fs.chmodSync(hook, 0o755);
  git(w.main, 'config', 'core.fsmonitor', hook);
  assert.deepStrictEqual(state(recorded(w, AUDITOR)), CLEAN);
  assert.ok(!fs.existsSync(marker));
});

test('the run\'s worktree is measured, wherever the caller stands', () => {
  const w = world();
  write(w.wt, 'src/a.js', 'fixed\n');
  assert.deepStrictEqual(state(recorded(w, FINAL, [], { cwd: w.main })), [false, 'src/a.js']);
  git(w.wt, 'checkout', '-q', 'src/a.js');
  write(w.main, 'stray.js');
  assert.deepStrictEqual(state(recorded(w, FINAL, [], { cwd: w.main })), CLEAN);
});

test('a caller cannot say what the state was', () => {
  const w = world();
  write(w.wt, 'src/a.js', 'fixed\n');
  for (const who of [EVAL, AUDITOR]) {
    assert.deepStrictEqual(state(recorded(w, who, ['clean=true', 'dirty=nothing'])), [false, 'src/a.js'], who.join(' '));
  }
  git(w.wt, 'checkout', '-q', 'src/a.js');
  assert.deepStrictEqual(state(recorded(w, EVAL, ['clean=false', 'dirty=something'])), CLEAN);
});

// A git that fails without a word for one sub-command.
function silentGit(sub) {
  const bin = mkTmpDir('con352-bin-');
  const real = execFileSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'git'),
    `#!/usr/bin/env bash\nfor a in "$@"; do [ "$a" = ${sub} ] && exit 1; done\nexec ${real} "$@"\n`, { mode: 0o755 });
  return { PATH: `${bin}:${process.env.PATH}` };
}

test('a worktree or git that cannot be read is recorded as not clean', () => {
  for (const sub of ['status', 'ls-files']) {
    const w = world();
    const e = recorded(w, FINAL, [], { extra: silentGit(sub) });
    assert.strictEqual(e.clean, false, sub);
    assert.match(e.dirty, new RegExp(`git ${sub} failed`));
  }
  const gone = world({ worktree: '/nowhere/at/all' });
  for (const who of [FINAL, AUDITOR]) {
    const e = recorded(gone, who);
    assert.strictEqual(e.clean, false);
    assert.match(e.dirty, /worktree is missing/);
  }
  // A folder that is not a worktree would be read as the checkout around it.
  const inside = world({ start: false });
  const stale = path.join(inside.main, '.concertino', 'worktrees', 'stale');
  fs.mkdirSync(stale);
  emit(inside, ['run.start', `ticket=${T}`, `worktree=${stale}`]);
  assert.match(recorded(inside, FINAL).dirty, /not a worktree of this project/);
  const none = world({ start: false });
  assert.match(recorded(none, AUDITOR).dirty, /records no worktree/);
});

test('a measurement that fails never refuses the auditor\'s verdict', () => {
  const scripts = path.join(mkTmpDir('con352-scripts-'), 'scripts');
  fs.cpSync(SCRIPTS, scripts, { recursive: true });
  fs.writeFileSync(path.join(scripts, 'lib', 'verdict-findings.cjs'), 'process.exit(3);\n');
  const w = world({ scripts });
  assert.deepStrictEqual(state(recorded(w, AUDITOR)), [false, 'not measured']);
});

test('the same verdict emitted again once tidied is a repeat, and the gate still refuses', () => {
  const w = world();
  write(w.wt, 'src/a.js', 'fixed\n');
  const first = recorded(w, FINAL);
  git(w.wt, 'checkout', '-q', 'src/a.js');
  const second = recorded(w, FINAL, [`ref=${first.ref}`]);
  assert.deepStrictEqual(state(second), CLEAN);
  const line = judge(log(w), [w.run], GATES.find((g) => g.id === 'final'), { root: w.main, ticket: T });
  assert.match(line, /^GATE\|final\|fail\|.*the review's worktree was not clean \(src\/a\.js\)/);
});
