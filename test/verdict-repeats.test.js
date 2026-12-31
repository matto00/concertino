'use strict';
// CON-215: readers ignore an immediate identical repeat of a verdict, so a
// retried emit cannot change a count or a gate answer. The rule lives in
// core/scripts/lib/verdict-repeats.cjs; gate-verdicts.cjs and the fleet
// verdict rates use it.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { mkTmpDir } = require('./support/tmp');
const { answerForm } = require('./support/verified-answer');
const R = require('../core/scripts/lib/verdict-repeats.cjs');
const { judge, GATES } = require('../core/scripts/lib/gate-verdicts.cjs');
const { metricsFor } = require('../lib/ui/screens/fleet');

const v = (t, over) => Object.assign({
  t, kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM',
  ref: '/r/skeptic-1.md', head_sha: 'a'.repeat(40), ticket: 'CON-1', clean: true,
}, over);
const start = (t) => ({ t, kind: 'run.start', ticket: 'CON-1' });

test('an immediate identical repeat is ignored, never the original', () => {
  const evs = [start(1), v(1000), v(6000)];
  assert.deepStrictEqual([...R.repeatIndexes(evs)], [2]);
  assert.deepStrictEqual(R.withoutRepeats(evs), [evs[0], evs[1]]);
});

test('a differing session or t does not stop a repeat from being one', () => {
  const evs = [v(1000, { session: 'a' }), v(2000, { session: 'b' })];
  assert.deepStrictEqual([...R.repeatIndexes(evs)], [1]);
});

test('a different ref, a different field, or no ref keeps both', () => {
  assert.equal(R.repeatIndexes([v(1000), v(2000, { ref: '/r/skeptic-2.md' })]).size, 0);
  assert.equal(R.repeatIndexes([v(1000), v(2000, { verdict: 'REFUTE' })]).size, 0);
  assert.equal(R.repeatIndexes([v(1000), v(2000, { gate: 'design' })]).size, 0);
  assert.equal(R.repeatIndexes([v(1000), v(2000, { head_sha: 'b'.repeat(40) })]).size, 0);
  const noRef = (t) => { const e = v(t); delete e.ref; return e; };
  assert.equal(R.repeatIndexes([noRef(1000), noRef(2000)]).size, 0);
  assert.equal(R.repeatIndexes([v(1000, { ref: '' }), v(2000, { ref: '' })]).size, 0);
});

test('a differing worktree record does not stop a repeat from being one', () => {
  const evs = [v(1000, { clean: false, dirty: 'src/a.js' }), v(2000, { clean: true })];
  assert.deepStrictEqual([...R.repeatIndexes(evs)], [1]);
});

test('a run.start between the two keeps both', () => {
  assert.equal(R.repeatIndexes([v(1000), start(1500), v(2000)]).size, 0);
});

test('the window is 60 000 ms: inclusive at 60 000, kept beyond it', () => {
  assert.equal(R.repeatIndexes([v(1000), v(61000)]).size, 1);
  assert.equal(R.repeatIndexes([v(1000), v(61001)]).size, 0);
});

test('a re-emit of an older review is a repeat: REFUTE r1, CONFIRM r2, REFUTE r1 again', () => {
  const r1 = { verdict: 'REFUTE', ref: '/r/skeptic-1.md' };
  const r2 = { verdict: 'CONFIRM', ref: '/r/skeptic-2.md' };
  const evs = [start(1), v(1000, r1), v(20000, r2), v(40000, r1)];
  assert.deepStrictEqual([...R.repeatIndexes(evs)], [3]);
  const kept = R.withoutRepeats(evs).filter((e) => e.kind === 'verdict');
  assert.equal(kept[kept.length - 1].ref, '/r/skeptic-2.md');
});

test('non-verdict events and events without a numeric t are never repeats', () => {
  const note = { t: 5, kind: 'note', ref: 'x' };
  assert.equal(R.repeatIndexes([note, { ...note, t: 6 }]).size, 0);
  const noT = (over) => { const e = v(0, over); delete e.t; return e; };
  assert.equal(R.repeatIndexes([noT(), noT()]).size, 0);
});

