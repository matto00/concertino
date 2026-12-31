'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { reduce } = require('../lib/ui/reducer');

// Helper: build the Map shape store.readAll() produces.
function log(ticket, events, malformed) {
  return new Map([[ticket, { events, malformed: malformed || 0 }]]);
}
const NOW = 1000000;

test('folds run.start into identity fields', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 100, kind: 'run.start', ticket: 'HEL-1', project: 'helio', role: 'script',
      branch: 'feature/panel-resize-handles/HEL-1', worktree: '/w/HEL-1',
      // an old log: `harness` and `provider` are still in it, and ignored
      dev_port: 5334, backend_port: 8334, harness: 'codex', provider: 'ollama', model: 'opus-5' },
  ]), [], NOW);

  assert.equal(run.branch, 'feature/panel-resize-handles/HEL-1');
  assert.equal(run.devPort, 5334);
  assert.equal(run.model, 'opus-5');
  assert.equal('harness' in run, false);
  assert.equal('provider' in run, false);
  assert.equal(run.startedAt, 100);
});

// --- CON-22: speed/models on run.start -------------------------------------

test('folds run.start speed and models (JSON-string-valued, per emit-event.sh) into the run', () => {
  const modelsJson = JSON.stringify({ orchestrator: 'sonnet', executor: 'haiku', evaluator: 'haiku', skeptic: 'opus', auditor: 'sonnet' });
  const [run] = reduce(log('HEL-2', [
    { t: 100, kind: 'run.start', ticket: 'HEL-2', role: 'script',
      branch: 'feature/x/HEL-2', harness: 'claude-code', speed: 'fast', models: modelsJson },
  ]), [], NOW);

  assert.equal(run.speed, 'fast');
  assert.deepEqual(run.models, { orchestrator: 'sonnet', executor: 'haiku', evaluator: 'haiku', skeptic: 'opus', auditor: 'sonnet' });
});

test('a run predating this feature has no speed/models — absent, not malformed', () => {
  const [run] = reduce(log('HEL-3', [
    { t: 100, kind: 'run.start', ticket: 'HEL-3', role: 'script', branch: 'feature/x/HEL-3', harness: 'claude-code' },
  ]), [], NOW);

  assert.equal(run.speed, null);
  assert.equal(run.models, null);
});

test('a malformed models= value degrades to absent rather than throwing', () => {
  assert.doesNotThrow(() => reduce(log('HEL-4', [
    { t: 100, kind: 'run.start', ticket: 'HEL-4', role: 'script', branch: 'feature/x/HEL-4', models: '{not valid json' },
  ]), [], NOW));
  const [run] = reduce(log('HEL-4', [
    { t: 100, kind: 'run.start', ticket: 'HEL-4', role: 'script', branch: 'feature/x/HEL-4', models: '{not valid json' },
  ]), [], NOW);
  assert.equal(run.models, null);
});

test('derives changeName from the branch middle segment', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script', branch: 'feature/panel-resize-handles/HEL-1' },
  ]), [], NOW);
  assert.equal(run.changeName, 'panel-resize-handles');
});

test('CON-364: changeName is the part before the ticket id at any depth', () => {
  for (const [branch, name] of [
    ['feature/some-description/HEL-1', 'some-description'],
    ['task/frontend/some-description/HEL-1', 'some-description'],
    ['docs/some-description/HEL-1', 'some-description'],
    ['rc/1.2.3/HEL-1', '1.2.3'],
    ['feature/two-parts', 'two-parts'],
    ['main', null],
  ]) {
    const [run] = reduce(log('HEL-1', [{ t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script', branch }]), [], NOW);
    assert.equal(run.changeName, name, branch);
  }
});

test('tracks the latest phase and cycle', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Execution', cycle: 1 },
    { t: 2, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Evaluation', cycle: 2 },
  ]), [], NOW);
  assert.equal(run.phase, 'Evaluation');
  assert.equal(run.cycle, 2);
});

test('CON-221: executor runs and evaluation cycles fold into separate fields', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', phase: 'Execution', eval_cycles: 0, executor_runs: 1 },
    { t: 2, kind: 'agent.spawn', agent: 'executor', eval_cycles: 0, executor_runs: 2 },
    { t: 3, kind: 'agent.resume', agent: 'executor', eval_cycles: 0, executor_runs: 5 },
  ]), [], NOW);
  assert.equal(run.evalCycles, 0);
  assert.equal(run.executorRuns, 5);
  assert.equal(run.cycle, null);
});

