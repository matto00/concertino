'use strict';
// CON-153: the merge auditor's report leaves no stray file behind. The report
// path and the persist flags are read from core/roles/auditor.md, then run with
// the real persist-evidence.sh and emit-event.sh against a linked worktree
// whose change is already archived.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');

const SCRIPTS = path.join(__dirname, '..', 'core', 'scripts');
const ROLE = fs.readFileSync(path.join(__dirname, '..', 'core', 'roles', 'auditor.md'), 'utf8');
const T = 'CON-7';

const env = () => {
  const e = { ...process.env, CONCERTINO_NO_PROJECT_ENV: '1' };
  for (const name of ['CONCERTINO_ROLE', 'CONCERTINO_PROJECT', 'CLAUDE_CODE_SESSION_ID', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) {
    delete e[name];
  }
  return e;
};

function write(root, file, text) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
}

const git = (cwd, ...args) => execFileSync('git',
  ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: env() }).trim();

function script(cwd, name, args) {
  const r = spawnSync('bash', [path.join(SCRIPTS, name), ...args], { cwd, env: env(), encoding: 'utf8' });
  assert.strictEqual(r.status, 0, `${name}: ${r.stderr}`);
  return r.stdout.trim();
}

// A main checkout with one linked worktree whose change for T is archived.
function world() {
  const main = fs.realpathSync(mkTmpDir('con153-'));
  git(main, 'init', '-q', '-b', 'main');
  write(main, '.gitignore', '.concertino/cache/\n.concertino/runs/\n.concertino/worktrees/\n');
  write(main, 'concertino.config.json', JSON.stringify({ specProvider: { kind: 'openspec' } }));
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  const wt = path.join(main, '.concertino', 'worktrees', 'x');
  git(main, 'worktree', 'add', '-q', '-b', 'feature/x', wt);
  write(wt, 'openspec/changes/archive/2027-01-01-x/ticket.md', `# ${T}: a change\n`);
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', 'archived change');
  script(wt, 'emit-event.sh', ['run.start', `ticket=${T}`, `worktree=${wt}`, 'branch=feature/x']);
  return { main, wt };
}

// What "Step 1: Write report" tells the auditor to do for a single PR.
function instructions() {
  const step = ROLE.split('### Step 1: Write report')[1].split('### Step 2: Return')[0];
  const persist = /persist-evidence\.sh "\$TICKET_ID" "([^"]+)"(.*)$/m.exec(step);
  assert.ok(persist, 'Step 1 has a persist call');
  const [, source, rest] = persist;
  assert.ok(step.replace(/\s+/g, ' ').includes(`\`${source}\``), `Step 1 says to write the file it persists: ${source}`);
  return { step, source, flags: rest.split(/\s+/).filter(Boolean) };
}

const status = (wt) => git(wt, 'status', '--porcelain', '--untracked-files=all');

function audit({ main, wt }, { source, flags }, stamp, body) {
  const report = source.replace('WORKTREE_PATH', wt).replace('<change-dir>', 'openspec/changes/x').replace('<stamp>', stamp);
  write('/', report, body);
  const ref = script(wt, 'persist-evidence.sh', [T, report, ...flags]).replace(/^READY ref=/, '');
  script(wt, 'emit-event.sh', ['verdict', `ticket=${T}`, 'role=auditor', 'verdict=MERGE', `ref=${ref}`, 'category=mechanical']);
  const verdict = fs.readFileSync(path.join(main, '.concertino', 'runs', T, 'events.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.kind === 'verdict').pop();
  return { ref, verdict };
}

test('two audits of an archived change leave the worktree clean and keep both reports', () => {
  const w = world();
  const how = instructions();
  assert.strictEqual(status(w.wt), '');

  const first = audit(w, how, '20270101T000000Z', 'first audit\n');
  const second = audit(w, how, '20270101T000100Z', 'second audit\n');

  assert.strictEqual(status(w.wt), '');
  for (const { ref, verdict } of [first, second]) {
    assert.strictEqual(verdict.clean, true, `dirty: ${verdict.dirty}`);
    assert.strictEqual(verdict.ref, ref);
    assert.ok(ref.startsWith(path.join(w.main, '.concertino', 'runs', T, 'evidence') + path.sep), ref);
  }
  assert.notStrictEqual(first.ref, second.ref);
  assert.strictEqual(fs.readFileSync(first.ref, 'utf8'), 'first audit\n');
  assert.strictEqual(fs.readFileSync(second.ref, 'utf8'), 'second audit\n');
});

test('the report name takes a UTC time stamp and is never overwritten', () => {
  const { step, source, flags } = instructions();
  assert.match(source, /<stamp>/);
  assert.ok(flags.includes('--no-clobber'), flags.join(' '));
  const format = /`date -u \+([%A-Za-z]+)`/.exec(step);
  assert.ok(format, 'Step 1 says how to make the stamp');
  assert.match(execFileSync('date', ['-u', `+${format[1]}`], { encoding: 'utf8' }).trim(), /^\d{8}T\d{6}Z$/);
});
