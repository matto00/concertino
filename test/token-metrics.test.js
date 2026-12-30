'use strict';

// CON-265: tokens per merged ticket — the completeness rule, the averages and
// the two places that show them. Events have the shape emit-event.sh writes.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const { computeTokenMetrics } = require('../lib/token-metrics');
const { metricsFor, metricsColumnLines } = require('../lib/ui/screens/fleet/metrics');

let clock = 1000;
const ev = (kind, more) => Object.assign({ t: clock++, kind, role: 'orchestrator' }, more);
const start = (speed) => ev('run.start', { speed });
const spawn = (agent) => ev('agent.spawn', { agent });
const cost = (role, out, id = role + '-1', more = {}) => ev('run.cost', Object.assign({
  role, input_tokens: 1, cache_creation_tokens: 10, cache_read_tokens: 100, output_tokens: out,
  agent_id: id, scope: role === 'orchestrator' ? 'session' : 'agent', usage_v: 2, model: 'm-' + role,
}, more));
const end = () => ev('run.end', { status: 'delivered' });
const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic'];
const full = (out, speed = 'default') => [start(speed), spawn('executor'), spawn('evaluator'), spawn('skeptic'), ...ROLES.map((r) => cost(r, out)), end()];
const one = (events) => computeTokenMetrics([{ ticket: 'CON-1', events }]);

test('two complete tickets average by kind, role, model and speed; roles add up', () => {
  const m = computeTokenMetrics([{ ticket: 'CON-1', events: full(100, 'fast') }, { ticket: 'CON-2', events: full(300) }]);
  assert.deepEqual(m.average, { input: 4, cacheWrite: 40, cacheRead: 400, output: 800 });
  assert.deepEqual(Object.keys(m.byRole).sort(), [...ROLES].sort());
  assert.equal(Object.values(m.byRole).reduce((s, k) => s + k.output, 0), m.average.output);
  assert.equal(m.byRoleModel.executor['m-executor'].output, 200);
  assert.equal(m.bySpeed.fast.average.output, 400);
  assert.equal(m.bySpeed.default.average.output, 1200);
});

test('a partial, legacy or empty ticket is unknown and leaves the averages alone', () => {
  const partial = [start('default'), spawn('executor'), spawn('executor'), ...ROLES.map((r) => cost(r, 5)), end()];
  const legacy = [start('default'), ...ROLES.map((r) => cost(r, 5)), cost('executor', 9999, 'x', { usage_v: undefined }), end()];
  const noRole = [start('default'), ...ROLES.slice(0, 3).map((r) => cost(r, 5)), end()];
  const auditor = [start('default'), ...ROLES.map((r) => cost(r, 5)), ev('verdict', { role: 'auditor' }), end()];
  const empty = [start('default'), end()];
  const bad = { partial, legacy, noRole, auditor, empty };
  const m = computeTokenMetrics([{ ticket: 'CON-1', events: full(100) },
    ...Object.entries(bad).map(([ticket, events]) => ({ ticket, events })),
    { ticket: 'CON-9', events: [start('default'), cost('executor', 5)] }]);
  assert.deepEqual([m.merged, m.complete, m.unknown], [6, 1, 5]);
  assert.equal(m.average.output, 400);
  assert.ok(m.tickets.filter((t) => t.status === 'unknown').every((t) => t.tokens === null && t.reasons.length));
});

test('a helper counts under its spawner but is never that role\'s own record', () => {
  const helper = cost('script', 7, 'helper-1', { spawned_by: 'executor', model: 'm-helper' });
  const m = one([start('default'), ...ROLES.map((r) => cost(r, 5)), helper, end()]);
  assert.equal(m.average.output, 27);
  assert.equal(m.byRole.executor.output, 12);
  assert.equal(m.byRole.script, undefined);
  assert.equal(m.byRoleModel.executor['m-helper'].output, 7);
  const without = one([start('default'), ...ROLES.filter((r) => r !== 'executor').map((r) => cost(r, 5)), helper, end()]);
  assert.deepEqual([without.complete, without.unknown, without.average], [0, 1, null]);
  const short = one([start('default'), spawn('executor'), spawn('executor'), ...ROLES.map((r) => cost(r, 5)), helper, end()]);
  assert.equal(short.unknown, 1);
});

test('a delivered run with no spawn events still needs a record for every role', () => {
  assert.equal(one([start('default'), cost('orchestrator', 5), end()]).unknown, 1);
  assert.equal(one([start('default'), ...ROLES.map((r) => cost(r, 5)), end()]).complete, 1);
});

test('with no complete ticket the averages are null, not zero', () => {
  const m = one([start('default'), end()]);
  assert.equal(m.average, null);
  assert.equal(m.bySpeed.default.average, null);
  assert.deepEqual(m.byRole, {});
  assert.equal(computeTokenMetrics([]).average, null);
});

