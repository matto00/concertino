'use strict';

// CON-265: report-cost.sh + lib/usage.cjs on fixture transcripts — counting
// once per message, attribution and dollars. The script is run for real, from
// core/scripts, against a throwaway repo.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const { computeTokenMetrics } = require('../lib/token-metrics');
const { readUsageTraces } = require('../lib/usage-traces');

const SCRIPT = path.join(__dirname, '..', 'core', 'scripts', 'report-cost.sh');
const SECRET = 'PRIVATE-TRANSCRIPT-TEXT';
const MODEL = 'claude-haiku-4-5-20251001';
const T0 = Date.parse('2026-01-01T00:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();

const ENV = Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !k.startsWith('GIT_') && k !== 'CLAUDE_PROJECT_DIR' && k !== 'CONCERTINO_TICKET'));

function repo(tickets = ['CON-1'], { dollars = false } = {}) {
  const dir = mkTmpDir('concertino-usage-');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env: ENV });
  for (const t of tickets) fs.mkdirSync(path.join(dir, '.concertino', 'runs', t), { recursive: true });
  if (dollars) {
    fs.mkdirSync(path.join(dir, 'scripts', 'concertino'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scripts', 'concertino', '.concertino.env'), 'CONCERTINO_COST_USD=1\n');
  }
  return dir;
}

// Transcript entries, in the shape Claude Code writes them.
const typed = (text, s = 0, more = {}) => Object.assign({ type: 'user', timestamp: at(s), origin: { kind: 'human' }, message: { role: 'user', content: text } }, more);
const command = (name, args, s = 0) => ({ type: 'user', timestamp: at(s), message: { role: 'user', content: `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>${args}</command-args>` } });
const msg = (id, [input, cw, cr, out], { s = 0, model = MODEL, block = { type: 'text', text: SECRET }, ...more } = {}) => ({
  type: 'assistant', timestamp: at(s), ...more,
  message: { id, role: 'assistant', model, content: [block], usage: { input_tokens: input, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out } },
});
const bash = (cmd) => ({ type: 'tool_use', name: 'Bash', input: { command: cmd } });

function writeTranscript(dir, name, entries) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return p;
}
const append = (p, entries) => fs.appendFileSync(p, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');

const main = (p) => ({ hook_event_name: 'Stop', session_id: 'sess-1', transcript_path: p });
const sub = (p, type = 'concertino-executor', id = 'agent-1') => ({ hook_event_name: 'SubagentStop', session_id: 'sess-1', agent_id: id, agent_type: type, agent_transcript_path: p });

function fire(dir, payload, env = {}) {
  const out = execFileSync(SCRIPT, [], { cwd: dir, env: { ...ENV, ...env }, input: JSON.stringify(payload), encoding: 'utf8' });
  assert.equal(out, '', 'the hook prints nothing');
}

function events(dir, ticket = 'CON-1') {
  const p = path.join(dir, '.concertino', 'runs', ticket, 'events.jsonl');
  if (!fs.existsSync(p)) return [];
  const raw = fs.readFileSync(p, 'utf8');
  assert.ok(!raw.includes(SECRET), 'no transcript text in the log');
  return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.kind === 'run.cost');
}
function totals(dir, ticket = 'CON-1') {
  return events(dir, ticket).reduce((sum, e) => [sum[0] + e.input_tokens, sum[1] + e.cache_creation_tokens, sum[2] + e.cache_read_tokens, sum[3] + e.output_tokens], [0, 0, 0, 0]);
}
const prompt = (assignment = 'TICKET_ID=`CON-1`') => typed(`${assignment}. ${SECRET}`, 0, { origin: undefined, isSidechain: true });

