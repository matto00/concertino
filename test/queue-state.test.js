'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { namedTickets } = require('../lib/queue/state');
const { buildSnapshot } = require('../lib/cli/fleet');
const F = require('./queue-fixture');

const START = { kind: 'run.start' };
const states = (root) => F.show(root).entries.map((e) => [e.ticket, e.state]);

test('a subject names tickets by position only', () => {
  const cases = {
    'CON-45: sync files (CON-22 drift)': ['CON-45'],
    'HEL-1945 Split helio-mcp files over 400 lines (HEL-1944 wave 1) (#1339)': ['HEL-1945'],
    'HEL-1808 Attribute the HEL-1683 regex probe': ['HEL-1808'],
    'HEL-2284 HEL-2266 HEL-2300 GCS and S3 columns agree (#1618)': ['HEL-2284', 'HEL-2266', 'HEL-2300'],
    'CON-1 Description (#185)': ['CON-1'],
    'HEL-1, HEL-2: batch': ['HEL-1', 'HEL-2'],
    'HEL-1 + HEL-2 & HEL-3 and HEL-4 / HEL-5 x': ['HEL-1', 'HEL-2', 'HEL-3', 'HEL-4', 'HEL-5'],
    'fix: CON-3 thing': ['CON-3'],
    'feat(HEL-1, HEL-2): thing': ['HEL-1', 'HEL-2'],
    'fix(ui): tidy (HEL-7, HEL-8) (#12)': ['HEL-7', 'HEL-8'],
    'Merge pull request #9 from me/feature/queue/CON-100': ['CON-100'],
    "Merge branch 'feature/x/con-101'": ['CON-101'],
    'HEL-1/2: shorthand is not expanded': ['HEL-1'],
    'Revert "CON-5 thing"': [],
    'Fix the thing from CON-6 (see CON-7 notes)': [],
    'CON-45-followup: no ticket': [],
    'Close issue (#12)': [],
    'Merge remote-tracking branch \'origin/main\'': [],
  };
  for (const [subject, names] of Object.entries(cases)) assert.deepStrictEqual(namedTickets(subject), names, subject);
});

test('a run starts, escalates and merges with the queue file untouched', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  const before = fs.readFileSync(F.queueFile(root), 'utf8');
  assert.deepStrictEqual(states(root), [['CON-1', 'ready']]);
  F.events(root, 'CON-1', START, { kind: 'phase.enter', phase: 'Execution' });
  assert.match(F.entry(root, 'CON-1').state_why, /^Execution, last event 0m ago$/);
  F.events(root, 'CON-1', { kind: 'escalation.raised', question: 'Which folder?' });
  assert.deepStrictEqual([F.entry(root, 'CON-1').state, F.entry(root, 'CON-1').state_why], ['needs-you', 'Which folder?']);
  F.events(root, 'CON-1', { kind: 'escalation.answered' });
  assert.strictEqual(F.entry(root, 'CON-1').state, 'running');
  F.events(root, 'CON-1', { kind: 'verdict', role: 'skeptic', verdict: 'BLOCKER' });
  assert.strictEqual(F.entry(root, 'CON-1').state_why, 'its last verdict is BLOCKER (skeptic)');
  F.events(root, 'CON-1', { kind: 'run.end', status: 'delivered' });
  assert.strictEqual(F.entry(root, 'CON-1').state, 'landed');
  assert.strictEqual(fs.readFileSync(F.queueFile(root), 'utf8'), before);
});

test('a multi-part question and run directories of either case', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.events(root, 'con-1', START);
  F.events(root, 'CON-1', { kind: 'escalation.raised', sub_questions: JSON.stringify([{ question: 'First?' }, { question: 'Second?' }]) });
  assert.strictEqual(F.show(root).entries.length, 1);
  assert.strictEqual(F.entry(root, 'CON-1').state_why, 'First?');
});

test('a base-branch commit that names the ticket lands it, without a logged end', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2');
  F.add(root, 'CON-22');
  F.events(root, 'CON-1', Object.assign({ t: Date.now() - F.HOUR }, START));
  F.commit(root, 'CON-1, CON-2: batch (CON-22 drift)');
  assert.deepStrictEqual(states(root), [['CON-22', 'ready'], ['CON-1', 'landed'], ['CON-2', 'landed']]);
});