test('METRICS shows the rows in the expanded tier only, four kinds each', () => {
  const m = metricsFor([{ ticket: 'CON-1', status: 'done', events: full(100) }], clock);
  const expanded = metricsColumnLines(m, { cols: 120, contentRows: 30 }).join('\n');
  assert.match(expanded, /tokens\/ticket 1\/1 {2}in 4 · cache-write 40 · cache-read 400 · out 400/);
  assert.match(expanded, /executor {2}in 1 · cache-write 10 · cache-read 100 · out 100/);
  assert.match(expanded, /speed default 1\/1/);
  assert.doesNotMatch(metricsColumnLines(m, { cols: 120, contentRows: 5 }).join('\n'), /tokens/);
  const none = metricsFor([{ ticket: 'CON-2', status: 'done', events: [start('default'), end()] }], clock);
  assert.match(metricsColumnLines(none, { cols: 120, contentRows: 30 }).join('\n'), /tokens\/ticket 0\/1 {2}unknown/);
});

test('the token rows never take the escalation list\'s space or overflow the column', () => {
  const raised = (q) => ev('escalation.raised', { ticket: 'CON-1', question: q });
  for (const count of [1, 2, 8]) {
    const events = [...full(100, 'fast'), ...Array.from({ length: count }, (_, i) => raised('question ' + i))];
    const m = metricsFor([{ ticket: 'CON-1', status: 'done', events }, { ticket: 'CON-2', status: 'done', events: full(300) }], clock);
    for (const contentRows of [11, 14, 18, 24]) {
      for (const focused of [false, true]) {
        const lines = metricsColumnLines(m, { cols: 100, contentRows, focused });
        const at = lines.indexOf('recent escalations');
        const label = `${count} escalations, ${contentRows} rows`;
        assert.ok(at >= 0, label);
        assert.match(lines[at + 1], /question \d/, label);
        assert.ok(lines.length <= contentRows, `${label}: ${lines.length} lines`);
      }
    }
    assert.match(metricsColumnLines(m, { cols: 100, contentRows: 24 }).join('\n'), /tokens\/ticket 2\/2/);
  }
});

test('an unattributed role agent makes only the tickets it ran during unknown, in the report and METRICS', () => {
  clock = 1000;
  const first = full(100);
  clock = 5000;
  const second = full(100);
  const traces = [{ agent_id: 'gone', role: 'orchestrator', first: 5001, last: 5002 }, { agent_id: 'executor-1', role: 'executor', first: 0, last: 9999 }];
  const runs = [{ ticket: 'CON-1', status: 'done', events: first }, { ticket: 'CON-2', status: 'done', events: second }];
  const m = computeTokenMetrics(runs, traces);
  assert.deepEqual(m.unattributed, { agents: 1, tickets: ['CON-2'] });
  assert.deepEqual([m.complete, m.unknown], [1, 1]);
  const panel = metricsColumnLines(metricsFor(runs, clock, traces), { cols: 120, contentRows: 30 }).join('\n');
  assert.match(panel, /tokens\/ticket 1\/2/);

  const dir = mkTmpDir('concertino-report-lost-');
  for (const run of runs) {
    const folder = path.join(dir, '.concertino', 'runs', run.ticket);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'events.jsonl'), run.events.map((e) => JSON.stringify(Object.assign({ ticket: run.ticket }, e))).join('\n') + '\n');
  }
  fs.writeFileSync(path.join(dir, '.concertino', 'usage-unattributed.jsonl'), traces.map((t) => JSON.stringify(t)).join('\n') + '\n{half');
  const text = execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'concertino'), 'report', 'tokens', '--out=' + dir],
    { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.match(text, /unattributed role agents: 1 \(tickets unknown because one ran during them: CON-2\)/);
});

// PR stacks (CON-323). Each event's fields are those its writer passes to
// emit-event.sh, which unquotes numbers and true/false:
//   member run.start, verdicts  test/scripts/lib/stack-world.sh make_member, verdict()
//   stack.offer                 core/scripts/stack.sh cmd_offer
//   stack run.start stack=      core/scripts/setup-worktree.sh, stack.test.sh B1.11
//   stack.built/opened/abandoned  core/scripts/stack.sh
//   stack.landed                core/scripts/lib/stack-common.sh stack_record_landing
//                               (member) and stack_record_stack_landing (complete=)
//   run.end status=delivered    core/scripts/cleanup.sh --phase4, members and stack
const offer = (more) => ev('stack.offer', { role: 'script', head: 'h1', title: 't', body: 'b', agent_merge: true, ...more });
const gate = (name, verdict = 'CONFIRM') => ev('verdict', { role: 'skeptic', gate: name, verdict, head_sha: 'h1', ref: 'r' });
const memberLanded = () => ev('stack.landed', { role: 'script', stack: 'STACK-1', pr: 1, commit: 'c1', head: 'h1', stack_head: 's1' });
// A held member: its usual roles, design gate only, then the offer.
const held = () => [start('default'), ...ROLES.map((r) => cost(r, 100)), gate('design'), offer()];
const stackRun = (...middle) => [
  ev('run.start', { role: 'script', speed: 'default', stack: 'CON-1,CON-2' }),
  ev('stack.built', { role: 'script', stack: 'STACK-1', attempt: 1, record: '/r/attempt-1.json', base: 'b1', top: 's2' }),
  cost('orchestrator', 9000), cost('evaluator', 3000), cost('skeptic', 3000), gate('final'),
  ev('stack.opened', { role: 'script', stack: 'STACK-1', attempt: 1, github_stack: 4 }),
  ...middle, end(),
];
const stackLanded = () => ev('stack.landed', { role: 'script', stack: 'STACK-1', pr: 2, commit: 'c2', head: 's2', complete: true });
const abandoned = () => ev('stack.abandoned', { role: 'script', stack: 'STACK-1', attempt: 1 });
const runsOf = (map) => Object.entries(map).map(([ticket, events]) => ({ ticket, events }));