test('CON-221: an old cycle field is kept apart and never read as either counter', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'agent.resume', agent: 'executor', cycle: 5 },
  ]), [], NOW);
  assert.equal(run.cycle, 5);
  assert.equal(run.evalCycles, null);
  assert.equal(run.executorRuns, null);
});

test('keeps only the latest result per gate name', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'gate.result', ticket: 'HEL-1', role: 'script', gate: 'test', status: 'fail', duration_ms: 900 },
    { t: 2, kind: 'gate.result', ticket: 'HEL-1', role: 'script', gate: 'lint', status: 'pass', duration_ms: 100 },
    { t: 3, kind: 'gate.result', ticket: 'HEL-1', role: 'script', gate: 'test', status: 'pass', duration_ms: 800 },
  ]), [], NOW);
  assert.equal(run.gates.length, 2);
  assert.equal(run.gates.find((g) => g.name === 'test').status, 'pass');
  assert.equal(run.gates.find((g) => g.name === 'test').durationMs, 800);
});

// --- track-per-run-cost-spend: run.cost accumulation (design.md Decision 1/6,
// specs/run-cost-telemetry's accumulation + string-cost_usd requirements) ---

test('run.cost: a single event sets run.costUsd/run.tokens from null', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: '0.0234',
      input_tokens: 1000, output_tokens: 200, cache_read_tokens: 50, cache_creation_tokens: 10,
      model: 'claude-sonnet-4-5-20250929' },
  ]), [], NOW);
  assert.equal(run.costUsd, 0.0234);
  assert.deepEqual(run.tokens, { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 50, cacheCreationTokens: 10 });
});

test('run.cost: multiple events from distinct sessions SUM, never overwrite', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'orchestrator', cost_usd: '0.0234',
      input_tokens: 1000, output_tokens: 200, cache_read_tokens: 50, cache_creation_tokens: 10 },
    { t: 2, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: '0.0100',
      input_tokens: 500, output_tokens: 100, cache_read_tokens: 0, cache_creation_tokens: 0 },
  ]), [], NOW);
  assert.ok(Math.abs(run.costUsd - 0.0334) < 1e-9);
  assert.deepEqual(run.tokens, { inputTokens: 1500, outputTokens: 300, cacheReadTokens: 50, cacheCreationTokens: 10 });
});

// emit-event.sh's json_value() only auto-unquotes bare JSON integers/
// true/false — a fractional cost_usd like 0.0234 is written as the JSON
// STRING "0.0234", never the JSON number. This is the exact real shape
// (confirmed against a real emitted event during this change's tasks.md 7.2
// verification, not just this hand-constructed fixture).
test('run.cost: a string-encoded fractional cost_usd sums as a NUMBER, not string concatenation or NaN', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: '0.0234', input_tokens: 10, output_tokens: 5 },
    { t: 2, kind: 'run.cost', ticket: 'HEL-1', role: 'evaluator', cost_usd: '0.0100', input_tokens: 5, output_tokens: 2 },
  ]), [], NOW);
  assert.equal(typeof run.costUsd, 'number');
  assert.ok(!Number.isNaN(run.costUsd));
  assert.ok(Math.abs(run.costUsd - 0.0334) < 1e-9, `expected ~0.0334, got ${run.costUsd}`);
});

test('run.cost: a run with one event carrying cost_usd and one without sums only the carried one, tokens still summed for both', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: '0.05', input_tokens: 10, output_tokens: 5 },
    // Unrecognized model — report-cost.sh omits cost_usd entirely (design.md
    // Decision 4), never emits "0".
    { t: 2, kind: 'run.cost', ticket: 'HEL-1', role: 'evaluator', input_tokens: 20, output_tokens: 8 },
  ]), [], NOW);
  assert.equal(run.costUsd, 0.05);
  assert.deepEqual(run.tokens, { inputTokens: 30, outputTokens: 13, cacheReadTokens: 0, cacheCreationTokens: 0 });
});

