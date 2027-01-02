'use strict';
// CON-308: on a GitHub project `#12`, `12`, `GH-12` and `gh-12` are the one
// ticket GH-12, and another tracker's id is not an issue number. Linear and local
// projects read every id as before: the values pinned for them below are what
// main did at 53434824.
//
// Each project is a real `concertino sync` render. gh is test/support/stub-gh.sh;
// nothing reaches a tracker.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const REPO = path.resolve(__dirname, '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const GH_STUB = path.join(__dirname, 'support', 'stub-gh.sh');
const ROLE_SENTENCE = /spell this ticket `GH-<n>`/;

const scratch = fs.realpathSync(mkTmpDir('con308-'));
const stubBin = path.join(scratch, 'bin');
const ghDir = path.join(scratch, 'gh');
fs.mkdirSync(stubBin);
fs.mkdirSync(ghDir);
fs.copyFileSync(GH_STUB, path.join(stubBin, 'gh'));
fs.chmodSync(path.join(stubBin, 'gh'), 0o755);
fs.writeFileSync(path.join(ghDir, 'out'), JSON.stringify({ number: 12, labels: [], body: 'Do a thing.' }));

const ENV = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GIT_|CONCERTINO_)/.test(k) && k !== 'LINEAR_API_KEY') ENV[k] = v;
ENV.PATH = stubBin + path.delimiter + ENV.PATH;
ENV.CON295_GH_DIR = ghDir;
ENV.NO_COLOR = '1';

const ghCalls = () => (fs.existsSync(path.join(ghDir, 'log')) ? fs.readFileSync(path.join(ghDir, 'log'), 'utf8') : '');
const forgetGhCalls = () => fs.rmSync(path.join(ghDir, 'log'), { force: true });

function sh(cwd, cmd, args, input) {
  const r = spawnSync(cmd, args, { cwd, env: ENV, encoding: 'utf8', input, timeout: 120000 });
  return { status: r.status, out: r.stdout || '', err: r.stderr || '', text: (r.stdout || '') + (r.stderr || '') };
}
function ok(r, what) {
  assert.equal(r.status, 0, what + ': ' + r.text);
  return r;
}
const git = (dir, ...args) => ok(sh(dir, 'git', ['-c', 'user.email=t@t.test', '-c', 'user.name=t', ...args]), 'git ' + args.join(' '));

const rendered = {};
// A fresh copy of a rendered, committed project of one provider kind. The
// scripts are tracked and .concertino.env is not, as in a project that tracks them.
function project(kind, opts = {}) {
  if (!rendered[kind]) {
    const dir = path.join(scratch, 'rendered-' + kind);
    fs.mkdirSync(dir);
    const config = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'examples', 'generic.json'), 'utf8'));
    delete config.$schema;
    config.ticketProvider = { kind };
    config.worktree.envFiles = [];
    config.worktree.hooks = [];
    // A server that never answers, so start-servers.sh fails at once and records it.
    config.devServers = { frontend: { cwd: '.', start: 'true', health: 'http://127.0.0.1:9/', timeoutSec: 1 } };
    fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(config));
    git(dir, 'init', '-q', '-b', 'main');
    ok(sh(dir, process.execPath, [BIN, 'sync', '--config=' + path.join(dir, 'concertino.config.json'), '--out=' + dir]), 'sync');
    fs.appendFileSync(path.join(dir, '.gitignore'), '\nscripts/concertino/.concertino.env\n.concertino/runs/\n.concertino/worktrees/\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'init');
    rendered[kind] = dir;
  }
  const dir = fs.realpathSync(mkTmpDir('con308-p-'));
  fs.cpSync(rendered[kind], dir, { recursive: true });
  if (opts.policy) {
    const rel = 'scripts/concertino/follow-up-policy.json';
    fs.writeFileSync(path.join(dir, rel), JSON.stringify({
      generatedBy: 'concertino sync', kind, followUpLabel: 'Follow-up', parkedLabel: 'parked',
      parkPriorities: ['none', 'low'], neverParkLabels: ['Bug'],
    }));
    git(dir, 'add', rel);
    git(dir, 'commit', '-qm', 'policy');
  }
  return dir;
}