test('a landed stack: the stack is not a ticket, its members are unknown, its usage is on its own line', () => {
  const alone = full(400);
  const one = [...held(), memberLanded(), end()];
  const two = [...held(), memberLanded(), end()];
  const m = computeTokenMetrics(runsOf({ 'CON-1': one, 'CON-2': two, 'CON-3': alone, 'STACK-1': stackRun(stackLanded()) }));
  assert.deepEqual([m.merged, m.complete, m.unknown], [3, 1, 2]);
  assert.deepEqual(m.tickets.map((t) => t.ticket), ['CON-1', 'CON-2', 'CON-3']);
  assert.equal(m.average.output, 1600);
  assert.equal(m.byRole.orchestrator.output, 400);
  assert.equal(m.bySpeed.default.merged, 3);
  assert.match(m.tickets[0].reasons.join(), /landed through STACK-1/);
  assert.deepEqual([m.stacks.tokens.output, m.stacks.runs[0].members], [15000, ['CON-1', 'CON-2']]);
  // A landing that could not be recorded leaves only the offer.
  const lost = computeTokenMetrics(runsOf({ 'CON-1': [...held(), end()], 'STACK-1': stackRun(stackLanded()) }));
  assert.equal(lost.unknown, 1);
  assert.match(lost.tickets[0].reasons.join(), /offered to a stack \(STACK-1\)/);
});

test('a closed stack: nothing it held reads complete on the offer alone', () => {
  const m = computeTokenMetrics(runsOf({ 'CON-1': [...held(), end()], 'STACK-1': stackRun(abandoned()) }));
  assert.deepEqual([m.merged, m.complete, m.unknown], [1, 0, 1]);
  assert.equal(m.average, null);
  assert.equal(m.stacks.tokens.output, 15000);
});

test('a ticket that left a stack and was delivered alone is judged on its own records', () => {
  const left = [...held(), cost('skeptic', 100, 'skeptic-2'), gate('final'), end()];
  const m = computeTokenMetrics(runsOf({ 'CON-1': left, 'STACK-1': stackRun(abandoned()) }));
  assert.deepEqual([m.complete, m.unknown, m.average.output], [1, 0, 500]);
  // A final gate from before the offer, or a refusal after it, shows nothing.
  for (const events of [[...held().slice(0, -1), gate('final'), offer(), end()], [...held(), gate('final', 'REFUTE'), end()]]) {
    assert.equal(computeTokenMetrics(runsOf({ 'CON-1': events })).unknown, 1);
  }
});

test('a STACK id whose run.start names no members is an ordinary ticket, and the report names stack runs', () => {
  assert.equal(computeTokenMetrics(runsOf({ 'STACK-7': full(1) })).merged, 1);
  const dir = mkTmpDir('concertino-report-stack-');
  for (const [ticket, events] of [['CON-1', [...held(), memberLanded(), end()]], ['STACK-1', stackRun(stackLanded())]]) {
    const folder = path.join(dir, '.concertino', 'runs', ticket);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'events.jsonl'), events.map((e) => JSON.stringify(Object.assign({ ticket }, e))).join('\n') + '\n');
  }
  const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'concertino'), 'report', 'tokens', '--out=' + dir, ...args],
    { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.match(run(), /stack runs \(not tickets, in no ticket figure\): STACK-1: in 3 · cache-write 30 · cache-read 300 · out 15\.0k/);
  assert.equal(JSON.parse(run('--json')).stacks.tokens.output, 15000);
});

test('`concertino report tokens` prints the figures, and the model with --json', () => {
  const dir = mkTmpDir('concertino-report-tokens-');
  for (const [ticket, events] of [['CON-1', full(100)], ['CON-2', [start('default'), end()]]]) {
    const run = path.join(dir, '.concertino', 'runs', ticket);
    fs.mkdirSync(run, { recursive: true });
    fs.writeFileSync(path.join(run, 'events.jsonl'), events.map((e) => JSON.stringify(Object.assign({ ticket }, e))).join('\n') + '\n');
  }
  const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, '..', 'bin', 'concertino'), 'report', 'tokens', '--out=' + dir, ...args],
    { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  const text = run();
  assert.match(text, /merged tickets: 2 \(1 complete, 1 unknown and left out\)/);
  assert.match(text, /tokens per merged ticket: in 4 · cache-write 40 · cache-read 400 · out 400/);
  assert.match(text, /CON-2: no usage records/);
  const json = JSON.parse(run('--json'));
  assert.equal(json.average.output, 400);
  assert.equal(json.tickets.length, 2);
});