test('lines of one message are counted once, at their highest figures', () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [2, 100, 1000, 5]), msg('m1', [2, 100, 1000, 40]), msg('m2', [3, 0, 50, 7])]);
  fire(dir, sub(p));
  assert.deepEqual(totals(dir), [5, 100, 1050, 47]);
  const [ev] = events(dir);
  assert.deepEqual([ev.role, ev.agent_id, ev.scope, ev.usage_v, ev.model, ev.cost_usd], ['executor', 'agent-1', 'agent', 2, MODEL, undefined]);
  const ledger = fs.readFileSync(path.join(dir, '.concertino', 'runs', 'CON-1', '.usage-seen'), 'utf8');
  assert.ok(!ledger.includes(SECRET));
});

test('a repeated firing adds nothing; a resume and growth between firings add only the difference', () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [2, 100, 1000, 5])]);
  fire(dir, sub(p));
  fire(dir, sub(p));
  assert.equal(events(dir).length, 1);
  append(p, [msg('m1', [2, 100, 1000, 40]), typed('again', 1, { isMeta: true, isSidechain: true }), msg('m2', [1, 1, 1, 1])]);
  fire(dir, sub(p));
  assert.equal(events(dir).length, 2);
  assert.deepEqual(totals(dir), [3, 101, 1001, 41]);
});

test('two hooks at once count each message once', async () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [2, 100, 1000, 5]), msg('m2', [1, 0, 0, 1])]);
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(SCRIPT, [], { cwd: dir, env: ENV, stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', reject);
    child.on('close', resolve);
    child.stdin.end(JSON.stringify(sub(p)));
  });
  assert.deepEqual(await Promise.all([run(), run(), run()]), [0, 0, 0]);
  assert.deepEqual(totals(dir), [3, 100, 1000, 6]);
  assert.ok(!fs.existsSync(path.join(dir, '.concertino', 'runs', 'CON-1', '.usage-lock')));
});

test('a lock left by a dead hook is taken over', () => {
  const dir = repo();
  const lock = path.join(dir, '.concertino', 'runs', 'CON-1', '.usage-lock');
  fs.mkdirSync(lock);
  const old = new Date(Date.now() - 120000);
  fs.utimesSync(lock, old, old);
  fire(dir, sub(writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [1, 1, 1, 1])])));
  assert.deepEqual(totals(dir), [1, 1, 1, 1]);
});

test('a lock holder refreshes the lock before each emit, so a slow one is not taken over', () => {
  const dir = repo();
  const lock = path.join(dir, '.concertino', 'runs', 'CON-1', '.usage-lock');
  const seen = path.join(dir, 'seen');
  // A stand-in emitter: records the lock's age, then ages it past the limit.
  const emit = path.join(dir, 'emit.js');
  fs.writeFileSync(emit, `#!/usr/bin/env node
const fs = require('fs');
fs.appendFileSync(${JSON.stringify(seen)}, (Date.now() - fs.statSync(${JSON.stringify(lock)}).mtimeMs) + '\\n');
fs.utimesSync(${JSON.stringify(lock)}, new Date(0), new Date(0));
`, { mode: 0o755 });
  const p = writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [1, 0, 0, 1]), msg('m2', [1, 0, 0, 1], { model: 'other' })]);
  execFileSync(process.execPath, [path.join(path.dirname(SCRIPT), 'lib', 'usage.cjs'), dir, emit, '', ''], { cwd: dir, env: ENV, input: JSON.stringify(sub(p)) });
  const ages = fs.readFileSync(seen, 'utf8').trim().split('\n').map(Number);
  assert.equal(ages.length, 2);
  assert.ok(ages.every((ms) => ms < 10000), ages.join());
});

test('dollars are recorded only when the rendered env says so', () => {
  for (const dollars of [false, true]) {
    const dir = repo(['CON-1'], { dollars });
    fire(dir, sub(writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [1000, 0, 0, 1000])])), { CONCERTINO_COST_USD: '1' });
    assert.equal(events(dir)[0].cost_usd !== undefined, dollars);
  }
});