test('run.cost: a malformed (non-numeric) cost_usd leaves costUsd null, never throws or produces NaN', () => {
  assert.doesNotThrow(() => reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: 'not-a-number', input_tokens: 10, output_tokens: 5 },
  ]), [], NOW));
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.cost', ticket: 'HEL-1', role: 'executor', cost_usd: 'not-a-number', input_tokens: 10, output_tokens: 5 },
  ]), [], NOW);
  assert.equal(run.costUsd, null);
  assert.equal(run.tokens.inputTokens, 10);
});

test('run.cost: a run with no run.cost events at all keeps costUsd/tokens null', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script', branch: 'feature/x/HEL-1' },
  ]), [], NOW);
  assert.equal(run.costUsd, null);
  assert.equal(run.tokens, null);
});

test('run.cost is classified TIER2_KINDS: a run with only run.start + run.cost is telemetry "partial"', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script', branch: 'feature/x/HEL-1' },
    { t: 2, kind: 'run.cost', ticket: 'HEL-1', role: 'orchestrator', cost_usd: '0.01', input_tokens: 1, output_tokens: 1 },
  ]), [], NOW);
  assert.equal(run.telemetry, 'partial');
});

test('events are folded in timestamp order even when the file is not', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 30, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Delivery' },
    { t: 10, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Planning' },
  ]), [], NOW);
  assert.equal(run.phase, 'Delivery');
});

test('a pending escalation makes the run need you', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'add zod?', options: 'approve,deny' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'needs-you');
  assert.deepEqual(run.escalation.options, ['approve', 'deny']);
});

test('an escalation.raised with context populates run.escalation.context', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'add zod?', options: 'approve,deny',
      context: 'package zod@3.23.0, imported by lib/ui/ticket.js' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.context, 'package zod@3.23.0, imported by lib/ui/ticket.js');
  assert.equal(run.escalation.contextTruncated, false);
  assert.equal(run.escalation.contextRef, null);
});

test('an escalation.raised with truncated context carries the ref', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny',
      context: 'truncated text… [truncated, 40 of 6000 bytes shown — full context: /r/evidence/escalation-context-1.txt]',
      context_truncated: true,
      context_ref: '/r/evidence/escalation-context-1.txt' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.contextTruncated, true);
  assert.equal(run.escalation.contextRef, '/r/evidence/escalation-context-1.txt');
});

test('an escalation.raised with no context yields context: null and no truncation flag', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.context, null);
  assert.equal(run.escalation.contextTruncated, false);
  assert.equal(run.escalation.contextRef, null);
});

// CON-188 task 5.3
test('an escalation.raised carrying an escalation_id surfaces it on run.escalation', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny', escalation_id: 'HEL-1-1000-abc123' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.escalationId, 'HEL-1-1000-abc123');
});

test('an escalation.raised with no escalation_id (pre-CON-188 event) leaves escalationId null', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.escalationId, null);
});

test('resolution still clears run.escalation (and its escalationId) exactly as before', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny', escalation_id: 'HEL-1-1000-abc123' },
    { t: 2, kind: 'escalation.answered', ticket: 'HEL-1', role: 'orchestrator',
      answer: 'approve', escalation_id: 'HEL-1-1000-abc123' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation, null);
});

// --- CON-46: multi-part sub_questions ---------------------------------

test('an escalation.raised with sub_questions parses it into run.escalation.subQuestions', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      sub_questions: JSON.stringify([
        { question: 'Keep foo?', options: ['yes', 'no'] },
        { question: 'Rename bar?', options: ['rename', 'keep'] },
      ]) },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.deepEqual(run.escalation.subQuestions, [
    { question: 'Keep foo?', options: ['yes', 'no'] },
    { question: 'Rename bar?', options: ['rename', 'keep'] },
  ]);
});

test('an escalation.raised with a malformed sub_questions degrades to absent, never throws', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny', sub_questions: 'not valid json' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.subQuestions, undefined);
  assert.equal(run.escalation.question, 'q');
});

test('an escalation.raised with no sub_questions at all leaves run.escalation.subQuestions undefined', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'q', options: 'approve,deny' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.subQuestions, undefined);
});

