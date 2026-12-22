'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/answer-fixture');

// CON-216: the new `concertino answer` runs from this repository against the
// emit-event.sh a consuming repo still has rendered. That script is frozen
// under test/scripts/fixtures/old-emit-event (commit a82d670). The command
// uses only its generic event write, so everything here must work with it.

const T = 'CON-2';
const old = () => F.newRoot({ old: true });

// CON-320: the frozen script's `--wait-only` compares whole seconds BEFORE its
// first poll, so a call can return 2 without having looked. It cannot be fixed
// here (the file is pinned), so the two helpers below wait for the condition.
// The bound is a hang guard, not a timing assumption.
const BOUND_MS = 60000;

function waitOnly(root, env) {
  return spawnSync(F.script(root), ['escalation', '--wait-only', 'max_wait_sec=1', 'ticket=' + T], { cwd: root, encoding: 'utf8', env, timeout: BOUND_MS });
}

// For a wait that must resolve: call again while it says "still open" (2).
function waitUntilResolved(root) {
  const end = Date.now() + BOUND_MS;
  let r = waitOnly(root, process.env);
  while (r.status === 2 && Date.now() < end) r = waitOnly(root, process.env);
  return r;
}

// For a wait that must keep waiting: returns a call that is known to have
// polled. The script sleeps only after a poll, so a `sleep` put first on its
// PATH leaves a mark; a call without one proves nothing and is repeated.
function waitThatPolled(root) {
  const bin = path.join(root, 'poll-bin');
  const mark = path.join(bin, 'polled');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'sleep'), '#!/bin/sh\n: > "$POLL_MARK"\nPATH="$REAL_PATH" exec sleep "$@"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, REAL_PATH: process.env.PATH, POLL_MARK: mark };
  const end = Date.now() + BOUND_MS;
  let r = waitOnly(root, env);
  while (r.status === 2 && !fs.existsSync(mark) && Date.now() < end) r = waitOnly(root, env);
  assert.ok(r.status !== 2 || fs.existsSync(mark), 'no --wait-only call polled within ' + BOUND_MS + 'ms');
  return r;
}

test('the frozen script is the one of commit a82d670', () => {
  const sum = (f) => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  assert.equal(sum(path.join(F.OLD_SCRIPTS, 'emit-event.sh')), '8bc337fc9f4ba019611ea435462b9f2726d79098645a8e3e904cdf23c844ce2b');
});

test('old script: one escalation answered', () => {
  const root = old();
  const x = F.raise(root, T);
  const r = F.answer(root, [T, 'approve']);
  assert.equal(r.status, 0, r.out);
  const ev = F.answered(root, T);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].escalation_id, x);
  assert.equal(ev[0].resolution_channel, 'cli');
});

test('old script: one escalation after another', () => {
  const root = old();
  const a = F.raise(root, T);
  assert.equal(F.answer(root, [T, 'a']).status, 0);
  const b = F.raise(root, T);
  assert.equal(F.answer(root, [T, 'b']).status, 0);
  assert.deepEqual(F.answered(root, T).map((e) => e.escalation_id), [a, b]);
});

test('old script: two open, answered by id; no id is refused', () => {
  const root = old();
  const x = F.raise(root, T);
  const y = F.raise(root, T);
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'a']);
  assert.notEqual(r.status, 0);
  assert.match(r.out, /nothing was recorded/i);
  assert.deepEqual(F.snapshot(root, T), before);
  assert.equal(F.answer(root, [T, 'a', '--escalation-id', x]).status, 0);
  assert.equal(F.answer(root, [T, 'c', '--escalation-id', y]).status, 0);
  assert.deepEqual(F.answered(root, T).map((e) => [e.escalation_id, e.answer]), [[x, 'a'], [y, 'c']]);
});

test('old script: multi-part answered by id on an older raise', () => {
  const root = old();
  const x = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  F.raise(root, T);
  assert.equal(F.answer(root, [T, 'yes', '--sub', '1', '--escalation-id', x]).status, 0);
  assert.equal(F.answer(root, [T, 'no', '--sub', '2', '--escalation-id', x]).status, 0);
  const ev = F.answered(root, T);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].escalation_id, x);
  assert.deepEqual(JSON.parse(ev[0].sub_answers), ['yes', 'no']);
});

test('old script: --wait-only on the latest raise keeps waiting while an older one is answered by id', () => {
  const root = old();
  const x = F.raise(root, T);
  const y = F.raise(root, T);
  assert.equal(F.answer(root, [T, 'a', '--escalation-id', x]).status, 0);
  const first = waitThatPolled(root);
  assert.equal(first.status, 2, 'the answer to X must not resolve the wait for Y: ' + first.stdout);
  assert.equal(F.answer(root, [T, 'c', '--escalation-id', y]).status, 0);
  const second = waitUntilResolved(root);
  assert.equal(second.status, 0);
  assert.equal(second.stdout.trim(), 'c');
});

test('old script: an answer.json already on disk is still read', () => {
  const root = old();
  F.raise(root, T);
  fs.writeFileSync(path.join(F.runDir(root, T), 'answer.json'), JSON.stringify({ answer: 'done' }));
  const r = F.answer(root, [T, 'again']);
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /already answered/i);
});