const S = (p, name) => path.join(p, 'scripts', 'concertino', name);
const script = (p, name, ...args) => (name.endsWith('.cjs') ? sh(p, process.execPath, [S(p, name), ...args]) : sh(p, S(p, name), args));
const cli = (p, ...args) => sh(p, process.execPath, [BIN, ...args]);
const runs = (p) => {
  const dir = path.join(p, '.concertino', 'runs');
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
};
const events = (p, ticket) => fs.readFileSync(path.join(p, '.concertino', 'runs', ticket, 'events.jsonl'), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l));
const emit = (p, ticket, extra = []) => script(p, 'emit-event.sh', 'run.note', 'ticket=' + ticket, ...extra);
const ready = (out, key) => (new RegExp('^READY ' + key + '=(.*)$', 'm').exec(out) || [])[1];
const setup = (p, id, branch = 'b/GH-12') => script(p, 'setup-worktree.sh', id, branch);
const ports = (r) => [ready(r.out, 'dev_port'), ready(r.out, 'backend_port')];
const worktrees = (p) => git(p, 'worktree', 'list', '--porcelain').out.split('\n').filter((l) => l.startsWith('worktree ')).length;

const GH_FORMS = ['#12', '12', 'GH-12', 'gh-12', 'Gh-12'];

test('the function: which forms name an issue, and what each kind makes of them', () => {
  const { issueNumber, canonicalTicketId } = require('../core/scripts/lib/ticket-id.cjs');
  for (const id of GH_FORMS) {
    assert.equal(issueNumber(id), '12', id);
    assert.equal(canonicalTicketId(id, 'github'), 'GH-12', id);
    for (const kind of ['linear', 'local', 'manual', null]) assert.equal(canonicalTicketId(id, kind), id, kind + ' ' + id);
  }
  for (const id of ['HEL-12', 'STACK-12', '#012', 'GH-012', '#0', 'GH12', '#GH-12', ' #12', '#12 ', '12\n', '', 'GH-', '#12a']) {
    assert.equal(issueNumber(id), null, JSON.stringify(id));
    assert.equal(canonicalTicketId(id, 'github'), id, JSON.stringify(id));
  }
});

test('render: only a GitHub project gets the kind line and the spelling sentence', () => {
  for (const kind of ['github', 'linear', 'local']) {
    const p = project(kind);
    const envFile = fs.readFileSync(S(p, '.concertino.env'), 'utf8');
    const role = fs.readFileSync(path.join(p, '.claude', 'agents', 'concertino-orchestrator.md'), 'utf8');
    assert.equal(/^CONCERTINO_TICKET_KIND='github'$/m.test(envFile), kind === 'github', kind);
    assert.equal(envFile.includes('CONCERTINO_TICKET_KIND'), kind === 'github', kind);
    assert.equal(ROLE_SENTENCE.test(role), kind === 'github', kind);
  }
});

test('GitHub: setup takes #12, and every form is one run with the ports of GH-12', () => {
  const p = project('github');
  const first = ok(setup(p, '#12'), 'setup #12');
  assert.deepEqual(ports(first), ['3049', '4049']);
  assert.deepEqual(runs(p), ['GH-12']);
  for (const id of GH_FORMS) assert.deepEqual(ports(ok(setup(p, id), 'setup ' + id)), ['3049', '4049'], id);
  assert.equal(worktrees(p), 2);
  assert.deepEqual(runs(p), ['GH-12']);
  const starts = events(p, 'GH-12').filter((e) => e.kind === 'run.start');
  assert.equal(starts.length, GH_FORMS.length + 1);
  assert.deepEqual([...new Set(starts.map((e) => e.ticket))], ['GH-12']);
});

