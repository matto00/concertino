'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const file = require('../lib/queue/file');
const F = require('./queue-fixture');

const MODULE = path.resolve(__dirname, '..', 'lib', 'queue', 'file.js');
const META = { by: 'driver', session: 's' };
const setNote = (note) => (q) => { q.note = note; return [{ action: 'plan', why: note }]; };

// A writer that is killed (SIGKILL) at the named point of its write.
function killedWriter(root, point) {
  const script = `
    const fs = require('fs');
    const die = () => process.kill(process.pid, 'SIGKILL');
    const [point, root, mod] = process.argv.slice(1);
    const wrap = (name, fn) => { const real = fs[name]; fs[name] = (...a) => fn(real, ...a); };
    if (point === 'lock-linked') wrap('linkSync', (real, ...a) => { real(...a); die(); });
    if (point === 'half-written') wrap('writeFileSync', (real, target, data, ...r) => {
      if (typeof target !== 'number') return real(target, data, ...r);
      real(target, String(data).slice(0, 20)); die();
    });
    if (point === 'before-rename') wrap('renameSync', () => die());
    if (point === 'after-rename') wrap('renameSync', (real, ...a) => { real(...a); die(); });
    if (point === 'before-release') wrap('appendFileSync', (real, ...a) => { real(...a); die(); });
    require(mod).mutate(root, { by: 'driver', session: 'k' }, (q) => { q.note = 'new'; return [{ action: 'plan' }]; });
  `;
  return spawnSync(process.execPath, ['-e', script, point, root, MODULE], { encoding: 'utf8' });
}

for (const [point, expected] of [['lock-linked', 'old'], ['half-written', 'old'], ['before-rename', 'old'], ['after-rename', 'new'], ['before-release', 'new']]) {
  test('a writer killed at ' + point + ' leaves a readable queue and a later write succeeds', () => {
    const root = F.project({ repo: false });
    file.mutate(root, META, setNote('old'));
    const r = killedWriter(root, point);
    assert.strictEqual(r.signal, 'SIGKILL', r.stderr);
    assert.strictEqual(file.readQueue(root).note, expected);
    file.mutate(root, META, setNote('later'), { waitMs: 1000 });
    assert.strictEqual(file.readQueue(root).note, 'later');
    assert.deepStrictEqual(fs.readdirSync(path.join(root, '.concertino')).filter((f) => f.endsWith('.tmp')), []);
  });
}

test('a missing file is an empty queue; reading creates nothing', () => {
  const root = F.project({ repo: false });
  assert.deepStrictEqual(file.readQueue(root), file.emptyQueue());
  assert.ok(!fs.existsSync(path.join(root, '.concertino')));
});

test('an unreadable or wrong-shaped file is an error and is left unchanged', () => {
  const root = F.project();
  F.add(root, 'CON-1');
  const good = F.readFile(root);
  const bad = [
    '', '{', 'null', '[]',
    JSON.stringify(Object.assign({}, good, { version: 2 })),
    JSON.stringify(Object.assign({}, good, { entries: {} })),
    JSON.stringify(Object.assign({}, good, { entries: [{ ticket: 'CON-1' }] })),
    JSON.stringify(Object.assign({}, good, { entries: [good.entries[0], good.entries[0]] })),
    JSON.stringify(Object.assign({}, good, { entries: [Object.assign({}, good.entries[0], { ticket: '--x' })] })),
    JSON.stringify(Object.assign({}, good, { entries: [Object.assign({}, good.entries[0], { hold: {} })] })),
  ];
  const commands = [['--json'], [], ['add', 'CON-2', '--why', 'w'], ['set', 'CON-1', '--why', 'w'], ['move', 'CON-1', '--at', '1'],
    ['drop', 'CON-1', '--why', 'w'], ['plan', '--lanes', '3'], ['next']];
  for (const content of bad) {
    F.writeFile(root, content);
    assert.throws(() => file.readQueue(root), (e) => e.message.includes(F.queueFile(root)), content);
    const args = content === '' ? commands : [['--json'], ['next']];
    for (const command of args) {
      const r = F.queue(root, ...command);
      assert.strictEqual(r.status, 1, command.join(' ') + ' on ' + content);
      assert.ok(r.err.includes(F.queueFile(root)), r.err);
    }
    assert.strictEqual(fs.readFileSync(F.queueFile(root), 'utf8'), content);
  }
  fs.unlinkSync(F.queueFile(root));
  fs.symlinkSync(path.join(root, 'nowhere'), F.queueFile(root));
  assert.throws(() => file.readQueue(root), /cannot read the queue file/);
});

test('every change raises rev, keeps unknown fields and appends a log line', () => {
  const root = F.project();
  F.add(root, 'CON-1', '--by', 'owner');
  const q = F.readFile(root);
  q.extra = 1;
  q.entries[0].extra = 2;
  F.writeFile(root, q);
  F.ok(root, 'plan', '--note', 'night');
  const after = F.readFile(root);
  assert.deepStrictEqual([after.rev, after.extra, after.entries[0].extra, after.note], [2, 1, 2, 'night']);
  const log = fs.readFileSync(file.logPath(root), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepStrictEqual(log.map((l) => [l.rev, l.by, l.action, l.ticket]), [[1, 'owner', 'add', 'CON-1'], [2, 'driver', 'plan', null]]);
  assert.ok(log.every((l) => l.t && l.session && l.why));
});

test('a lock held by a live process is waited for; empty, stale and dead locks are taken over', () => {
  const root = F.project({ repo: false });
  const dir = file.lockDir(root);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '4'), JSON.stringify({ pid: process.pid, t: Date.now() }));
  assert.throws(() => file.mutate(root, META, setNote('x'), { waitMs: 50 }), /locked by another writer/);
  assert.strictEqual(file.readQueue(root).rev, 0);
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  const leftovers = [
    JSON.stringify({ pid: process.pid, t: Date.now() - file.LOCK_STALE_MS - 1 }),
    '', JSON.stringify({ pid: dead, t: Date.now() }),
  ];
  let top = 4;
  for (const content of leftovers) {
    fs.writeFileSync(path.join(dir, String(++top)), content);
    file.mutate(root, META, setNote('after ' + top), { waitMs: 50 });
    top++;
    assert.strictEqual(file.readQueue(root).note, 'after ' + (top - 1));
    assert.ok(fs.existsSync(path.join(dir, top + '.done')), 'numbers only rise');
  }
});

test('a writer that lost the lock writes nothing', () => {
  const root = F.project({ repo: false });
  file.mutate(root, META, setNote('old'));
  assert.throws(() => file.mutate(root, META, (q) => {
    fs.writeFileSync(path.join(file.lockDir(root), '99'), '{}');
    q.note = 'new';
    return [{ action: 'plan' }];
  }), /lost the queue lock/);
  assert.strictEqual(file.readQueue(root).note, 'old');
});