// ---- through gate-verdicts.cjs's judge ------------------------------------

function fixture() {
  const dir = mkTmpDir('con215-');
  const run = path.join(dir, 'CON-1');
  fs.mkdirSync(run);
  const report = path.join(run, 'skeptic-1.md');
  fs.writeFileSync(report, 'report\n');
  return { dir, dirs: [fs.realpathSync(run)], report: path.join(fs.realpathSync(run), 'skeptic-1.md') };
}
const FINAL = GATES.find((g) => g.id === 'final');

test('judge: REFUTE, the owner override, then a late retry of that REFUTE keeps the override', () => {
  const f = fixture();
  try {
    const refute = { verdict: 'REFUTE', ref: f.report };
    // CON-339: the override is a verified form answer, so the log is on disk.
    const run = path.join(f.dir, '.concertino', 'runs', 'CON-1');
    fs.mkdirSync(run, { recursive: true });
    const log = path.join(run, 'events.jsonl');
    const read = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    fs.writeFileSync(log, [start(1), v(1000, refute)].map((e) => JSON.stringify(e) + '\n').join(''));
    const config = path.join(f.dir, 'claude');
    answerForm(f.dir, 'CON-1', { options: ['proceed-to-delivery', 'halt'], config, at: 3000 });
    fs.appendFileSync(log, JSON.stringify(v(6000, refute)) + '\n');
    const evs = read();
    const own = { root: f.dir, ticket: 'CON-1' };
    const before = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = config;
    try {
      const line = judge(evs, f.dirs, FINAL, own);
      assert.match(line, /^GATE\|final\|override\|REFUTE\|/);
      // the same log with the repeat removed answers the same
      assert.strictEqual(line, judge(evs.slice(0, 3), f.dirs, FINAL, own));
    } finally {
      if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR;
      else process.env.CLAUDE_CONFIG_DIR = before;
    }
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('judge: two genuine reviews with different refs both count', () => {
  const f = fixture();
  try {
    const evs = [start(1), v(1000, { verdict: 'REFUTE', ref: '/r/other.md' }), v(2000, { ref: f.report })];
    assert.match(judge(evs, f.dirs, FINAL), /^GATE\|final\|ok\|CONFIRM\|/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('judge: a late re-emit of the older REFUTE does not supersede the newer CONFIRM', () => {
  const f = fixture();
  try {
    const refute = { verdict: 'REFUTE', ref: '/r/skeptic-0.md' };
    const evs = [start(1), v(1000, refute), v(20000, { ref: f.report }), v(40000, refute)];
    assert.match(judge(evs, f.dirs, FINAL), /^GATE\|final\|ok\|CONFIRM\|/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

// ---- through the fleet verdict rates --------------------------------------

const fleetRun = (events) => ({
  ticket: 'CON-1', project: 'x', changeName: null, branch: null, worktree: null,
  phase: null, cycle: null, gates: [], lastVerdict: null, escalation: null,
  events, startedAt: null, endedAt: null, endStatus: null, elapsedMs: 1,
  window: { alive: true, idleMs: 0 }, status: 'running', telemetry: 'full', malformed: 0,
});

test('metrics: a repeat is not counted in the verdict rate', () => {
  const evs = [
    v(1000, { role: 'evaluator', verdict: 'FAIL', ref: '/r/e1.md' }),
    v(3000, { role: 'evaluator', verdict: 'FAIL', ref: '/r/e1.md' }),
    v(9000, { role: 'evaluator', verdict: 'PASS', ref: '/r/e2.md' }),
  ];
  const m = metricsFor([fleetRun(evs)], 1000000);
  assert.equal(m.verdictRates.evaluator, 1 / 2);
});

test('metrics: a verdict without a ref is still counted every time', () => {
  const noRef = (t, verdict) => { const e = v(t, { role: 'evaluator', verdict }); delete e.ref; return e; };
  const m = metricsFor([fleetRun([noRef(1000, 'FAIL'), noRef(2000, 'FAIL'), noRef(3000, 'PASS')])], 1000000);
  assert.equal(m.verdictRates.evaluator, 1 / 3);
});