test('GitHub: a run set up under GH-12 before the change keeps working', () => {
  const p = project('github');
  // Without the kind line the scripts read ids as they did before.
  const envFile = fs.readFileSync(S(p, '.concertino.env'), 'utf8');
  fs.writeFileSync(S(p, '.concertino.env'), envFile.replace(/^CONCERTINO_TICKET_KIND=.*\n/m, ''));
  const before = ok(setup(p, 'GH-12'), 'setup before');
  fs.writeFileSync(S(p, '.concertino.env'), envFile);
  for (const id of ['GH-12', '#12']) {
    const after = ok(setup(p, id), 'setup ' + id);
    assert.deepEqual(ports(after), ports(before), id);
    assert.equal(ready(after.out, 'worktree'), ready(before.out, 'worktree'), id);
  }
  assert.equal(worktrees(p), 2);
  assert.deepEqual(runs(p), ['GH-12']);
});

test('GitHub: setup, dispatch and check with a follow-up policy', () => {
  const p = project('github', { policy: true });
  for (const id of GH_FORMS) {
    forgetGhCalls();
    ok(script(p, 'follow-up-policy.cjs', 'dispatch', id), 'dispatch ' + id);
    assert.match(ghCalls(), /ARGS=issue view 12 /, id);
  }
  ok(setup(p, '#12'), 'setup #12');
  assert.deepEqual(runs(p), ['GH-12']);
  fs.writeFileSync(path.join(ghDir, 'out'), JSON.stringify({ number: 12, labels: [{ name: 'Follow-up' }], body: '' }));
  try {
    for (const id of ['#12', '12']) ok(script(p, 'follow-up-policy.cjs', 'check', id, 'priority=high'), 'check ' + id);
  } finally {
    fs.writeFileSync(path.join(ghDir, 'out'), JSON.stringify({ number: 12, labels: [], body: 'Do a thing.' }));
  }
});