test('an escalation.answered clears run.escalation for a multi-part escalation exactly as it does for single-question', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      sub_questions: JSON.stringify([{ question: 'Keep foo?', options: ['yes', 'no'] }]) },
    { t: 2, kind: 'escalation.answered', ticket: 'HEL-1', role: 'orchestrator', sub_answers: '["yes"]' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation, null);
});

// --- CON-156 (cycle 2, finding 2): escalation.malformed is advisory only,
// never a resolution ---------------------------------------------------

test('escalation.malformed sets run.escalation.malformedReason but does NOT clear the escalation', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      sub_questions: JSON.stringify([
        { question: 'a?', options: ['y', 'n'] },
        { question: 'b?', options: ['y', 'n'] },
      ]) },
    { t: 2, kind: 'escalation.malformed', ticket: 'HEL-1', role: 'script',
      reason: 'subAnswers is missing or not an array (expected an array of 2 answers, one per sub-question)' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.notEqual(run.escalation, null);
  assert.equal(run.escalation.malformedReason,
    'subAnswers is missing or not an array (expected an array of 2 answers, one per sub-question)');
  assert.equal(run.status, 'needs-you');
});

test('a fresh escalation.raised starts with no carried-over malformedReason', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q1' },
    { t: 2, kind: 'escalation.malformed', ticket: 'HEL-1', role: 'script', reason: 'bad shape' },
    { t: 3, kind: 'escalation.answered', ticket: 'HEL-1', role: 'human', answer: 'approve' },
    { t: 4, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q2' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation.question, 'q2');
  assert.equal(run.escalation.malformedReason, null);
});

test('escalation.malformed with no live escalation to attach to is dropped, never throws', () => {
  assert.doesNotThrow(() => reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.malformed', ticket: 'HEL-1', role: 'script', reason: 'bad shape' },
  ]), [], NOW));
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.malformed', ticket: 'HEL-1', role: 'script', reason: 'bad shape' },
  ]), [], NOW);
  assert.equal(run.escalation, null);
});

test('an answered escalation clears it', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q' },
    { t: 2, kind: 'escalation.answered', ticket: 'HEL-1', role: 'human', answer: 'approve' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.escalation, null);
  assert.equal(run.status, 'running');
});

test('a BLOCKER verdict needs you', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'evaluator', verdict: 'BLOCKER', ref: 'r.md' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'needs-you');
});

test('a dead window with no run.end is failed, not running', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Execution' },
  ]), [{ ticket: 'HEL-1', alive: false, idleMs: 0 }], NOW);
  assert.equal(run.status, 'failed');
});

test('an escalation on a delivered run is stale, with no window at all', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
  ]), [], NOW);
  assert.equal(run.status, 'done');
  assert.equal(run.escalationStale, true);
});

test('a run with no window and no run.end is unknown', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Planning' },
  ]), [], NOW);
  assert.equal(run.status, 'unknown');
});

test('a dead window holding an escalation marks it stale', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q' },
  ]), [{ ticket: 'HEL-1', alive: false, idleMs: 0 }], NOW);
  assert.equal(run.status, 'failed');
  assert.equal(run.escalationStale, true);
});

test('run.end delivered is done', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
  ]), [], NOW);
  assert.equal(run.status, 'done');
  assert.equal(run.elapsedMs, 8);
});

// --- CON-182: run.end status=escalated is not terminal --------------------
// An escalated run.end marks an orchestrator pausing on a circuit-breaker
// escalation, not the run ending — the same run typically resumes once the
// human answers, sometimes without ever writing a new run.start. Before this
// fix, deriveStatus() treated ANY endStatus as terminal (delivered -> done,
// anything else -> failed), which reported a live, resuming run as FAILED
// the moment its window looked dead. This replays the real (trimmed)
// HEL-1080 sequence: escalation raised, an earlier answer discarded, run.end
// status=escalated, then escalation.answered with no further run.end and no
// window info at all (the exact "nothing is watching" incident shape).
test('HEL-1080 replay: an escalated-then-answered run.end with no window info is unknown, not failed', () => {
  const [run] = reduce(log('HEL-1080', [
    { t: 1789145631658, kind: 'run.start', ticket: 'HEL-1080', role: 'script' },
    { t: 1789155229076, kind: 'escalation.raised', ticket: 'HEL-1080', role: 'orchestrator', question: 'q' },
    { t: 1789155229083, kind: 'escalation.answer_discarded', ticket: 'HEL-1080', role: 'orchestrator' },
    { t: 1789155241354, kind: 'run.end', ticket: 'HEL-1080', role: 'orchestrator', status: 'escalated' },
    { t: 1789155343378, kind: 'escalation.answered', ticket: 'HEL-1080', role: 'orchestrator' },
  ]), [], NOW);
  assert.notEqual(run.status, 'failed');
  assert.notEqual(run.status, 'done');
  assert.equal(run.status, 'unknown');
});