test('a sub-agent is attributed by its TICKET_ID, in each written form', () => {
  for (const form of ['TICKET_ID=CON-1', 'TICKET_ID: CON-1', '`TICKET_ID`: `CON-1`', '- **TICKET_ID**=CON-1']) {
    const dir = repo();
    fire(dir, sub(writeTranscript(dir, 'a.jsonl', [prompt(form), msg('m1', [1, 0, 0, 1])]), 'general-purpose'));
    const [ev] = events(dir);
    assert.ok(ev, form);
    assert.deepEqual([ev.role, ev.agent_type], ['script', 'general-purpose']);
  }
});

test('an orchestrator sub-agent without TICKET_ID is attributed by its setup-worktree call', () => {
  const dir = repo();
  const entries = [typed('go', 0, { origin: undefined }), msg('m1', [1, 0, 0, 1], { block: bash('scripts/concertino/setup-worktree.sh "CON-1" feature/x') })];
  const p = writeTranscript(dir, 'a.jsonl', entries);
  fire(dir, sub(p, 'concertino-executor'));
  assert.equal(events(dir).length, 0);
  fire(dir, sub(p, 'concertino-orchestrator'));
  assert.equal(events(dir)[0].role, 'orchestrator');
});

test('CONCERTINO_TICKET wins over what the transcript says', () => {
  const dir = repo(['CON-1', 'CON-2']);
  fire(dir, sub(writeTranscript(dir, 'a.jsonl', [prompt(), msg('m1', [1, 0, 0, 1])])), { CONCERTINO_TICKET: 'CON-2' });
  assert.equal(events(dir, 'CON-1').length, 0);
  assert.equal(events(dir, 'CON-2').length, 1);
});

test('a main session is split into delivery segments that end after the delivered run', () => {
  const dir = repo(['CON-1', 'CON-2']);
  fs.writeFileSync(path.join(dir, '.concertino', 'runs', 'CON-1', 'events.jsonl'),
    JSON.stringify({ t: T0 + 30000, kind: 'run.end', ticket: 'CON-1', status: 'delivered' }) + '\n');
  const p = writeTranscript(dir, 'a.jsonl', [
    typed('hello', 1), msg('before', [1000, 0, 0, 0], { s: 2 }),
    command('concertino-deliver', 'CON-1 --inline fast', 10), msg('a', [1, 0, 0, 1], { s: 11 }),
    typed('yes, go on', 20), msg('b', [2, 0, 0, 2], { s: 21 }),
    typed('<task-notification>x</task-notification>', 40, { origin: { kind: 'task-notification' }, promptSource: 'system' }),
    msg('c', [4, 0, 0, 4], { s: 41 }),
    typed('something else', 50), msg('after', [1000, 0, 0, 0], { s: 51 }),
    msg('s', [8, 0, 0, 8], { s: 60, block: bash('cd x && scripts/concertino/setup-worktree.sh CON-2 b') }),
    msg('t', [16, 0, 0, 16], { s: 61 }),
    command('concertino-deliver', 'CON-1 CON-2', 70), msg('fleet', [1000, 0, 0, 0], { s: 71 }),
  ]);
  fire(dir, main(p));
  assert.deepEqual(totals(dir, 'CON-1'), [7, 0, 0, 7]);
  assert.deepEqual(totals(dir, 'CON-2'), [24, 0, 0, 24]);
  assert.deepEqual([events(dir)[0].role, events(dir)[0].scope, events(dir)[0].agent_id], ['orchestrator', 'session', 'sess-1']);
});

test('address-failure starts a segment; synthetic and sidechain messages are skipped', () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [
    command('concertino-address-failure', 'CON-1'), msg('a', [1, 0, 0, 1]),
    msg('b', [100, 0, 0, 0], { model: '<synthetic>' }), msg('c', [100, 0, 0, 0], { isSidechain: true }),
  ]);
  fire(dir, main(p));
  assert.deepEqual(totals(dir), [1, 0, 0, 1]);
});