test('only origin/<base> naming it is enough; a run started after that commit is a re-run', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.commit(root, 'CON-1 done', Date.now() - F.HOUR);
  F.git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  F.git(root, ['reset', '-q', '--hard', 'HEAD~1']);
  assert.strictEqual(F.entry(root, 'CON-1').state, 'landed');
  F.events(root, 'CON-1', START);
  assert.strictEqual(F.entry(root, 'CON-1').state, 'running');
});

test('with no base branch, the reads say so and next and add refuse', () => {
  const root = F.project({ repo: false });
  fs.mkdirSync(root + '/.concertino');
  F.writeFile(root, { version: 1, rev: 1, lanes: 2, entries: [{ ticket: 'CON-1', why: 'w' }] });
  assert.match(F.show(root).merge_check_error, /no main branch/);
  assert.match(F.ok(root), /warning: cannot tell which tickets are merged/);
  for (const args of [['next'], ['add', 'CON-2', '--why', 'w']]) {
    const r = F.queue(root, ...args);
    assert.strictEqual(r.status, 1);
    assert.match(r.err, /cannot tell which tickets are merged/);
  }
  F.ok(root, 'drop', 'CON-1', '--why', 'w');
});

test('a hand-dismissed run never means merged; dependents stay waiting', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2', '--after', 'CON-1:same files');
  F.events(root, 'CON-1', START, { kind: 'run.override', status: 'done' });
  assert.deepStrictEqual(states(root), [['CON-1', 'ready'], ['CON-2', 'waiting']]);
  assert.match(F.entry(root, 'CON-1').state_why, /last run dismissed by hand/);
  assert.strictEqual(F.entry(root, 'CON-2').state_why, 'after CON-1: same files');
  // A later start revives the run.
  F.events(root, 'CON-1', { t: Date.now() + 1000, kind: 'run.start' });
  assert.strictEqual(F.entry(root, 'CON-1').state, 'running');
});

test('a failed run reads ready and says how it ended; gate results alone are no run', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2');
  F.events(root, 'CON-1', START, { kind: 'run.end', status: 'failed' });
  F.events(root, 'CON-2', { kind: 'gate.result', gate: 'test', status: 'pass' });
  assert.match(F.entry(root, 'CON-1').state_why, /last run ended failed/);
  assert.deepStrictEqual(states(root), [['CON-1', 'ready'], ['CON-2', 'ready']]);
});

test('silent runs, running or needs-you, do not count as busy and say so', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2');
  F.add(root, 'CON-3');
  F.ok(root, 'plan', '--lanes', '1');
  const old = Date.now() - 13 * F.HOUR;
  F.events(root, 'CON-1', { t: old, kind: 'run.start' });
  F.events(root, 'CON-2', { t: old, kind: 'run.start' }, { t: old, kind: 'escalation.raised', question: 'Q?' });
  F.events(root, 'CON-8', { t: old, kind: 'run.start' });
  F.events(root, 'CON-9', { t: old, kind: 'run.start' }, { t: old, kind: 'escalation.raised', question: 'Q?' });
  const now = F.show(root);
  assert.strictEqual(now.busy, 0);
  assert.deepStrictEqual(now.entries.map((e) => [e.ticket, e.state, e.queued]),
    [['CON-1', 'running', true], ['CON-2', 'needs-you', true], ['CON-8', 'running', false], ['CON-9', 'needs-you', false], ['CON-3', 'ready', true]]);
  for (const e of now.entries.slice(0, 4)) assert.match(e.state_why, /no activity for 13 h, not counted as a busy lane; if the run is dead/);
  assert.match(F.ok(root), /running +CON-8 .*no activity for 13 h/);
  assert.strictEqual(JSON.parse(F.ok(root, 'next', '--json')).ticket, 'CON-3');
  F.events(root, 'CON-1', { kind: 'run.end', status: 'abandoned-stale' });
  assert.strictEqual(F.entry(root, 'CON-1').state, 'ready');
});

