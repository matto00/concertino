'use strict';
// CON-328: `concertino report rounds`, run as the CLI over a written runs folder.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const BIN = path.join(__dirname, '..', 'bin', 'concertino');
const day = (d, hour = 12) => Date.UTC(2026, 0, d, hour);
const v = (t, role, verdict, over) => Object.assign({ t, kind: 'verdict', role, verdict, ref: `r${t}` }, over);
const start = (t) => ({ t, kind: 'run.start' });
const pr = (t) => ({ t, kind: 'pr' });
const delivered = (t) => ({ t, kind: 'run.end', status: 'delivered' });

function world() {
  const root = mkTmpDir('con328-report-');
  const runs = path.join(root, '.concertino', 'runs');
  const put = (ticket, events) => {
    fs.mkdirSync(path.join(runs, ticket), { recursive: true });
    fs.writeFileSync(path.join(runs, ticket, 'events.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n');
  };
  const design = { gate: 'design' };
  const final = { gate: 'final' };
  // Delivered day 2: one design refusal (emitted twice), no re-run after the PR.
  put('T-1', [start(day(1)), v(day(1) + 1, 'skeptic', 'REFUTE', design),
    Object.assign(v(day(1) + 1, 'skeptic', 'REFUTE', design), { t: day(1) + 5, round: 2 }),
    v(day(1) + 100000, 'skeptic', 'CONFIRM', design), v(day(2), 'evaluator', 'PASS'), pr(day(2) + 1),
    v(day(2) + 2, 'auditor', 'MERGE'), delivered(day(2) + 3)]);
  // Delivered day 5: two runs, the second reviews again after its PR.
  put('T-2', [start(day(3)), v(day(3) + 1, 'evaluator', 'FAIL', { findings: [{ class: 'proof' }] }), pr(day(3) + 2),
    start(day(4)), pr(day(4) + 1), v(day(4) + 2, 'skeptic', 'CONFIRM', { gate: 'final', findings: [{ class: 'record' }] }),
    delivered(day(5))]);
  // Delivered day 9, never opened a PR.
  put('T-3', [start(day(9)), v(day(9) + 1, 'skeptic', 'REFUTE', final), delivered(day(9) + 2)]);
  // Not delivered, and a stack run: neither counts.
  put('T-4', [start(day(1)), v(day(1), 'evaluator', 'FAIL')]);
  put('STACK-1', [Object.assign(start(day(1)), { stack: 'T-1' }), delivered(day(2))]);
  const defects = path.join(root, 'defects.txt');
  fs.writeFileSync(defects, ['# window: created 2026-01-01 to 2026-01-10', '# rule: any rule', '# note: ignored',
    '# unclear: T-7 T-8', 'T-1 D-1 2026-01-03', 'T-1 D-2 2026-01-04', 'T-2 D-3 2026-01-09', 'T-9 D-4 2026-01-05', ''].join('\n'));
  return { root, runs, defects };
}

function report(w, ...args) {
  const r = spawnSync(process.execPath, [BIN, 'report', 'rounds', ...args], { cwd: w.root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  return { status: r.status, out: r.stdout.replace(/\x1b\[[0-9;]*m/g, ''), err: r.stderr };
}

test('rounds, re-runs after the PR and classes over the delivered tickets', () => {
  const w = world();
  const { status, out, err } = report(w);
  assert.strictEqual(status, 0, err);
  assert.match(out, /delivered tickets: 3 \(first delivery 2026-01-02 to 2026-01-09\)/);
  assert.match(out, /design skeptic: 0\.67 \(refusals 0\.33\)/);
  assert.match(out, /evaluator: 0\.67 \(refusals 0\.33\)/);
  assert.match(out, /final skeptic: 0\.67 \(refusals 0\.33\)/);
  assert.match(out, /all: 2\.00 \(refusals 1\.00\)/);
  assert.match(out, /tickets: 1 of 2 \(50%\) that opened a PR, 1 with no pr event/);
  assert.match(out, /runs: 1 of 3 \(33%\) that opened a PR, 1 with no pr event/);
  assert.match(out, /proof 1, record 1 \(in 2 of 6 review verdicts that record findings\)/);
  assert.match(out, /defects found after merge\n {2}not measured/);
  assert.doesNotMatch(out, /per 100/);
});

test('the defect figure comes with its window, unclear cases and days of observation', () => {
  const w = world();
  const { status, out, err } = report(w, `--defects=${w.defects}`, `--runs=${w.runs}`);
  assert.strictEqual(status, 0, err);
  assert.match(out, /3 on these tickets: 100\.0 per 100 delivered tickets/);
  assert.match(out, /within 1 day of delivery: 33\.3 per 100; within 2 days: 66\.7 per 100/);
  assert.match(out, /window: created 2026-01-01 to 2026-01-10/);
  assert.match(out, /unclear cases, not counted: 2/);
  assert.match(out, /days of observation after delivery: 1 to 8, mean 4\.7/);
  assert.match(out, /not directly comparable/);
});

test('--first and --since choose the measured tickets, and only their defects count', () => {
  const w = world();
  assert.match(report(w, '--first=1', `--defects=${w.defects}`).out, /delivered tickets: 1 [\s\S]*2 on these tickets: 200\.0 per 100/);
  assert.match(report(w, '--since=2026-01-05').out, /delivered tickets: 2 \(first delivery 2026-01-05/);
  assert.match(report(w, '--since=2026-02-01').out, /delivered tickets: 0$/m);
});

test('a bad option or defect list is an error, never a figure', () => {
  const w = world();
  for (const args of [['--first=0'], ['--since=yesterday'], ['--defects'], ['--defects=/nonexistent']]) {
    const r = report(w, ...args);
    assert.notStrictEqual(r.status, 0, args.join(' '));
    assert.strictEqual(r.out, '');
  }
  fs.appendFileSync(w.defects, 'T-1 D-9\n');
  assert.match(report(w, `--defects=${w.defects}`).err, /line 9 is not/);
  fs.writeFileSync(w.defects, 'T-1 D-9 2026-01-03\n');
  assert.match(report(w, `--defects=${w.defects}`).err, /no "# window:" line/);
});
