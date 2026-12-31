'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { replay, render, EXCLUSIONS } = require('../lib/next/replay');
const { mkTmpDir } = require('./support/tmp');

// CON-331: the replay on made-up logs. What it infers, what it leaves out, how
// it reports a disagreement, and that nothing from a log reaches its output.

const SECRET = 'zebra-quokka';
const start = { kind: 'run.start', ticket: SECRET + '-1' };
const design = { kind: 'verdict', role: 'skeptic', gate: 'design', verdict: 'CONFIRM', ref: '/old/' + SECRET + '.md' };
const spawn = (agent, extra) => Object.assign({ kind: 'agent.spawn', agent }, extra);
const evaluator = (verdict) => ({ kind: 'verdict', role: 'evaluator', verdict, ref: '/old/' + SECRET });
const final = (verdict) => ({ kind: 'verdict', role: 'skeptic', gate: 'final', verdict, ref: '/old/' + SECRET });

function folder(logs) {
  const dir = mkTmpDir('next-replay-logs-');
  for (const [name, events] of Object.entries(logs)) {
    fs.mkdirSync(path.join(dir, name));
    fs.writeFileSync(path.join(dir, name, 'events.jsonl'),
      events.map((e, i) => JSON.stringify(Object.assign({ t: (i + 1) * 1000000 }, e))).join('\n') + '\n');
  }
  return dir;
}

// As a current run does it, with none of the facts old logs lack.
const CLEAN = [start, spawn('skeptic', { gate: 'design' }), design, spawn('executor'), spawn('evaluator'), evaluator('PASS'),
  spawn('skeptic'), final('CONFIRM'), spawn('auditor')];

test('replay: inferred returns, gates, reports and changes make a clean run agree', () => {
  const { total, rows } = replay(folder({ [SECRET + '-1']: CLEAN }));
  assert.strictEqual(total.logs, 1);
  assert.strictEqual(total.disagreed, 0, JSON.stringify(rows.map((r) => [r.said, r.did, r.why])));
  assert.strictEqual(total.agreed, total.steps);
  assert.ok(total.steps >= 4);
  assert.strictEqual(total.excluded['design-review'], 1);
});

test('replay: steps outside what next covers are left out, each under a stated reason', () => {
  const { total } = replay(folder({
    a: [start, design, spawn('evaluator'), spawn('executor'), spawn('skeptic'),
      { kind: 'escalation.raised', role: 'executor', question: SECRET, options: SECRET },
      { kind: 'escalation.raised', role: 'orchestrator', options: 'fold-in,file' },
      { kind: 'run.end', status: 'failed' }, spawn('executor')],
    b: [design, spawn('executor')],
  }));
  for (const why of ['before-building', 'gate-unknown', 'sub-agent-question', 'follow-up-question', 'after-run-end', 'no-run-start']) {
    assert.strictEqual(total.excluded[why], 1, why);
  }
  for (const why of Object.keys(total.excluded)) assert.ok(EXCLUSIONS[why], why);
});

test('replay: a disagreement is named by category, or counted as unexplained', () => {
  // The final review went ahead of the evaluator: a known kind.
  const skipped = [start, design, spawn('executor'), spawn('skeptic'), final('CONFIRM')];
  const known = replay(folder({ a: skipped }));
  assert.strictEqual(known.total.disagreed, 1);
  assert.match(render(known), /### 1 steps: bug in that run/);
  assert.match(render(known), /\| unexplained \| 0 \|/);
  // A row no entry matches.
  const odd = { total: known.total, rows: [{ said: 'finished', did: 'raise', context: 'after nothing', why: 'nothing known', at: ['a:1'] }] };
  assert.match(render(odd), /\| unexplained \| 1 \|/);
  assert.match(render(odd), /UNEXPLAINED/);
});

test('replay: the list holds no ticket id, question, answer, name or path', () => {
  const text = render(replay(folder({
    [SECRET + '-1']: [start, design, spawn('executor'), spawn('skeptic'), final('REFUTE'),
      { kind: 'escalation.raised', role: 'orchestrator', question: SECRET, options: SECRET + ',halt', escalation_id: SECRET },
      { kind: 'escalation.answered', answer: SECRET, escalation_id: SECRET, answer_source: 'human' },
      spawn('executor'), evaluator(SECRET), spawn('skeptic', { gate: 'final' }), { kind: 'run.end', status: SECRET },
    ],
    // Odd values where the list names a role, a gate, a verdict or an answer.
    [SECRET + '-2']: [start, design, spawn('executor'), spawn(SECRET), spawn('skeptic', { gate: SECRET }),
      { kind: 'verdict', role: SECRET, gate: SECRET, verdict: SECRET }, spawn('evaluator'),
      { kind: 'escalation.answered', answer: 'proceed-to-' + SECRET.replace('-', ''), answer_source: 'human' }, spawn('executor'),
    ],
  })));
  assert.ok(!text.includes('zebraquokka'), text);
  assert.ok(text.includes('## Totals'));
  assert.ok(!text.includes(SECRET), text);
  assert.ok(!text.includes('/old/'), text);
});
