'use strict';

// CON-361: the join of spawns, resumes and returns, the outcome read from a
// sub-agent transcript, the SubagentStop record, the missing-fact check and the
// gate fill. Every name and ticket here is made up.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { mkTmpDir } = require('./support/tmp');
const { joinAgents, missingFacts } = require('../core/scripts/lib/run-facts.cjs');
const { outcomeOf } = require('../core/scripts/lib/usage.cjs');
const { reduce } = require('../lib/ui/reducer');

const fold = (events) => reduce(new Map([['CON-1', { events, malformed: 0 }]]), [], 10)[0];

const SCRIPTS = path.join(__dirname, '..', 'core', 'scripts');
const SECRET = 'PRIVATE-TRANSCRIPT-TEXT';

// A small environment built by name: what git, bash and node need.
const ENV = { PATH: process.env.PATH, HOME: process.env.HOME };

let t = 0;
const event = (kind, more) => ({ t: ++t, kind, ...more });
const spawn = (agent, more) => event('agent.spawn', { role: 'orchestrator', agent, gate: 'final', ...more });
const resume = (agent, id, more) => event('agent.resume', { role: 'orchestrator', agent, gate: 'final', agent_id: id, ...more });
const hook = (agent, id, outcome = 'finished') => event('agent.return', { role: 'script', agent, agent_id: id, outcome });
const backstop = (agent, more) => event('agent.return', { role: 'orchestrator', agent, outcome: 'error', ...more });
const shape = (events) => joinAgents(events).map((s) => [s.id, s.closed, s.outcome]);

test('a killed spawn stays out when a later errored spawn is recorded by hook and backstop', () => {
  for (const returns of [[hook('executor', 'b', 'error'), backstop('executor')], [backstop('executor'), hook('executor', 'b', 'error')]]) {
    assert.deepEqual(shape([spawn('executor'), spawn('executor'), ...returns]), [[null, false, null], ['b', true, 'error']]);
  }
});

test('the hook outcome wins over an earlier backstop on a resume with the right id', () => {
  const events = [spawn('executor'), hook('executor', 'a'), resume('executor', 'a'), backstop('executor', { agent_id: 'a' }), hook('executor', 'a', 'finished')];
  assert.deepEqual(shape(events), [['a', true, 'finished'], ['a', true, 'finished']]);
});

test('a resume with no id, or one nothing returned with, is closed by the return', () => {
  for (const id of [undefined, 'never-returned']) {
    const events = [spawn('executor'), hook('executor', 'a'), resume('executor', id), hook('executor', 'a')];
    assert.deepEqual(shape(events)[1], ['a', true, 'finished']);
    assert.equal(missingFacts(events).filter((g) => g.includes('agent_id')).length, 1);
  }
});

test('a resume with a stale id stays open and is named', () => {
  const events = [spawn('executor'), hook('executor', 'a'), spawn('executor'), hook('executor', 'b'), resume('executor', 'a'), hook('executor', 'b')];
  assert.deepEqual(shape(events)[2], ['a', false, null]);
  assert.match(missingFacts(events).join('\n'), /return for agent\.resume of executor/);
});

test('two parallel spawns both close, and a second stop closes nothing', () => {
  const two = [spawn('skeptic'), spawn('skeptic'), hook('skeptic', 'a'), hook('skeptic', 'b')];
  assert.deepEqual(shape(two).map((s) => s[1]), [true, true]);
  const stops = [spawn('evaluator'), spawn('evaluator'), hook('evaluator', 'b'), hook('evaluator', 'b')];
  assert.deepEqual(shape(stops), [[null, false, null], ['b', true, 'finished']]);
});

test('a complete run has no gaps', () => {
  const events = [
    event('run.start', { harness: 'claude-code' }),
    spawn('executor'), hook('executor', 'a'),
    event('escalation.raised', { escalation_id: 'e1', sub_questions: '[{"question":"q1"},{"question":"q2"}]' }),
    event('escalation.answered', { escalation_id: 'e1', sub_answers: '["extend-final-gate","yes"]', answer_source: 'human' }),
    event('budget.grant', { gate: 'final', rounds: 1, reason: 'owner asked', escalation_id: 'e1' }),
    event('pr', { url: 'u' }),
    resume('executor', 'a', { reason: 'base moved' }), hook('executor', 'a'),
  ];
  assert.deepEqual(missingFacts(events), []);
});

test('each missing fact is named', () => {
  const events = [
    spawn('executor', { gate: undefined }), hook('executor', 'a'),
    event('pr', { url: 'u' }),
    resume('executor', undefined), hook('executor', 'a'),
    spawn('auditor', { gate: 'merge' }),
    event('escalation.raised', { escalation_id: 'e1', sub_questions: '[{"question":"q1"},{"question":"q2"}]' }),
    event('escalation.answered', { answer: 'extend-design-gate', answer_source: 'driver' }),
    event('budget.grant', { gate: 'final', rounds: 1 }),
  ];
  const text = missingFacts(events).join('\n');
  for (const expected of [/gate on agent\.spawn of executor/, /agent_id on agent\.resume/, /reason on agent\.resume of executor/,
    /return for agent\.spawn of auditor/, /escalation_id on the answer/, /2 of 2 sub_answers/,
    /budget\.grant for the design gate/, /reason on budget\.grant/]) {
    assert.match(text, expected);
  }
});

test('a form-hook record is not an answer', () => {
  const events = [event('escalation.raised', { escalation_id: 'e1' }), event('escalation.answered', { answer: 'extend-final-gate', answer_source: 'form-hook' })];
  assert.deepEqual(missingFacts(events), []);
});