test('GitHub: another tracker\'s id is refused, not read as issue 12', () => {
  for (const policy of [false, true]) {
    const p = project('github', { policy });
    for (const id of ['HEL-12', 'GH-012']) {
      forgetGhCalls();
      const r = setup(p, id, 'b/' + id);
      assert.notEqual(r.status, 0, id + ': ' + r.text);
      assert.match(r.err, /^FAIL .*GitHub/m);
      assert.equal(ghCalls(), '', id);
    }
    assert.equal(worktrees(p), 1);
    assert.deepEqual(runs(p), []);
    assert.equal(git(p, 'branch', '--list', 'b/*').out, '');
    // The stand-in gh knows issue 12 alone, so both members name it.
    ok(script(p, 'setup-worktree.sh', 'STACK-1', 'b/stack', 'default', '#12,gh-12'), 'stack setup');
    assert.equal(events(p, 'STACK-1').find((e) => e.kind === 'run.start').stack, 'GH-12,GH-12');
  }
  const p = project('github', { policy: true });
  forgetGhCalls();
  for (const args of [['dispatch', 'HEL-12'], ['check', 'HEL-12', 'priority=high'], ['check', 'GH-12', 'priority=high']]) {
    const r = script(p, 'follow-up-policy.cjs', ...args);
    assert.equal(r.status, 1, args.join(' ') + ': ' + r.text);
    assert.match(r.err, args[0] === 'dispatch' ? /"HEL-12" is not a GitHub issue number/ : /on GitHub the id must be the issue's number/, args.join(' '));
  }
  const checked = cli(p, 'ticket', 'check', 'HEL-12');
  assert.equal(checked.status, 2, checked.text);
  assert.match(checked.text, /not a GitHub issue number/);
  assert.equal(ghCalls(), '');
  for (const id of GH_FORMS) {
    const r = cli(p, 'ticket', 'check', id, '--json');
    assert.equal(JSON.parse(r.out).ticket, 'GH-12', id + ': ' + r.text);
  }
  assert.doesNotMatch(ghCalls(), /view (?!12 )/);
});

test('GitHub: every script reads and writes runs/GH-12, whatever the form', () => {
  const p = project('github');
  ok(setup(p, 'GH-12'), 'setup');
  const wt = path.join(p, '.concertino', 'worktrees', 'b', 'GH-12');
  const note = path.join(p, 'note.md');
  fs.writeFileSync(note, 'x\n');
  // A refusal the gate script can only report if it reads this run's log.
  fs.appendFileSync(path.join(p, '.concertino', 'runs', 'GH-12', 'events.jsonl'),
    [{ kind: 'verdict', role: 'evaluator', verdict: 'FAIL' }, { kind: 'gate.result', gate: 'test', status: 'fail', duration_ms: 1 }]
      .map((e) => JSON.stringify({ t: Date.now(), ticket: 'GH-12', ...e }) + '\n').join(''));
  const gateScript = path.join(p, 'noop-gate.sh');
  fs.writeFileSync(gateScript, '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });
  const lease = path.join(p, '.concertino', 'runs', 'GH-12', 'locks', 'auditor.lease');
  for (const id of GH_FORMS) {
    ok(emit(p, id), 'emit ' + id);
    ok(script(p, 'persist-evidence.sh', id, note), 'persist ' + id);
    ok(script(p, 'fixtures.sh', 'record', id, 'created', 'user', 'u-' + GH_FORMS.indexOf(id), 'n'), 'fixtures ' + id);
    // Each refusal shows that the run GH-12 was read.
    for (const [name, args, shows] of [
      ['merge-pr.sh', [id, '0'.repeat(40)], /not run GH-12's worktree/],
      ['stack.sh', ['offer', id, 'false', 't', note], /GH-12 is not offered/],
      ['check-gate-verdicts.sh', [wt, id, 'openspec', 'HEAD', 'main'], /role=evaluator verdict: FAIL/],
    ]) {
      const r = script(p, name, ...args);
      assert.notEqual(r.status, 0, name + ' ' + id);
      assert.match(r.text, shows, name + ' ' + id + ': ' + r.text);
    }
    // The lease is taken under the run that was read.
    fs.rmSync(lease, { force: true });
    script(p, 'check-merge-readiness.sh', wt, 'b/GH-12', id, 'openspec');
    assert.match(fs.readFileSync(lease, 'utf8'), /GH-12/, 'check-merge-readiness ' + id);
    assert.match(ok(script(p, 'test-gate-in-isolation.sh', id, gateScript), 'isolation ' + id).out, /\(ticket GH-12\)/, id);
    // The one gate result appended above is counted only in GH-12's log.
    assert.match(ok(script(p, 'run-gate.sh', '--status', id), 'run-gate ' + id).out, /^Total: 1 runs/m, id);
    assert.match(script(p, 'assert-phase.sh', 'setup', wt, id).text, /runs\/GH-12\/evidence\/premise-validation\.md/, 'assert-phase ' + id);
  }
  assert.deepEqual(runs(p), ['GH-12']);
  assert.equal(events(p, 'GH-12').filter((e) => e.kind === 'run.note').length, GH_FORMS.length);
  assert.deepEqual([...new Set(events(p, 'GH-12').map((e) => e.ticket))], ['GH-12']);

  // A bare `12` is no ticket id to any of these shape checks, so each records
  // its result only if it maps the id first.
  const results = (gate) => events(p, 'GH-12').filter((e) => e.kind === 'gate.result' && e.gate === gate).length;
  for (const [gate, name, args] of [
    ['phase:servers', 'assert-phase.sh', ['servers', wt, '1', '2', '12']],
    ['phase:delivery', 'assert-phase.sh', ['delivery', wt, 'b/GH-12', '12']],
    ['phase:cleanup', 'assert-phase.sh', ['cleanup', wt, '1', '2', '12']],
    ['server:frontend', 'start-servers.sh', [mkTmpDir('con308-srv-'), '1', '2', '12']],
  ]) {
    const before = results(gate);
    const r = script(p, name, ...args);
    assert.equal(results(gate), before + 1, gate + ': ' + r.text);
  }

  const built = script(p, 'stack.sh', 'build', '#12', 'gh-12');
  assert.match(built.err, /GH-12 is named twice/, built.text);

  // The readiness check above left its lease on the run GH-12: cleanup sees it
  // whatever the form, and records the end of that run.
  const held = script(p, 'cleanup.sh', '--phase4', wt, '', '', '#12');
  assert.match(held.text, /auditor lease held: .*runs\/GH-12\/locks/, held.text);
  // The recorded users have no delete command, so the teardown names the run it
  // was asked for: cleanup.sh's own reading of a bare `12`.
  const cleaned = ok(script(p, 'cleanup.sh', '--phase4', '--force-teardown', wt, '', '', '12'), 'cleanup');
  assert.match(cleaned.err, /overriding a failed fixture teardown: fixture teardown failed for GH-12$/m);
  assert.deepEqual(runs(p), ['GH-12']);
  assert.ok(events(p, 'GH-12').some((e) => e.kind === 'run.end'));
});

// round and check-since (verdict-findings.cjs). One refusal with a report is on
// record, so ROUND 2 shows the right run was read; the change's own tasks.md may
// have changed, a source file may not. The exit status and the line are both
// asserted, so a crash passes neither.
for (const [kind, ticket, forms] of [['github', 'GH-12', ['#12', '12', 'gh-12', 'GH-12']], ['linear', 'CON-1', ['CON-1', 'con-1']]]) {
  test(kind + ': round and check-since read the run ' + ticket, () => {
    const p = project(kind);
    // Where this project's config puts change folders (CON-352).
    const change = path.join(p, 'spec', 'changes', 'x');
    fs.mkdirSync(change, { recursive: true });
    fs.mkdirSync(path.join(p, 'src'));
    fs.writeFileSync(path.join(change, 'ticket.md'), '# ' + ticket + ': a ticket\n');
    fs.writeFileSync(path.join(change, 'tasks.md'), 'one\n');
    fs.writeFileSync(path.join(p, 'src', 'a.txt'), 'one\n');
    git(p, 'add', '-A');
    git(p, 'commit', '-qm', 'change');
    const evidence = path.join(p, '.concertino', 'runs', ticket, 'evidence');
    fs.mkdirSync(evidence, { recursive: true });
    const report = path.join(evidence, 'skeptic-design-1.md');
    fs.writeFileSync(report, 'report\n');
    fs.writeFileSync(path.join(evidence, '..', 'events.jsonl'), [
      { kind: 'run.start' }, { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'REFUTE', ref: report },
    ].map((e) => JSON.stringify({ t: Date.now(), ticket, ...e }) + '\n').join(''));
    const tool = (...args) => script(p, 'lib/verdict-findings.cjs', ...args);
    const snapshot = ok(tool('snapshot'), 'snapshot').out.trim();
    for (const id of forms) {
      const round = ok(tool('round', id, 'skeptic', 'design'), 'round ' + id);
      assert.match(round.out, /^ROUND 2$/m, id);
      assert.ok(round.out.includes('REPORT ' + report + '\n'), id + ': ' + round.out);

      fs.writeFileSync(path.join(change, 'tasks.md'), 'two\n');
      assert.equal(ok(tool('check-since', id, snapshot), 'allowed ' + id).out, 'OK\n', id);
      fs.writeFileSync(path.join(p, 'src', 'a.txt'), 'two\n');
      const refused = tool('check-since', id, snapshot);
      assert.equal(refused.status, 1, id + ': ' + refused.text);
      assert.match(refused.out, /^FAIL src\/a\.txt: not the change's own/, id);
      assert.doesNotMatch(refused.out, /tasks\.md/, id);
      fs.writeFileSync(path.join(change, 'tasks.md'), 'one\n');
      fs.writeFileSync(path.join(p, 'src', 'a.txt'), 'one\n');
    }
  });
}

test('GitHub: emit-event maps the other id fields, and refuses a GitHub form without its helper', () => {
  const p = project('github');
  ok(emit(p, '#12', ['ticket_id=#13', 'origin_ticket=12']), 'emit');
  const [event] = events(p, 'GH-12');
  assert.deepEqual([event.ticket_id, event.origin_ticket], ['GH-13', 'GH-12']);
  fs.rmSync(S(p, 'lib/ticket-id.sh'));
  const r = emit(p, '#12');
  assert.equal(r.status, 1, r.text);
  assert.match(r.err, /could not read the ticket id in 'ticket=#12'/);
  ok(emit(p, 'HEL-7'), 'an id that names no issue');
  assert.deepEqual(runs(p), ['GH-12', 'HEL-7']);
});

test('GitHub: queue, next, done and fleet take every form', () => {
  const p = project('github');
  ok(cli(p, 'queue', 'add', '#12', '--why', 'w'), 'queue add');
  const queueFile = path.join(p, '.concertino', 'queue.json');
  const stored = () => JSON.parse(fs.readFileSync(queueFile, 'utf8'));
  assert.equal(stored().entries[0].ticket, 'GH-12');
  const again = cli(p, 'queue', 'add', '12', '--why', 'w');
  assert.notEqual(again.status, 0, again.text);
  assert.match(again.text, /GH-12 is already/);
  ok(cli(p, 'queue', 'add', 'gh-13', '--why', 'w', '--after', '#12:first'), 'queue add after');
  assert.equal(stored().entries[1].after[0].ticket, 'GH-12');
  ok(cli(p, 'queue', 'set', '#13', '--why', 'still'), 'queue set');

  // A file written before the change, with `#12` in it.
  const old = stored();
  old.entries[0].ticket = '#12';
  old.entries[1].after[0].ticket = '#12';
  old.entries[1].batch = ['#12', 'gh-13'];
  fs.writeFileSync(queueFile, JSON.stringify(old));
  const [, second] = require('../lib/queue/file').readQueue(p).entries;
  assert.deepEqual(second.batch, ['GH-12', 'GH-13']);
  assert.equal(second.after[0].ticket, 'GH-12');
  assert.deepEqual(JSON.parse(ok(cli(p, 'queue', '--json'), 'show').out).entries.map((e) => e.ticket), ['GH-12', 'GH-13']);
  old.entries[1].ticket = 'GH-12';
  old.entries[1].after = [];
  fs.writeFileSync(queueFile, JSON.stringify(old));
  assert.match(cli(p, 'queue').text, /listed twice/);
  fs.rmSync(queueFile);

  ok(setup(p, 'GH-12'), 'setup');
  // Only a run named in --tickets gets more than 20 timeline entries.
  for (let i = 0; i < 25; i++) ok(emit(p, 'GH-12'), 'note');
  for (const id of GH_FORMS) {
    assert.equal(JSON.parse(cli(p, 'next', id, '--json').out).ticket, 'GH-12', 'next ' + id);
    assert.equal(JSON.parse(cli(p, 'done', id, 'x', '--json').out).ticket, 'GH-12', 'done ' + id);
    const snapshot = JSON.parse(ok(cli(p, 'fleet', '--json', '--tickets=' + id), 'fleet ' + id).out);
    const run = snapshot.runs.find((r) => r.ticket === 'GH-12');
    assert.ok(run && run.timeline.length > 25, 'fleet ' + id);
    assert.deepEqual(snapshot.runs.map((r) => r.ticket), ['GH-12'], 'fleet ' + id);
  }
});

test('GitHub: transcript usage and watchdog lanes find the GH-12 run', () => {
  const p = project('github');
  ok(setup(p, 'GH-12'), 'setup');
  const { ticketFromAssignment, ticketFromSetupCall, deliveryCommand } = require(S(p, 'lib/usage.cjs'));
  const bash = (command) => ({ message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } });
  // Not bare `12`: in a transcript a number alone does not name a ticket.
  for (const id of GH_FORMS.filter((f) => f !== '12')) {
    assert.equal(ticketFromAssignment('TICKET_ID=' + id), 'GH-12', 'assignment ' + id);
    assert.equal(ticketFromSetupCall(bash('setup-worktree.sh \'' + id + '\' b/GH-12')), 'GH-12', 'setup ' + id);
  }
  const command = { type: 'user', message: { content: '<command-name>/concertino-deliver</command-name><command-args>#12 GH-12</command-args>' } };
  assert.equal(deliveryCommand(command).ticket, 'GH-12');

  const { ticketFromOwnEvidence } = require(S(p, 'lib/usage.cjs'));
  const said = [{ entry: { type: 'user', message: { content: 'go' } } },
    { entry: { type: 'assistant', ...bash('scripts/concertino/emit-event.sh run.note ticket=#12') } }];
  assert.equal(ticketFromOwnEvidence(said, (t) => t === 'GH-12'), 'GH-12');

  const transcript = path.join(mkTmpDir('con308-usage-'), 'session.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(),
    message: { id: 'm1', model: 'claude-sonnet-5', usage: { input_tokens: 5, output_tokens: 7 } } }) + '\n');
  ok(sh(p, 'env', ['CONCERTINO_TICKET=#12', S(p, 'report-cost.sh')],
    JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', transcript_path: transcript })), 'report-cost');
  assert.deepEqual(events(p, 'GH-12').filter((e) => e.kind === 'run.cost').map((e) => e.output_tokens), [7]);

  // A lane naming `#12` is the finished run GH-12.
  ok(script(p, 'emit-event.sh', 'run.end', 'ticket=GH-12', 'status=delivered'), 'run.end');
  const tasks = mkTmpDir('con308-tasks-');
  const lanes = path.join(tasks, 'lanes');
  fs.writeFileSync(lanes, 'a1 lane #12\n');
  const watched = sh(p, 'env', ['WATCHDOG_POLL_SEC=1', 'timeout', '30', S(p, 'watchdog.sh'), tasks, lanes]);
  assert.match(watched.out, /STAND-DOWN: every tracked lane has completed/, watched.text);
});

test('GitHub: a plain `git worktree add` of tracked scripts reads the kind from the main checkout', () => {
  const p = project('github');
  const wt = path.join(mkTmpDir('con308-wt-'), 'wt');
  git(p, 'worktree', 'add', '-q', '--detach', wt);
  assert.ok(!fs.existsSync(S(wt, '.concertino.env')), 'the worktree has no env file');
  const note = path.join(wt, 'note.md');
  fs.writeFileSync(note, 'x\n');
  ok(emit(wt, '#12'), 'emit');
  ok(script(wt, 'persist-evidence.sh', '#12', note), 'persist');
  assert.deepEqual(runs(p), ['GH-12']);
  assert.ok(fs.existsSync(path.join(p, '.concertino', 'runs', 'GH-12', 'evidence', 'note.md')));
});

test('GitHub: the squash guard reads the reviews of REVIEWED_RUN=#12 from the run GH-12', () => {
  const p = project('github');
  const temp = mkTmpDir('con308-gv-');
  const helper = path.join(__dirname, 'scripts', 'lib', 'gate-run.sh');
  // A reviewed run GH-12, then a file nobody declared, committed after the reviews.
  const made = ok(sh(p, 'env', ['TMPDIR=' + temp, 'bash', '-c', [
    'set -e', '. "$1"',
    'git -C "$2" remote add origin "$3/origin.git"', 'git init -q --bare -b main "$3/origin.git"', 'git -C "$2" push -q origin main',
    'wt="$(gv_worktree "$2" feature/x/GH-12)"',
    'mkdir -p "$wt/openspec/changes/x" "$2/openspec"',
    'printf -- "- \\`src/*\\` code\\n" > "$wt/openspec/changes/x/changed-files.md"',
    'git -C "$wt" add -A', 'git -C "$wt" -c user.email=t@t.test -c user.name=t commit -qm list',
    'gv_full_run "$2" GH-12 feature/x/GH-12 "$wt" >/dev/null',
    'echo late > "$wt/src/stray.txt"',
    'git -C "$wt" add -A', 'git -C "$wt" -c user.email=t@t.test -c user.name=t commit -qm late',
    'printf %s "$wt"',
  ].join('\n'), 'bash', helper, p, temp]), 'fixture');
  for (const id of ['#12', 'GH-12', 'gh-12']) {
    const r = sh(p, 'env', ['REVIEWED_RUN=' + id, 'DRY_RUN=1', S(p, 'squash-branch.sh'), made.out, 'origin', 'main', 'check', 'openspec/changes/x']);
    assert.equal(r.status, 4, id + ': ' + r.text);
    assert.match(r.text, /Changed after the last review/, id);
    assert.doesNotMatch(r.text, /no readable reviewed commit/, id);
  }
});

for (const kind of ['linear', 'local']) {
  test(kind + ': every id is read as before', () => {
    const p = project(kind);
    const note = path.join(p, 'note.md');
    fs.writeFileSync(note, 'x\n');
    // id -> [emit folder, persist folder]; null is a refusal.
    const folders = {
      '#12': ['#12', '#12'], '12': [null, null], 'GH-12': ['GH-12', 'GH-12'], 'gh-12': ['GH-12', 'gh-12'], 'HEL-12': ['HEL-12', 'HEL-12'],
    };
    for (const [id, [emitted, persisted]] of Object.entries(folders)) {
      fs.rmSync(path.join(p, '.concertino', 'runs'), { recursive: true, force: true });
      const sent = emit(p, id);
      assert.equal(sent.status, emitted === null ? 1 : 0, 'emit ' + id + ': ' + sent.text);
      if (emitted === null) assert.match(sent.err, /missing or malformed ticket '12'/, id);
      assert.deepEqual(runs(p), emitted ? [emitted] : [], 'emit ' + id);
      fs.rmSync(path.join(p, '.concertino', 'runs'), { recursive: true, force: true });
      const kept = script(p, 'persist-evidence.sh', id, note);
      assert.equal(kept.status, persisted === null ? 1 : 0, 'persist ' + id + ': ' + kept.text);
      if (persisted === null) assert.match(kept.err, /invalid TICKET_ID: 12/, id);
      assert.deepEqual(runs(p), persisted ? [persisted] : [], 'persist ' + id);
    }
    // id -> ports; null is a refusal.
    const setups = {
      '#12': null, '12': ['3012', '4012'], 'GH-12': ['3049', '4049'], 'gh-12': ['3049', '4049'], 'HEL-12': ['3271', '4271'],
    };
    let n = 0;
    for (const [id, expected] of Object.entries(setups)) {
      const r = setup(p, id, 'b/' + (n++));
      if (expected === null) assert.match(r.err, /could not derive numeric ticket id from '#12'/, id);
      else assert.deepEqual(ports(ok(r, 'setup ' + id)), expected, id);
    }
    fs.rmSync(path.join(p, '.concertino', 'runs'), { recursive: true, force: true });
    ok(cli(p, 'queue', 'add', '#12', '--why', 'w'), 'queue add #12');
    ok(cli(p, 'queue', 'add', 'GH-12', '--why', 'w'), 'queue add GH-12');
    assert.deepEqual(JSON.parse(cli(p, 'queue', '--json').out).entries.map((e) => e.ticket), ['#12', 'GH-12']);
    assert.equal(JSON.parse(cli(p, 'next', 'gh-12', '--json').out).ticket, 'GH-12');
    assert.equal(JSON.parse(cli(p, 'next', '#12', '--json').out).ticket, '#12');
  });
}