test('HEL-1080 replay: with a live window, the escalated-then-answered run reports running', () => {
  const [run] = reduce(log('HEL-1080', [
    { t: 1789145631658, kind: 'run.start', ticket: 'HEL-1080', role: 'script' },
    { t: 1789155229076, kind: 'escalation.raised', ticket: 'HEL-1080', role: 'orchestrator', question: 'q' },
    { t: 1789155241354, kind: 'run.end', ticket: 'HEL-1080', role: 'orchestrator', status: 'escalated' },
    { t: 1789155343378, kind: 'escalation.answered', ticket: 'HEL-1080', role: 'orchestrator' },
  ]), [{ ticket: 'HEL-1080', alive: true, idleMs: 0 }], NOW);
  assert.notEqual(run.status, 'failed');
  assert.equal(run.status, 'running');
});

test('a genuinely dead window after an escalated (unresumed) run.end still fails', () => {
  const [run] = reduce(log('HEL-1080', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1080', role: 'script' },
    { t: 2, kind: 'escalation.raised', ticket: 'HEL-1080', role: 'orchestrator', question: 'q' },
    { t: 3, kind: 'run.end', ticket: 'HEL-1080', role: 'orchestrator', status: 'escalated' },
  ]), [{ ticket: 'HEL-1080', alive: false, idleMs: 0 }], NOW);
  // No window at all -> 'unknown' above; a CONFIRMED-dead window is a
  // stronger, more actionable signal and still reports failed, same as the
  // pre-existing "dead window with no run.end is failed" case.
  assert.equal(run.status, 'failed');
});

test('a real (status=delivered) run.end is still terminal even with no window', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
  ]), [], NOW);
  assert.equal(run.status, 'done');
});

test("CON-121's manual abandoned-stale marker is still terminal (failed)", () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'script', status: 'abandoned-stale' },
  ]), [], NOW);
  assert.equal(run.status, 'failed');
});

test('the LAST run.end wins: escalated followed by a later delivered run.end reports done', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'escalated' },
    { t: 3, kind: 'escalation.answered', ticket: 'HEL-1', role: 'orchestrator' },
    { t: 4, kind: 'run.end', ticket: 'HEL-1', role: 'script', status: 'delivered' },
  ]), [], NOW);
  assert.equal(run.status, 'done');
});

// Cold review (cycle 2): a run.start emitted AFTER a real terminal run.end
// means the ticket was genuinely re-run — the dashboard must not keep
// showing it as permanently 'done' from its FIRST delivery.
test('a run.start after a delivered run.end (re-run) reports live again, not done', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'run.end', ticket: 'HEL-1', role: 'script', status: 'delivered' },
    { t: 3, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.notEqual(run.status, 'done');
  assert.equal(run.status, 'running');
  assert.equal(run.endStatus, null);
  assert.equal(run.endedAt, null);
});

test('telemetry tier is full when semantic events are present', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Planning' },
  ]), [], NOW);
  assert.equal(run.telemetry, 'full');
});

test('telemetry tier is partial with script events only', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'gate.result', ticket: 'HEL-1', role: 'script', gate: 'test', status: 'pass' },
  ]), [], NOW);
  assert.equal(run.telemetry, 'partial');
  assert.equal(run.phase, null);
});

test('a window with no event log at all still produces a run', () => {
  const runs = reduce(new Map(), [{ ticket: 'HEL-9', alive: true, idleMs: 660000 }], NOW);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].telemetry, 'none');
  assert.equal(runs[0].status, 'running');
  assert.equal(runs[0].window.idleMs, 660000);
});