test('without usage recording it says so once; another harness is not asked for returns', () => {
  const events = [spawn('executor'), spawn('evaluator')];
  const gaps = missingFacts(events);
  assert.equal(gaps.length, 1);
  assert.match(gaps[0], /usage recording did not run/);
  assert.deepEqual(missingFacts([event('run.start', { harness: 'codex' }), ...events]), []);
});

test('an old log is read by the check and the dashboard without throwing', () => {
  const events = [
    { t: 1, kind: 'agent.spawn', agent: 'executor', cycle: 1 },
    { t: 2, kind: 'agent.spawn' },
    { t: 3, kind: 'agent.return', verdict: 'PASS' },
    { t: 4, kind: 'escalation.raised', sub_questions: 'not json' },
    { t: 5, kind: 'escalation.answered', answer: 7 },
  ];
  assert.ok(Array.isArray(missingFacts(events)));
  assert.equal(fold(events).ticket, 'CON-1');
});

test('agent.return alone does not mark a run fully instrumented', () => {
  assert.equal(fold([{ t: 1, kind: 'agent.return', role: 'script' }]).telemetry, 'partial');
});

// Transcript entries, in the shape Claude Code writes them.
const asked = (text, more) => ({ entry: { type: 'user', message: { content: text }, ...more } });
const said = (content, more, id = 'm1') => ({ entry: { type: 'assistant', message: { id, content }, ...more } });
const textBlock = { type: 'text', text: SECRET };
const toolBlock = (name) => ({ type: 'tool_use', name, input: {} });

test('outcome: finished, error and empty', () => {
  assert.equal(outcomeOf([asked('go'), said([textBlock])]), 'finished');
  assert.equal(outcomeOf([asked('go'), said([toolBlock('SubagentHandback')])]), 'finished');
  assert.equal(outcomeOf([asked('go'), said([textBlock]), said([toolBlock('Bash')])]), 'finished', 'one message, two lines');
  assert.equal(outcomeOf([asked('go'), said([textBlock], { isApiErrorMessage: true })]), 'error');
  assert.equal(outcomeOf([asked('go'), said([toolBlock('Bash')]), asked('[Request interrupted by user]')]), 'error');
  assert.equal(outcomeOf([asked('go'), said([toolBlock('Bash')])]), 'empty');
  assert.equal(outcomeOf([asked('go'), said([toolBlock('Bash')])], 'done'), 'finished');
  // A resume's prompt is isMeta with an origin: the earlier report is not this turn's.
  assert.equal(outcomeOf([asked('go'), said([textBlock]), asked('again', { isMeta: true, origin: { kind: 'coordinator' } })]), 'empty');
});

function repo() {
  const dir = mkTmpDir('concertino-facts-');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env: ENV });
  fs.mkdirSync(path.join(dir, '.concertino', 'runs', 'CON-1'), { recursive: true });
  return dir;
}
const log = (dir) => path.join(dir, '.concertino', 'runs', 'CON-1', 'events.jsonl');
const logged = (dir) => (fs.existsSync(log(dir))
  ? fs.readFileSync(log(dir), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

function stop(dir, agentType) {
  const transcript = path.join(dir, 'agent-x.jsonl');
  const lines = [
    { type: 'user', message: { content: 'TICKET_ID=CON-1' } },
    { type: 'assistant', message: { id: 'm1', content: [textBlock] } },
  ];
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  execFileSync(path.join(SCRIPTS, 'report-cost.sh'), [], {
    cwd: dir,
    env: { ...ENV, CLAUDE_CODE_SESSION_ID: 'sess-1' },
    input: JSON.stringify({ hook_event_name: 'SubagentStop', agent_id: 'x1', agent_type: agentType, agent_transcript_path: transcript }),
  });
}

test('SubagentStop records agent.return for a role agent with no new usage, and no transcript text', () => {
  const dir = repo();
  stop(dir, 'concertino-skeptic');
  const [ev] = logged(dir);
  assert.deepEqual([ev.kind, ev.role, ev.agent, ev.agent_id, ev.outcome, ev.session], ['agent.return', 'script', 'skeptic', 'x1', 'finished', 'sess-1']);
  assert.ok(!fs.readFileSync(log(dir), 'utf8').includes(SECRET));
});

test('SubagentStop records no agent.return for a helper', () => {
  const dir = repo();
  stop(dir, 'general-purpose');
  assert.deepEqual(logged(dir), []);
});

test('emit-event.sh fills the evaluator and auditor gate only when it is absent', () => {
  const dir = repo();
  const emit = (kind, ...more) => execFileSync(path.join(SCRIPTS, 'emit-event.sh'), [kind, 'ticket=CON-1', ...more], { cwd: dir, env: ENV });
  emit('agent.spawn', 'agent=evaluator');
  emit('agent.resume', 'agent=auditor');
  emit('agent.spawn', 'agent=executor');
  emit('agent.spawn', 'agent=skeptic', 'gate=design');
  assert.deepEqual(logged(dir).map((e) => e.gate), ['evaluator', 'merge', undefined, 'design']);
});

test('the command prints one line per gap and exits 0, also with no log', () => {
  const dir = repo();
  const run = () => execFileSync(process.execPath, [path.join(SCRIPTS, 'lib', 'run-facts.cjs'), dir, 'con-1'], { env: ENV, encoding: 'utf8' });
  assert.equal(run(), '');
  fs.writeFileSync(log(dir), JSON.stringify(spawn('executor', { gate: undefined })) + '\nnot json\n');
  assert.match(run(), /^RUN-FACT missing: agent returns and ids.*\nRUN-FACT missing: gate on agent\.spawn of executor/);
});