// Sub-agents as Claude Code lays them out: <session>.jsonl, and
// <session>/subagents/agent-<id>.jsonl with agent-<id>.meta.json beside it.
function session(dir, mainEntries, agents) {
  const main = writeTranscript(dir, 'sess-1.jsonl', mainEntries);
  const subagents = path.join(dir, 'sess-1', 'subagents');
  fs.mkdirSync(subagents, { recursive: true });
  const stop = {};
  for (const [id, meta, entries] of agents) {
    const file = writeTranscript(subagents, `agent-${id}.jsonl`, entries);
    fs.writeFileSync(path.join(subagents, `agent-${id}.meta.json`), JSON.stringify(meta));
    stop[id] = { ...sub(file, meta.agentType, id), transcript_path: main };
  }
  return stop;
}
const spawns = (toolUseId) => ({ type: 'tool_use', id: toolUseId, name: 'Agent', input: { prompt: SECRET } });
const helperEntries = [typed(`Find the thing. ${SECRET}`, 0, { origin: undefined, isSidechain: true }), msg('h1', [9, 0, 0, 9])];
const booked = (dir) => events(dir).map((e) => [e.role, e.agent_type, e.spawned_by, e.agent_id, e.output_tokens]);

test('a helper with no TICKET_ID takes the ticket of the role agent that spawned it', () => {
  const dir = repo();
  const stop = session(dir, [typed('hello'), msg('root', [1, 0, 0, 1])], [
    ['exec', { agentType: 'concertino-executor', toolUseId: 'toolu_a', spawnDepth: 1 }, [prompt(), msg('e1', [1, 0, 0, 1], { block: spawns('toolu_b') })]],
    ['help', { agentType: 'Explore', toolUseId: 'toolu_b', spawnDepth: 2, parentAgentId: 'exec' }, helperEntries],
    ['deeper', { agentType: 'general-purpose', toolUseId: 'toolu_c', spawnDepth: 3, parentAgentId: 'help' }, helperEntries.map((e) => (e.message.id ? msg('h2', [2, 0, 0, 2]) : e))],
  ]);
  fire(dir, stop.help);
  fire(dir, stop.deeper);
  assert.deepEqual(booked(dir), [['script', 'Explore', 'executor', 'help', 9], ['script', 'general-purpose', 'executor', 'deeper', 2]]);
});

test('a helper spawned by an inline main session takes the segment that holds the call', () => {
  const dir = repo(['CON-1', 'CON-2']);
  const stop = session(dir, [
    command('concertino-deliver', 'CON-1 --inline', 1), msg('a', [1, 0, 0, 1], { s: 2, block: spawns('toolu_a') }),
    msg('s', [1, 0, 0, 1], { s: 3, block: bash('scripts/concertino/setup-worktree.sh CON-2 b') }),
    msg('b', [1, 0, 0, 1], { s: 4, block: spawns('toolu_b') }),
  ], [
    ['first', { agentType: 'Explore', toolUseId: 'toolu_a', spawnDepth: 1 }, helperEntries],
    ['second', { agentType: 'Explore', toolUseId: 'toolu_b', spawnDepth: 1 }, helperEntries],
  ]);
  fire(dir, stop.first);
  fire(dir, stop.second);
  assert.deepEqual(booked(dir), [['script', 'Explore', 'orchestrator', 'first', 9]]);
  assert.deepEqual(events(dir, 'CON-2').map((e) => [e.spawned_by, e.agent_id]), [['orchestrator', 'second']]);
});

test('a helper with no spawner evidence records nothing', () => {
  const dir = repo();
  const stop = session(dir, [typed('TICKET talk'), msg('a', [1, 0, 0, 1], { block: spawns('toolu_a') })], [
    ['ordinary', { agentType: 'Explore', toolUseId: 'toolu_a', spawnDepth: 1 }, helperEntries],
    ['orphan', { agentType: 'Explore', toolUseId: 'toolu_b', spawnDepth: 2, parentAgentId: 'gone' }, helperEntries],
    ['path', { agentType: 'Explore', toolUseId: 'toolu_c', spawnDepth: 2, parentAgentId: '../../x' }, helperEntries],
  ]);
  for (const payload of Object.values(stop)) fire(dir, payload);
  assert.deepEqual(booked(dir), []);
});

