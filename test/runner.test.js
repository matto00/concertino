'use strict';
// CON-362: test/run.js, the runner behind `npm test`. Each case writes its own
// fixture test files into a scratch root and runs the runner on it.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { jobCount } = require('./run');

const RUNNER = path.join(__dirname, 'run.js');

function world(files) {
  const root = mkTmpDir('concertino-runner-');
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(root, 'test', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
  return root;
}

function cleanEnv(extra) {
  const env = { ...process.env };
  delete env.TEST_JOBS;
  delete env.TEST_TIMEOUT_SEC;
  return { ...env, TEST_JOBS: '2', ...extra };
}

// The command line: the runner as it ships, pointed at `root`.
function cli(root, args = [], env = {}) {
  const r = spawnSync(process.execPath, [RUNNER, '--root', root, ...args],
    { cwd: root, env: cleanEnv(env), encoding: 'utf8', timeout: 60000 });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

// main() with this case's own lists and grace period.
function viaMain(root, options, env = {}, argv = []) {
  const script = `require(${JSON.stringify(RUNNER)}).main(${JSON.stringify(argv)}, ${JSON.stringify({ root, ...options })});`;
  const r = spawnSync(process.execPath, ['-e', script],
    { cwd: root, env: cleanEnv(env), encoding: 'utf8', timeout: 60000 });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

const read = (root, name) => fs.readFileSync(path.join(root, name), 'utf8');
const exists = (root, name) => fs.existsSync(path.join(root, name));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Waits up to 20s for the other file, so it passes only if both run at once.
const meets = (mine, theirs) => `touch ${mine}
for _ in $(seq 200); do [ -e ${theirs} ] && exit 0; sleep 0.1; done
exit 1
`;

test('finds *.test.sh and *.test.js under test/, at any depth, and nothing else', () => {
  const root = world({
    'a.test.js': '', 'scripts/b.test.sh': '', 'deep/er/c.test.sh': '',
    'scripts/lib/helper.sh': 'exit 1\n', 'support/stub.js': '', 'x.test.ts': '',
  });
  const r = cli(root, ['--list']);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.out.trim().split('\n'),
    ['test/a.test.js', 'test/deep/er/c.test.sh', 'test/scripts/b.test.sh']);
});

test('nothing to run, a missing file and an unknown option fail and say which', () => {
  const none = cli(world({ 'readme.md': '' }));
  assert.equal(none.status, 2);
  assert.match(none.err, /no test file found/);
  const root = world({ 'a.test.sh': 'exit 0\n' });
  const missing = cli(root, ['test/gone.test.sh']);
  assert.equal(missing.status, 2);
  assert.match(missing.err, /no such test file: test\/gone\.test\.sh/);
  assert.equal(cli(root, ['--only']).status, 2);
});

test('a file named on the command line is the only one that runs', () => {
  const root = world({ 'a.test.sh': 'touch ran-a\n', 'b.test.sh': 'touch ran-b\n' });
  const r = cli(root, ['test/a.test.sh']);
  assert.equal(r.status, 0, r.out + r.err);
  assert.deepEqual([exists(root, 'ran-a'), exists(root, 'ran-b')], [true, false]);
});

test('a left-out file is not run and its reason is shown; a list naming a missing file fails', () => {
  const root = world({ 'a.test.sh': 'exit 0\n', 'b.test.sh': 'touch ran-b\n' });
  const r = viaMain(root, { leftOut: { 'test/b.test.sh': 'needs a GPU' }, alone: {} });
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /left out: test\/b\.test\.sh \(needs a GPU\)/);
  assert.equal(exists(root, 'ran-b'), false);
  for (const lists of [{ leftOut: { 'test/gone.test.sh': 'x' }, alone: {} },
    { leftOut: {}, alone: { 'test/gone.test.sh': 'x' } }]) {
    const bad = viaMain(root, lists);
    assert.equal(bad.status, 2);
    assert.match(bad.err, /names a file that does not exist: test\/gone\.test\.sh/);
  }
});

const listed = (r) => { assert.equal(r.status, 0, r.err); return r.out.trim().split('\n'); };

test('--shard puts every file in exactly one part, ALONE files included, and only that part runs', () => {
  const names = ['a', 'b', 'c', 'd', 'e'];
  const root = world(Object.fromEntries(names.map((n) => [`${n}.test.sh`, `touch ran-${n}\n`])));
  const all = listed(cli(root, ['--list']));
  const parts = [1, 2, 3].map((i) => listed(cli(root, ['--list', '--shard', `${i}/3`])));
  assert.deepEqual(parts.flat().sort(), all);
  assert.deepEqual(parts, [1, 2, 3].map((i) => listed(cli(root, ['--list', '--shard', `${i}/3`]))));

  const r = viaMain(root, { leftOut: {}, alone: { 'test/b.test.sh': 'why' } }, {}, ['--shard', '2/3']);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /2 files in shard 2\/3, .* 1 alone afterwards/);
  assert.deepEqual(names.filter((n) => exists(root, `ran-${n}`)), ['b', 'e']);
});