test('malformed count is carried through to the run', () => {
  const [run] = reduce(log('HEL-1', [{ t: 1, kind: 'note', ticket: 'HEL-1', role: 'script' }], 3), [], NOW);
  assert.equal(run.malformed, 3);
});

// --- CON-77: run.spawn / spawnedAt / startingMs ----------------------------

test('a run whose only event is run.spawn reports no telemetry with spawnedAt set', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 500, kind: 'run.spawn', ticket: 'HEL-1', project: 'helio', role: 'dashboard' },
  ]), [], NOW);
  assert.equal(run.telemetry, 'none');
  assert.equal(run.spawnedAt, 500);
  assert.equal(run.startedAt, null);
});

test('startingMs reflects now - spawnedAt while startedAt is still null', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 500, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
  ]), [], NOW);
  assert.equal(run.startingMs, NOW - 500);
});

test('startingMs reverts to null once run.start also lands', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 500, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
    { t: 700, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
  ]), [], NOW);
  assert.equal(run.startingMs, null);
  assert.equal(run.startedAt, 700);
  assert.equal(run.elapsedMs, NOW - 700);
});

// --- CON-3: an unrecognised phase.enter value is rejected, not applied ------

test('an unrecognised phase value does not set run.phase and increments run.malformed', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Phase 2', cycle: 1 },
  ]), [], NOW);
  assert.equal(run.phase, null);
  assert.equal(run.malformed, 1);
});

// --- CON-48: a live escalation raised after run.end is not stale, and wins
// the needs-you status over the endStatus done/failed short-circuit, for as
// long as the window is confirmed alive. ------------------------------------

test('run.end (delivered) followed by a live escalation, window alive: not stale, needs-you', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
    { t: 10, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'Want a follow-up ticket for the sync drift, or leave it for now?',
      options: 'open-ticket,leave-it' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);

  assert.equal(run.escalationStale, false);
  assert.equal(run.status, 'needs-you');
});

test('once that same follow-up escalation is answered, status reverts to done', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
    { t: 10, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator',
      question: 'Want a follow-up ticket for the sync drift, or leave it for now?',
      options: 'open-ticket,leave-it' },
    { t: 20, kind: 'escalation.answered', ticket: 'HEL-1', role: 'human', answer: 'leave-it' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);

  assert.equal(run.escalation, null);
  assert.equal(run.status, 'done');
});

test('run.end followed by escalation.raised with no window data at all is still stale (regression guard)', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
    { t: 10, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q' },
  ]), [], NOW);

  assert.equal(run.escalationStale, true);
  assert.equal(run.status, 'done');
});

test('a valid phase.enter following an unrecognised one still applies correctly', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Phase 2', cycle: 1 },
    { t: 2, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Execution', cycle: 1 },
  ]), [], NOW);
  assert.equal(run.phase, 'Execution');
  assert.equal(run.malformed, 1);
});

test('a dropped envelope-malformed line and a rejected-phase event both count toward malformed, but only the phase.enter event appears in run.events', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Phase 2' },
  ], 1), [], NOW);
  assert.equal(run.malformed, 2);
  assert.equal(run.events.length, 1);
  assert.equal(run.events[0].kind, 'phase.enter');
});