test('a setup-worktree.sh call naming no run directory does not switch the segment', () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [
    command('concertino-deliver', 'CON-1'), msg('a', [1, 0, 0, 1]),
    msg('b', [2, 0, 0, 2], { block: bash('grep -n setup-worktree.sh v2') }), msg('c', [4, 0, 0, 4]),
  ]);
  fire(dir, main(p));
  assert.deepEqual(totals(dir), [7, 0, 0, 7]);
});

const eventLog = (dir, ticket, list) => fs.appendFileSync(path.join(dir, '.concertino', 'runs', ticket, 'events.jsonl'),
  list.map((e) => JSON.stringify(Object.assign({ ticket }, e))).join('\n') + '\n');
const readLog = (dir, ticket) => fs.readFileSync(path.join(dir, '.concertino', 'runs', ticket, 'events.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));
const metricsOf = (dir) => computeTokenMetrics([{ ticket: 'CON-1', events: readLog(dir, 'CON-1') }], readUsageTraces(dir));
const resumePrompt = (text) => typed(text, 0, { origin: undefined, isSidechain: true });
const RESUMED = `RESUME — do not start over. The ticket is CON-1. ${SECRET}`;

// A delivered run of CON-1, a first orchestrator and one record per role, then
// a re-spawned orchestrator with these entries.
function resumed(entries, tickets = ['CON-1']) {
  const dir = repo(tickets);
  eventLog(dir, 'CON-1', [{ t: T0, kind: 'run.start', speed: 'default' }]);
  fire(dir, sub(writeTranscript(dir, 'first.jsonl', [prompt(), msg('o1', [1, 0, 0, 10], { s: 1 })]), 'concertino-orchestrator', 'orch-1'));
  for (const role of ['executor', 'evaluator', 'skeptic']) {
    fire(dir, sub(writeTranscript(dir, role + '.jsonl', [prompt(), msg(role, [1, 0, 0, 10], { s: 2 })]), 'concertino-' + role, role));
  }
  const second = writeTranscript(dir, 'second.jsonl', entries);
  fire(dir, sub(second, 'concertino-orchestrator', 'orch-2'));
  eventLog(dir, 'CON-1', [{ t: T0 + 100000, kind: 'run.end', status: 'delivered' }]);
  return { dir, second };
}
const work = (block) => [resumePrompt(RESUMED), msg('o2', [1000, 0, 0, 1000], { s: 50, block })];

test('a re-spawned orchestrator is attributed by its own calls and paths, and counted', () => {
  const evidence = {
    'emit-event call': bash('cd /x && scripts/concertino/emit-event.sh phase.enter \\\n  ticket=CON-1 role=orchestrator phase=Delivery'),
    'worktree path': bash('git -C .concertino/worktrees/feature/v2/CON-1 status'),
    'workflow-state path': { type: 'tool_use', name: 'Read', input: { file_path: '/x/.concertino/worktrees/feature/a/CON-1/openspec/changes/a/workflow-state.md' } },
  };
  for (const [name, block] of Object.entries(evidence)) {
    const m = metricsOf(resumed(work(block)).dir);
    assert.equal(m.complete, 1, name);
    assert.equal(m.byRole.orchestrator.output, 1010, name);
    assert.equal(m.unattributed.agents, 0, name);
  }
});

test('a re-spawned orchestrator with no ticket leaves a trace, and the ticket is unknown', () => {
  const lost = {
    'prose only': work({ type: 'text', text: SECRET }),
    'two tickets named': work(bash('scripts/concertino/emit-event.sh phase.enter ticket=CON-1; scripts/concertino/emit-event.sh phase.enter ticket=CON-2')),
    'no run directory': [resumePrompt('TICKET_ID=CON-77. go'), msg('o2', [1000, 0, 0, 1000], { s: 50 })],
  };
  for (const [name, entries] of Object.entries(lost)) {
    const { dir } = resumed(entries, ['CON-1', 'CON-2']);
    const file = path.join(dir, '.concertino', 'usage-unattributed.jsonl');
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes(SECRET), name);
    assert.deepEqual(JSON.parse(raw), {
      agent_id: 'orch-2', role: 'orchestrator', input_tokens: 1000, cache_creation_tokens: 0, cache_read_tokens: 0, output_tokens: 1000,
      first: T0, last: T0 + 50000,
    }, name);
    const m = metricsOf(dir);
    assert.deepEqual([m.complete, m.unknown, m.average], [0, 1, null], name);
    assert.deepEqual(m.unattributed, { agents: 1, tickets: ['CON-1'] }, name);
  }
});

test('every role agent with no assignment is attributed by the one ticket its own evidence names', () => {
  const tree = '.concertino/worktrees/feature/a/CON-1';
  const shapes = {
    'worktree path in the prompt': [resumePrompt(`WORKTREE_PATH=/x/${tree}. ${SECRET}`), msg('m', [1, 0, 0, 1])],
    'worktree path in a command': [resumePrompt('review it'), msg('m', [1, 0, 0, 1], { block: bash(`git -C ${tree} diff`) })],
    'workflow-state path read': [resumePrompt('review it'), msg('m', [1, 0, 0, 1], { block: { type: 'tool_use', name: 'Read', input: { file_path: `/x/${tree}/openspec/changes/a/workflow-state.md` } } })],
    'emit-event call': [resumePrompt('review it'), msg('m', [1, 0, 0, 1], { block: bash('scripts/concertino/emit-event.sh verdict ticket=CON-1 role=skeptic') })],
  };
  for (const role of ['executor', 'evaluator', 'skeptic', 'auditor']) {
    for (const [name, entries] of Object.entries(shapes)) {
      const dir = repo(['CON-1', 'CON-2']);
      fire(dir, sub(writeTranscript(dir, 'a.jsonl', entries), 'concertino-' + role));
      assert.deepEqual(events(dir).map((e) => e.role), [role], `${role}, ${name}`);
      assert.ok(!fs.existsSync(path.join(dir, '.concertino', 'usage-unattributed.jsonl')), name);
    }
  }
});

test('an assignment wins, and two tickets named leave a role agent unattributed and traced', () => {
  const other = msg('m', [1, 0, 0, 1], { block: bash('git -C .concertino/worktrees/feature/b/CON-2 log') });
  const assigned = repo(['CON-1', 'CON-2']);
  fire(assigned, sub(writeTranscript(assigned, 'a.jsonl', [prompt(), other]), 'concertino-skeptic'));
  assert.equal(events(assigned, 'CON-1').length, 1);
  assert.equal(events(assigned, 'CON-2').length, 0);

  const two = repo(['CON-1', 'CON-2']);
  const entries = [resumePrompt('compare .concertino/worktrees/feature/a/CON-1 with the other'), other];
  fire(two, sub(writeTranscript(two, 'a.jsonl', entries), 'concertino-skeptic', 'sk-1'));
  assert.equal(events(two, 'CON-1').length + events(two, 'CON-2').length, 0);
  const [line] = readUsageTraces(two);
  assert.deepEqual([line.agent_id, line.role, line.output_tokens], ['sk-1', 'skeptic', 1]);
});

test('a later firing that attributes the agent clears its trace; other agents leave none', () => {
  const { dir, second } = resumed(work({ type: 'text', text: 'x' }));
  assert.equal(metricsOf(dir).complete, 0);
  append(second, [msg('o3', [1, 0, 0, 1], { s: 60, block: bash('scripts/concertino/emit-event.sh phase.enter ticket=CON-1') })]);
  fire(dir, sub(second, 'concertino-orchestrator', 'orch-2'));
  const m = metricsOf(dir);
  assert.deepEqual([m.complete, m.unattributed.agents], [1, 0]);
  assert.equal(m.byRole.orchestrator.output, 1011);

  const other = repo();
  for (const type of ['Explore', 'executor']) {
    fire(other, sub(writeTranscript(other, 'a.jsonl', [resumePrompt('go'), msg('m', [1, 0, 0, 1])]), type));
  }
  assert.ok(!fs.existsSync(path.join(other, '.concertino', 'usage-unattributed.jsonl')));
});

test('a stack orchestrator stays booked to its stack when it names its members', () => {
  const dir = repo(['CON-1', 'CON-2', 'STACK-1', 'STACK-2']);
  const inStack = (n) => bash(`git -C .concertino/worktrees/stack/STACK-${n}/work log`);
  const p = writeTranscript(dir, 'a.jsonl', [resumePrompt('STACK=CON-1,CON-2. Deliver it.'), msg('a', [1, 0, 0, 1], { block: inStack(1) })]);
  fire(dir, sub(p, 'concertino-orchestrator'));
  append(p, [
    msg('b', [2, 0, 0, 2], { block: bash('scripts/concertino/cleanup.sh --phase4 /r/.concertino/worktrees/feature/a/CON-1 1 2 CON-1') }),
    msg('c', [4, 0, 0, 4], { block: inStack(2) }),
  ]);
  fire(dir, sub(p, 'concertino-orchestrator'));
  assert.deepEqual(totals(dir, 'STACK-1'), [7, 0, 0, 7]);
  assert.equal(events(dir, 'CON-1').length + events(dir, 'STACK-2').length, 0);
  assert.ok(!fs.existsSync(path.join(dir, '.concertino', 'usage-unattributed.jsonl')));
});

test('a stack reviewer is booked to the stack by its TICKET_ID', () => {
  const dir = repo(['STACK-1']);
  fire(dir, sub(writeTranscript(dir, 'a.jsonl', [prompt('TICKET_ID=STACK-1, STACK=CON-1,CON-2'), msg('a', [1, 0, 0, 1])]), 'concertino-evaluator'));
  assert.deepEqual(events(dir, 'STACK-1').map((e) => e.role), ['evaluator']);
});

test('usage from before the run directory exists is picked up later', () => {
  const dir = repo([]);
  fs.mkdirSync(path.join(dir, '.concertino', 'runs'), { recursive: true });
  const p = writeTranscript(dir, 'a.jsonl', [command('concertino-deliver', 'CON-1'), msg('a', [1, 2, 3, 4])]);
  fire(dir, main(p));
  assert.equal(events(dir).length, 0);
  fs.mkdirSync(path.join(dir, '.concertino', 'runs', 'CON-1'));
  fire(dir, main(p));
  assert.deepEqual(totals(dir), [1, 2, 3, 4]);
});

test('an unrelated session, a bad payload and a path-shaped ticket record nothing', () => {
  const dir = repo();
  const p = writeTranscript(dir, 'a.jsonl', [typed('TICKET talk'), msg('a', [1, 0, 0, 1])]);
  fire(dir, main(p));
  fire(dir, main(path.join(dir, 'missing.jsonl')));
  fire(dir, sub(writeTranscript(dir, 'b.jsonl', [prompt(), msg('a', [1, 0, 0, 1])])), { CONCERTINO_TICKET: '../../x1' });
  execFileSync(SCRIPT, [], { cwd: dir, env: ENV, input: 'not json' });
  assert.deepEqual(fs.readdirSync(path.join(dir, '.concertino', 'runs', 'CON-1')), []);
});

test('the main checkout comes from CLAUDE_PROJECT_DIR when the cwd is elsewhere', () => {
  const dir = repo();
  const elsewhere = mkTmpDir('concertino-usage-cwd-');
  const p = writeTranscript(elsewhere, 'a.jsonl', [prompt(), msg('m1', [1, 0, 0, 1])]);
  fire(elsewhere, sub(p), { CLAUDE_PROJECT_DIR: dir });
  assert.deepEqual(totals(dir), [1, 0, 0, 1]);
});