test('a bad --shard value and an empty part fail', () => {
  const root = world({ 'a.test.sh': 'exit 0\n' });
  for (const value of ['0/2', '3/2', '1', '1/0', 'a/b', '1/2/3']) {
    const r = cli(root, ['--shard', value]);
    assert.equal(r.status, 2, value);
    assert.match(r.err, /--shard needs i\/n/);
  }
  assert.equal(cli(root, ['--shard']).status, 2);
  const empty = cli(root, ['--shard', '2/2']);
  assert.equal(empty.status, 2);
  assert.match(empty.err, /shard 2\/2 has no test file/);
});

// The workflow is read as text: the project has no YAML parser.
const WORKFLOW = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pr-ci.yml'), 'utf8');

test('pr-ci.yml runs every part for each version, and each required check needs all of its own', () => {
  const jobs = Object.fromEntries(WORKFLOW.split(/^jobs:\n/m)[1].split(/^ {2}(?=[\w-]+:\n)/m)
    .filter((block) => /^[\w-]+:\n/.test(block))
    .map((block) => [block.slice(0, block.indexOf(':')), block.replace(/^\s*#.*\n/gm, '')]));
  assert.deepEqual(Object.keys(jobs), ['part-16', 'part-22', 'test-16', 'test-22']);

  const shards = [...WORKFLOW.matchAll(/^\s*shard: \[(.*)\]$/gm)];
  assert.equal(shards.length, 1, 'one matrix, shared by both part jobs');
  const n = shards[0][1].split(',').length;
  assert.deepEqual(shards[0][1].split(',').map(Number), Array.from({ length: n }, (_, i) => i + 1));
  assert.deepEqual([...WORKFLOW.matchAll(/^\s*run: npm test(.*)$/gm)].map((m) => m[1]),
    [` -- --shard \${{ matrix.shard }}/${n}`]);
  assert.match(jobs['part-16'], /strategy: &parts[\s\S]*fail-fast: false[\s\S]*shard: \[[\s\S]*steps: &steps/);
  assert.match(jobs['part-22'], /strategy: \*parts\n[\s\S]*steps: \*steps\n/);

  for (const v of [16, 22]) {
    assert.match(jobs[`part-${v}`], new RegExp(`NODE_VERSION: ${v}\n`));
    const check = jobs[`test-${v}`];
    assert.match(check, new RegExp(`name: test \\(${v}\\)\n`));
    assert.match(check, new RegExp(`needs: part-${v}\n`));
    assert.match(check, /if: always\(\)\n/);
    assert.match(check, new RegExp(`RESULT: \\$\\{\\{ needs\\.part-${v}\\.result \\}\\}\n`));
    assert.match(check, /\[ "\$RESULT" = success \]/);
  }
});

test('the parts of this repository together are the whole suite', () => {
  const n = Number(WORKFLOW.match(/matrix\.shard \}\}\/(\d+)/)[1]);
  const list = (args) => execFileSync(process.execPath, [RUNNER, '--list', ...args],
    { env: cleanEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
  const parts = Array.from({ length: n }, (_, i) => list(['--shard', `${i + 1}/${n}`]));
  assert.deepEqual(parts.flat().sort(), list([]));
});

test('the default job count follows the cores, is at most 4 and leaves one free outside CI', () => {
  const jobs = (env, cores, machine) => jobCount(env, { cores, source: 'x' }, machine).jobs;
  assert.equal(jobs({}, 3, 12), 3);
  assert.equal(jobs({}, 12, 12), 4);
  assert.equal(jobs({}, 4, 4), 3);
  assert.equal(jobs({ CI: 'true' }, 4, 4), 4);
  assert.equal(jobs({}, 1, 1), 1);
  assert.equal(jobs({ TEST_JOBS: '9' }, 2, 2), 9);
  for (const value of ['0', '-1', 'two', '', '1.5']) {
    assert.throws(() => jobCount({ TEST_JOBS: value }), /TEST_JOBS must be a positive integer/);
  }
});

const taskset = spawnSync('taskset', ['-pc', String(process.pid)], { encoding: 'utf8' });

test('under taskset with one core it runs one file at a time', { skip: taskset.status !== 0 && 'no taskset' }, () => {
  const cpu = taskset.stdout.trim().split(' ').pop().split(/[,-]/)[0];
  const root = world({ 'a.test.sh': 'exit 0\n' });
  const env = cleanEnv({ CI: 'true' });
  delete env.TEST_JOBS;
  const out = execFileSync('taskset', ['-c', cpu, process.execPath, RUNNER, '--root', root], { env, encoding: 'utf8' });
  assert.match(out, /1 files, 1 at a time \(1 cores from /);
});

test('runs TEST_JOBS files at a time and no more', () => {
  // Each file notes how many are running while it is.
  const body = 'touch "run.$$"; sleep 1; ls run.* | wc -l >> seen; rm "run.$$"\n';
  const root = world({
    'a.test.sh': meets('a-up', 'b-up'), 'b.test.sh': meets('b-up', 'a-up'),
    'c.test.sh': body, 'd.test.sh': body, 'e.test.sh': body, 'f.test.sh': body,
  });
  const r = cli(root);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /6 files, 2 at a time \(TEST_JOBS\)/);
  const seen = read(root, 'seen').trim().split('\n').map(Number);
  assert.equal(seen.length, 4);
  assert.ok(Math.max(...seen) <= 2, `seen ${seen}`);
});

test('a file in ALONE runs after the others have ended, by itself', () => {
  const root = world({
    'a.test.sh': 'sleep 1; touch a-done\n', 'b.test.sh': 'sleep 1; touch b-done\n',
    'c.test.sh': '[ -e a-done ] && [ -e b-done ]\n',
  });
  const r = viaMain(root, { leftOut: {}, alone: { 'test/c.test.sh': 'why' } }, { TEST_JOBS: '3' });
  assert.equal(r.status, 0, r.out + r.err);
});

test('a failing and a crashing file fail the run, the others still run, output sits under each name', () => {
  const root = world({
    'a.test.sh': 'echo from-a; echo err-from-a >&2; exit 3\n',
    'b.test.sh': 'echo from-b; kill -KILL $$\n',
    'c.test.js': "require('node:test').test('bad', () => { throw new Error('boom-from-c'); });\n",
    'd.test.sh': 'echo from-d; printf no-newline\n',
  });
  const r = cli(root, [], { TEST_JOBS: '1' });
  assert.equal(r.status, 1, r.out + r.err);
  const block = (name) => r.out.split('\n=== ').find((b) => b.startsWith(`test/${name}:`));
  assert.match(block('a.test.sh'), /FAILED \(exit 3\).*\nfrom-a\nerr-from-a\n/);
  assert.match(block('b.test.sh'), /FAILED \(killed by SIGKILL\).*\nfrom-b\n/);
  assert.match(block('c.test.js'), /FAILED \(exit 1\)[\s\S]*boom-from-c/);
  assert.match(block('d.test.sh'), /passed in .*\nfrom-d\nno-newline\n/);
  assert.match(r.out, /1 of 4 files passed, 3 failed, 0 not run/);
  assert.match(r.out, / {2}FAILED test\/a\.test\.sh: exit 3 \(/);
});

test('a file that cannot be started fails the run', () => {
  const root = world({ 'a.test.sh': 'exit 0\n' });
  const r = cli(root, [], { PATH: mkTmpDir('concertino-runner-nopath-') });
  assert.equal(r.status, 1, r.out + r.err);
  assert.match(r.out, /FAILED test\/a\.test\.sh: could not be started: .*ENOENT/);
});

test('a hung file gets SIGTERM, its EXIT trap runs, and it is reported as timed out', () => {
  const root = world({ 'a.test.sh': "trap 'echo ran > trapped' EXIT\necho before-hang\nsleep 60\n" });
  const r = cli(root, [], { TEST_TIMEOUT_SEC: '2' });
  assert.equal(r.status, 1, r.out + r.err);
  assert.match(r.out, /FAILED \(timed out after 2s\).*\nbefore-hang\n/);
  assert.equal(read(root, 'trapped'), 'ran\n');
});

test('a file that ignores SIGTERM is killed after the grace period', () => {
  const root = world({ 'a.test.sh': "trap '' TERM\necho $$ > pid\nsleep 60\n" });
  const r = viaMain(root, { leftOut: {}, alone: {}, graceSec: 1 }, { TEST_TIMEOUT_SEC: '1' });
  assert.equal(r.status, 1, r.out + r.err);
  assert.match(r.out, /timed out after 1s/);
  assert.equal(alive(Number(read(root, 'pid'))), false);
});

test('processes a passing file leaves behind are stopped and noted', () => {
  const root = world({ 'a.test.sh': 'sleep 60 & echo $! > pid\n' });
  const r = cli(root);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /note: test\/a\.test\.sh left processes running/);
  assert.equal(alive(Number(read(root, 'pid'))), false);
});

for (const [signal, status] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`${signal} stops the jobs, their EXIT traps run, nothing new starts`, async () => {
    const root = world({
      'a.test.sh': "trap 'sleep 0.3; echo ran > trapped' EXIT\necho $$ > pid\ntouch ready\nsleep 60\n",
      'b.test.sh': 'touch ran-b\n',
    });
    const child = spawn(process.execPath, [RUNNER, '--root', root],
      { cwd: root, env: cleanEnv({ TEST_JOBS: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const closed = new Promise((resolve) => child.on('close', resolve));
    for (let i = 0; i < 200 && !exists(root, 'ready'); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(exists(root, 'ready'), out);
    child.kill(signal);
    assert.equal(await closed, status, out);
    assert.equal(read(root, 'trapped'), 'ran\n');
    assert.equal(alive(Number(read(root, 'pid'))), false);
    assert.equal(exists(root, 'ran-b'), false);
    assert.match(out, new RegExp(`stopped: the runner got ${signal}`));
    assert.match(out, /NOT RUN test\/b\.test\.sh/);
  });
}