// CON-182: these tests below use status: 'abandoned-stale' as their generic
// "some non-delivered terminal status" placeholder (previously 'escalated',
// before that string got its own special, non-terminal meaning — see the
// HEL-1080-replay tests above). Unlike the earlier 'aborted' placeholder
// (cold-review finding, cycle 2: a status no emitter ever writes makes the
// fixture untruthful), 'abandoned-stale' is a REAL status something in this
// system actually writes — the fleet-driver's manual marker for a
// confirmed-dead run (CON-121, .claude/skills/concertino-fleet-driver/
// SKILL.md) — so these fixtures now describe a real, if incidental, event
// shape rather than an invented one. It still stands in for "any terminal
// status other than delivered", which is all these CON-98 tests are
// actually about.
test('runs sort attention-first', () => {
  const events = new Map([
    ['HEL-DONE', { events: [{ t: 1, kind: 'run.end', ticket: 'HEL-DONE', role: 'orchestrator', status: 'delivered' }], malformed: 0 }],
    ['HEL-RUN',  { events: [{ t: 2, kind: 'phase.enter', ticket: 'HEL-RUN', role: 'orchestrator', phase: 'Execution' }], malformed: 0 }],
    ['HEL-ESC',  { events: [{ t: 3, kind: 'escalation.raised', ticket: 'HEL-ESC', role: 'orchestrator', question: 'q' }], malformed: 0 }],
    ['HEL-FAIL', { events: [{ t: 4, kind: 'run.end', ticket: 'HEL-FAIL', role: 'orchestrator', status: 'abandoned-stale' }], malformed: 0 }],
  ]);
  const windows = [
    { ticket: 'HEL-RUN', alive: true, idleMs: 0 },
    { ticket: 'HEL-ESC', alive: true, idleMs: 0 },
  ];
  const runs = reduce(events, windows, NOW);
  // Pins STATUS_ORDER (lib/ui/reducer.js) group-for-group against
  // buildSections' canonical section order (lib/ui/screens/fleet.js):
  // needs-you, failed, running, done. watch.js's `runs[selected]` attach
  // logic relies on this array's order matching the fleet screen's render
  // order — if a future reorder changes one without the other, this is the
  // test that should catch it before it becomes a "attached to the wrong
  // run" bug.
  assert.deepEqual(runs.map((r) => r.ticket), ['HEL-ESC', 'HEL-FAIL', 'HEL-RUN', 'HEL-DONE']);
});

// --- CON-98: run.override (design.md Decision 2) ----------------------------

test('a run.override event sets status regardless of endStatus/window (highest precedence)', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
    { t: 20, kind: 'run.override', ticket: 'HEL-1', role: 'dashboard', status: 'done' },
  ]), [], NOW);
  assert.equal(run.status, 'done');
  assert.deepEqual(run.override, { status: 'done', t: 20 });
});

test('a run.override wins even over a live escalation (mutually exclusive in practice, but ordering is unconditional)', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'escalation.raised', ticket: 'HEL-1', role: 'orchestrator', question: 'q' },
    { t: 2, kind: 'run.override', ticket: 'HEL-1', role: 'dashboard', status: 'done' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'done');
});

test('a run with no run.override event is unaffected — status derives exactly as before', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
  ]), [], NOW);
  assert.equal(run.status, 'failed');
  assert.equal(run.override, null);
});

// --- CON-98: retry-visibility (design.md Decision 3) -------------------------

test('a respawned FAILED run (run.end then a later run.spawn, window alive) reports running', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
    { t: 20, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'running');
});

test('once the respawned window dies with no new run.end, the run reverts to failed', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
    { t: 20, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
  ]), [{ ticket: 'HEL-1', alive: false, idleMs: 0 }], NOW);
  assert.equal(run.status, 'failed');
});

test('once the respawn concludes with a new run.end, the newest status wins', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
    { t: 20, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
    { t: 30, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'delivered' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'done');
});

test('a run.spawn BEFORE the run.end it is respawning is not mistaken for a retry (window alive)', () => {
  // spawnedAt (1) is earlier than endedAt (9) here — the ordinary/original
  // spawn that led to this run.end, not a later retry — so the ordinary
  // endStatus/window-liveness precedence must apply unchanged, not the
  // retry-visibility refinement.
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.spawn', ticket: 'HEL-1', role: 'dashboard' },
    { t: 9, kind: 'run.end', ticket: 'HEL-1', role: 'orchestrator', status: 'abandoned-stale' },
  ]), [{ ticket: 'HEL-1', alive: true, idleMs: 0 }], NOW);
  assert.equal(run.status, 'failed');
});

// --- CON-189/CON-187 design.md Decision 9: historical tolerance ------------
// No event predating this change carries `category`, and some carry a
// malformed `head_sha` (three known in the corpus). Neither field is read
// by the reducer at all — it folds only role/verdict/ref (see applyEvent's
// 'verdict' case) — so a historical event lacking/malforming either must
// still render without throwing and reach the same fold outcome as before.