test('an old open question never disappears, queued or not', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  const old = Date.now() - 90 * 24 * F.HOUR;
  F.events(root, 'CON-1', { t: old, kind: 'run.start' }, { t: old, kind: 'escalation.raised', question: 'Which one?' });
  // One with a start and one whose log holds only the question.
  F.events(root, 'CON-2', { t: old, kind: 'run.start' }, { t: old, kind: 'escalation.raised', question: 'Keep it?' });
  F.events(root, 'CON-3', { t: old, kind: 'escalation.raised', question: 'Ship it?' });
  const listed = F.show(root).entries;
  assert.deepStrictEqual(listed.map((e) => [e.ticket, e.state, e.queued]),
    [['CON-1', 'needs-you', true], ['CON-2', 'needs-you', false], ['CON-3', 'needs-you', false]]);
  assert.deepStrictEqual(listed.map((e) => e.state_why.split(', not counted')[0]),
    ['Which one?; no activity for 90 d', 'Keep it?; no activity for 90 d', 'Ship it?; no activity for 90 d']);
  for (const id of ['CON-1', 'CON-2', 'CON-3']) assert.match(F.ok(root), new RegExp('needs you +' + id));
});

test('unqueued live runs are listed and count; landed ones and unknown ids do not break anything', () => {
  const root = F.project();
  F.events(root, 'STACK-3', START);
  F.events(root, 'CON-7', START);
  F.commit(root, 'CON-7 merged', Date.now() + 2000);
  F.events(root, 'weird dir', { kind: 'gate.result' });
  const now = F.show(root);
  assert.deepStrictEqual(now.entries.map((e) => [e.ticket, e.state, e.queued, e.position]), [['STACK-3', 'running', false, null]]);
  assert.strictEqual(now.busy, 1);
});

test('landed entries show for a day, then are removed by the next write', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2');
  F.events(root, 'CON-1', { t: Date.now() - 25 * F.HOUR, kind: 'run.end', status: 'delivered' });
  assert.deepStrictEqual(states(root), [['CON-2', 'ready']]);
  assert.strictEqual(F.readFile(root).entries.length, 2);
  F.ok(root, 'plan', '--lanes', '3');
  assert.deepStrictEqual(F.readFile(root).entries.map((e) => e.ticket), ['CON-2']);
  assert.match(fs.readFileSync(F.queueFile(root).replace('queue.json', 'queue-log.jsonl'), 'utf8'), /"remove-landed","ticket":"CON-1"/);
});

test('fleet --json carries the queue, and an unreadable queue as queue.error', async () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.events(root, 'CON-5', START);
  const snapshot = await buildSnapshot(root, {});
  assert.deepStrictEqual(snapshot.queue, F.show(root));
  F.writeFile(root, '{');
  const broken = await buildSnapshot(root, {});
  assert.match(broken.queue.error, /cannot read the queue file/);
  assert.ok(!('entries' in broken.queue));
  assert.deepStrictEqual(broken.runs.map((r) => r.ticket), ['CON-5']);
});

test('a queued row without a title gets the ticket document\'s, and the file is not written', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  F.add(root, 'CON-2', '--title', 'Kept');
  for (const id of ['CON-1', 'CON-2']) {
    const dir = path.join(root, '.concertino', 'runs', id, 'evidence');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ticket.md'), '# ' + id + ': From the document\n\nBody.\n');
  }
  const before = fs.readFileSync(F.queueFile(root), 'utf8');
  const titles = F.show(root).entries.map((e) => e.title);
  assert.deepStrictEqual(titles, [F.entry(root, 'CON-1').title, 'Kept']);
  assert.match(titles[0], /From the document$/);
  assert.strictEqual(fs.readFileSync(F.queueFile(root), 'utf8'), before);
});

test('text output lists state, ticket, title and reason, without control bytes', () => {
  const root = F.project();
  F.add(root, 'CON-1', '--title', 'First \u001b[31mthing', '--hold', 'needs a login', '--hold-for', 'owner');
  F.ok(root, 'plan', '--note', 'night');
  const out = F.ok(root);
  assert.match(out, /0 of 2 lanes busy · night/);
  assert.match(out, /^1 {3}held +CON-1 +First +\[31mthing +for owner: needs a login$/m);
  assert.ok(!out.includes('\u001b'));
});
