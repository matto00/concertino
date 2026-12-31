'use strict';
// CON-352: what stack.cjs tells a stack about a passing verdict that was not
// given from a clean worktree. `final` is what stack.sh writes into stack.md as
// a member's "own final gate" line, unless it says CONFIRM; `refused-in` is its
// "Refused in an earlier stack" line.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { mkTmpDir } = require('./support/tmp');

const STACK_CJS = path.join(__dirname, '..', 'core', 'scripts', 'lib', 'stack.cjs');

// A main checkout whose run folder <id> holds `events` and one good report.
function world(id, events) {
  const root = fs.realpathSync(mkTmpDir('con352-stack-'));
  const dir = path.join(root, '.concertino', 'runs', id);
  fs.mkdirSync(dir, { recursive: true });
  const report = path.join(dir, 'report.md');
  fs.writeFileSync(report, 'report\n');
  const lines = events(report).map((e, i) => JSON.stringify(Object.assign({ t: i + 1 }, e)));
  fs.writeFileSync(path.join(dir, 'events.jsonl'), lines.join('\n') + '\n');
  return { root, report };
}

const stack = (...args) => execFileSync(process.execPath, [STACK_CJS, ...args], { encoding: 'utf8' }).trim();
const confirm = (ref, over) => Object.assign({ kind: 'verdict', role: 'skeptic', gate: 'final', verdict: 'CONFIRM', ref }, over);
const pass = (ref, over) => Object.assign({ kind: 'verdict', role: 'evaluator', verdict: 'PASS', ref }, over);

const UNCLEAN = { clean: false, dirty: 'src/a.js' };

test('final: a CONFIRM that was not clean, or has no record, is never called a CONFIRM', () => {
  for (const over of [UNCLEAN, {}]) {
    const w = world('CON-1', (ref) => [{ kind: 'run.start' }, confirm(ref, over)]);
    assert.strictEqual(stack('final', w.root, 'CON-1'), `CONFIRM_that_does_not_count ${w.report}`, JSON.stringify(over));
  }
  const good = world('CON-1', (ref) => [{ kind: 'run.start' }, confirm(ref, { clean: true })]);
  assert.strictEqual(stack('final', good.root, 'CON-1'), `CONFIRM ${good.report}`);
});

test('final: a repeat is left out, as the gate check leaves it out', () => {
  const w = world('CON-1', (ref) => [{ kind: 'run.start' }, confirm(ref, UNCLEAN), confirm(ref, { clean: true })]);
  assert.strictEqual(stack('final', w.root, 'CON-1'), `CONFIRM_that_does_not_count ${w.report}`);
});

test('final: a CONFIRM that reuses the report of an unclean one does not count', () => {
  const w = world('CON-1', (ref) => [{ kind: 'run.start' }, confirm(ref, UNCLEAN), confirm(ref, { clean: true, head_sha: 'x' })]);
  assert.strictEqual(stack('final', w.root, 'CON-1'), `CONFIRM_that_does_not_count ${w.report}`);
});

// A report used by an unclean verdict stays used after a restart, also one that
// follows a delivery.
const RESTARTS = [[{ kind: 'run.start' }], [{ kind: 'run.end', status: 'delivered' }, { kind: 'run.start' }]];

test('final and late-refusal: a report used before a restart does not count', () => {
  for (const restart of RESTARTS) {
    const w = world('CON-1', (ref) => [{ kind: 'run.start' }, confirm(ref, UNCLEAN), ...restart,
      confirm(ref, { clean: true, head_sha: 'h' })]);
    assert.strictEqual(stack('final', w.root, 'CON-1'), `CONFIRM_that_does_not_count ${w.report}`, restart[0].kind);
    assert.match(stack('late-refusal', w.root, 'CON-1', 'STACK-1', 'h'), /^CONFIRM: .*already used/, restart[0].kind);
  }
});

test('refused-in: a report used before the stack run restarted does not count', () => {
  const w = world('STACK-1', (ref) => [{ kind: 'run.start', stack: 'CON-1' }, confirm(ref, UNCLEAN),
    { kind: 'run.start', stack: 'CON-1' }, confirm(ref, { clean: true })]);
  assert.strictEqual(stack('refused-in', w.root, 'CON-1', 'STACK-2'),
    `STACK-1 final gate: CONFIRM that does not count, report ${w.report}`);
});

test('refused-in: a passing verdict with a good report "does not count"', () => {
  for (const over of [UNCLEAN, {}]) {
    for (const [gate, verdict, other] of [['evaluator', pass, confirm], ['final', confirm, pass]]) {
      const w = world('STACK-1', (ref) => [{ kind: 'run.start', stack: 'CON-1' },
        other(ref, { clean: true }), verdict(ref, over)]);
      const name = verdict === pass ? 'PASS' : 'CONFIRM';
      assert.strictEqual(stack('refused-in', w.root, 'CON-1', 'STACK-2'),
        `STACK-1 ${gate} gate: ${name} that does not count, report ${w.report}`, JSON.stringify(over));
    }
  }
});

test('refused-in: a passing verdict without a report is still called that', () => {
  const w = world('STACK-1', (ref) => [{ kind: 'run.start', stack: 'CON-1' },
    pass(ref + '.gone', { clean: true }), confirm(ref, { clean: true })]);
  assert.strictEqual(stack('refused-in', w.root, 'CON-1', 'STACK-2'),
    `STACK-1 evaluator gate: PASS without a valid report, report ${w.report}.gone`);
});