test('a historical verdict with no category still folds (renders without throwing)', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'evaluator', verdict: 'PASS', ref: 'r.md' },
  ]), [], NOW);
  assert.equal(run.lastVerdict.verdict, 'PASS');
  assert.equal(run.lastVerdict.role, 'evaluator');
});

test('a historical verdict with a malformed head_sha still folds (renders without throwing)', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'evaluator', verdict: 'PASS', ref: 'r.md', head_sha: 'deadbeef' },
  ]), [], NOW);
  assert.equal(run.lastVerdict.verdict, 'PASS');
});

test('a mixed log of categorized and uncategorized verdicts both render, neither discarded', () => {
  // applyEvent's 'verdict' case keeps only the single latest verdict overall
  // (run.lastVerdict, not per-role), so "neither discarded" is asserted by
  // each event in isolation processing without throwing, and the fold
  // ending on the later (categorized) event exactly as it would pre-change.
  const [uncategorizedOnly] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'evaluator', verdict: 'PASS', ref: 'r1.md' },
  ]), [], NOW);
  assert.equal(uncategorizedOnly.lastVerdict.verdict, 'PASS');

  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'evaluator', verdict: 'PASS', ref: 'r1.md' },
    { t: 2, kind: 'verdict', ticket: 'HEL-1', role: 'skeptic', verdict: 'CONFIRM', ref: 'r2.md', category: 'mechanical', gate: 'final' },
  ]), [], NOW);
  assert.equal(run.lastVerdict.verdict, 'CONFIRM');
  assert.equal(run.lastVerdict.role, 'skeptic');
});

// A refused (missing-category) verdict from the NEW emitter never reaches
// the log at all — no event is appended (verdict-category spec's "no
// verdict event is appended" scenario) — so there is nothing for the
// reducer to mutate. This test protects the read side only; the emitter's
// own refusal is proven in test/scripts/emit-event.test.sh.

// Fleet pane v2 (docs/superpowers/specs/2026-10-07-fleet-pane-v2-design.md, "Driver identity").
test('driverSession is the newest event\'s session, null when none carries one', () => {
  const [run] = reduce(log('HEL-1', [
    { t: 1, kind: 'run.start', ticket: 'HEL-1', role: 'script', session: 's1' },
    { t: 3, kind: 'note', ticket: 'HEL-1', role: 'script' },
    { t: 2, kind: 'phase.enter', ticket: 'HEL-1', role: 'orchestrator', phase: 'Planning', session: 's2' },
  ]), [], NOW);
  assert.equal(run.driverSession, 's2');
  const [bare] = reduce(log('HEL-2', [{ t: 1, kind: 'run.start', ticket: 'HEL-2', role: 'script' }]), [], NOW);
  assert.equal(bare.driverSession, null);
});

test('escalation.gate: the raise\'s own gate, else the same role\'s ESCALATION verdict gate, else null', () => {
  const [fromVerdict] = reduce(log('HEL-1', [
    { t: 1, kind: 'verdict', ticket: 'HEL-1', role: 'skeptic', verdict: 'ESCALATION', gate: 'final' },
    { t: 2, kind: 'escalation.raised', ticket: 'HEL-1', role: 'skeptic', question: 'q' },
  ]), [], NOW);
  assert.equal(fromVerdict.escalation.gate, 'final');
  assert.equal(fromVerdict.lastVerdict.gate, 'final');
  const [own] = reduce(log('HEL-2', [
    { t: 1, kind: 'verdict', ticket: 'HEL-2', role: 'skeptic', verdict: 'ESCALATION', gate: 'final' },
    { t: 2, kind: 'escalation.raised', ticket: 'HEL-2', role: 'skeptic', question: 'q', gate: 'design' },
  ]), [], NOW);
  assert.equal(own.escalation.gate, 'design');
  const [otherRole] = reduce(log('HEL-3', [
    { t: 1, kind: 'verdict', ticket: 'HEL-3', role: 'skeptic', verdict: 'ESCALATION', gate: 'design' },
    { t: 2, kind: 'escalation.raised', ticket: 'HEL-3', role: 'orchestrator', question: 'q' },
  ]), [], NOW);
  assert.equal(otherRole.escalation.gate, null);
});
