'use strict';
// CON-345: what the CLI and emit-event.sh do once there is no terminal
// dashboard and no second answer path.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/answer-fixture');

const run = (args, root) => spawnSync('node', [F.BIN].concat(args, ['--out=' + root]), { cwd: root, encoding: 'utf8' });
const said = (r) => (r.stdout || '') + (r.stderr || '');

// A fleet snapshot carries a clock reading and elapsed times.
const steady = (text) => JSON.parse(text, (k, v) => (['generatedAt', 'elapsedMs'].includes(k) ? 0 : v));

test('bare `concertino` prints what `concertino fleet` prints, with fleet\'s flags', () => {
  const root = F.newRoot();
  F.raise(root, 'CON-1');
  for (const flags of [['--json'], ['--json', '--all']]) {
    const bare = run(flags, root);
    const fleet = run(['fleet'].concat(flags), root);
    assert.equal(bare.status, fleet.status, said(bare));
    assert.equal(bare.status, 0, said(bare));
    assert.deepEqual(steady(bare.stdout), steady(fleet.stdout));
    assert.equal(steady(bare.stdout).runs[0].ticket, 'CON-1');
  }
  assert.match(run([], root).stdout, /CON-1/);
});

for (const [name, args, names] of [
  ['watch', ['watch'], [/concertino fleet/]],
  ['watch --help', ['watch', '--help'], [/concertino fleet/]],
  ['answer', ['answer', 'CON-1', 'approve'], [/nothing was recorded/, /concertino ask/, /concertino sync/]],
]) {
  test('removed command `' + name + '` exits 1, writes nothing and says what to run', () => {
    const root = F.newRoot();
    F.raise(root, 'CON-1');
    const before = F.snapshot(root, 'CON-1');
    assert.ok(before['events.jsonl'], 'the positive control: the run has a log');
    const r = run(args, root);
    assert.equal(r.status, 1, said(r));
    assert.equal(r.stdout, '');
    for (const re of names) assert.match(r.stderr, re);
    assert.deepEqual(F.snapshot(root, 'CON-1'), before);
  });
}

for (const flag of ['--await', '--wait-only']) {
  test('emit-event.sh refuses ' + flag + ' and writes nothing', () => {
    const root = F.newRoot();
    F.raise(root, 'CON-1');
    const before = F.snapshot(root, 'CON-1');
    const emit = (args) => spawnSync(F.script(root), args, { cwd: root, encoding: 'utf8', timeout: 30000 });
    const r = emit(['escalation', flag, 'ticket=CON-1', 'question=q', 'options=a,b']);
    assert.equal(r.status, 1, said(r));
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /NOT written.*was removed.*--raise-only answer_via=form.*concertino ask/);
    assert.deepEqual(F.snapshot(root, 'CON-1'), before);
    // The same arguments under the mode that stays are written.
    assert.equal(emit(['escalation', '--raise-only', 'ticket=CON-1', 'question=q', 'options=a,b']).status, 0);
    assert.notDeepEqual(F.snapshot(root, 'CON-1'), before);
  });
}

// CON-188/CON-320, re-tested through a staying path: the raise moves an older
// answer.json aside, so it cannot mark the new question answered.
test('a raise moves a stale answer.json aside and records that it did', () => {
  const root = F.newRoot();
  F.raise(root, 'CON-1');
  fs.writeFileSync(path.join(F.runDir(root, 'CON-1'), 'answer.json'), '{"answer":"approve"}');
  const id = F.raise(root, 'CON-1');
  assert.ok(!fs.existsSync(path.join(F.runDir(root, 'CON-1'), 'answer.json')));
  const discarded = F.events(root, 'CON-1').filter((e) => e.kind === 'escalation.answer_discarded');
  assert.equal(discarded.length, 1);
  assert.equal(discarded[0].escalation_id, id);
  const snapshot = JSON.parse(run(['fleet', '--json'], root).stdout);
  assert.equal(snapshot.runs[0].pendingAnswer, null);
  assert.equal(snapshot.runs[0].status, 'needs-you');
});
