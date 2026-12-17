'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const F = require('./support/answer-fixture');

// CON-216: `concertino answer` names the escalation it answers. These tests run
// the real command as a subprocess against throwaway git repos.

const T = 'CON-1';

// A fixture with two open escalations, X then Y.
function two(opts) {
  const root = F.newRoot(opts);
  const x = F.raise(root, T, ['question=first question', 'options=a,b']);
  const y = F.raise(root, T, ['question=second question', 'options=c,d']);
  return { root, x, y };
}

function refused(r, code) {
  assert.equal(r.status, code === undefined ? 1 : code, r.out);
  assert.match(r.out, /nothing was recorded/i, r.out);
}

// A final-gate verdict (REFUTE) sits in the log before the raises. `ref` is
// absent, so only an owner answer can clear it.
function gateFinal(root) {
  const log = path.join(F.runDir(root, T), 'events.jsonl');
  const out = execFileSync('node', [path.join(F.NEW_SCRIPTS, 'lib', 'gate-verdicts.cjs'), log, path.join(root, '.concertino', 'runs'), T], { encoding: 'utf8' });
  return out.split('\n').find((l) => l.startsWith('GATE|final|')).split('|')[2];
}

function seedVerdict(root) {
  F.append(root, T, { t: 1, kind: 'run.start', ticket: T, project: 'p', role: 'orchestrator' });
  F.append(root, T, { t: 2, kind: 'verdict', ticket: T, project: 'p', role: 'skeptic', gate: 'final', verdict: 'REFUTE', head_sha: 'a'.repeat(40) });
}

// --- criterion 1: both open escalations can be answered -----------------------

for (const order of ['xy', 'yx']) {
  test('two open escalations are each answered by id (' + order + '), each answered event carries its own id', () => {
    const { root, x, y } = two();
    const val = { x: 'a', y: 'c' };
    for (const which of order.split('')) {
      const id = which === 'x' ? x : y;
      const r = F.answer(root, [T, val[which], '--escalation-id', id]);
      assert.equal(r.status, 0, r.out);
    }
    const ev = F.answered(root, T);
    assert.equal(ev.length, 2);
    assert.equal(ev.find((e) => e.escalation_id === x).answer, 'a');
    assert.equal(ev.find((e) => e.escalation_id === y).answer, 'c');
    // The latest raise keeps answer.json; the older one has its own file.
    assert.deepEqual(F.readJson(path.join(F.runDir(root, T), 'answer.json')), { answer: 'c' });
    assert.deepEqual(F.readJson(path.join(F.runDir(root, T), 'answers', x + '.json')), { answer: 'a' });
  });
}

test('an answer to the older escalation does not create or change answer.json', () => {
  const { root, x } = two();
  const r = F.answer(root, [T, 'a', '--escalation-id', x]);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.existsSync(path.join(F.runDir(root, T), 'answer.json')), false);
});

test('escalations raised and answered one after another keep working', () => {
  const root = F.newRoot();
  const a = F.raise(root, T, ['question=one', 'options=a,b']);
  assert.equal(F.answer(root, [T, 'a']).status, 0);
  const b = F.raise(root, T, ['question=two', 'options=c,d']);
  assert.equal(F.answer(root, [T, 'c']).status, 0);
  const ev = F.answered(root, T);
  assert.deepEqual(ev.map((e) => [e.escalation_id, e.answer]), [[a, 'a'], [b, 'c']]);
});

// --- the owner's ruling: several open and no id --------------------------------

test('several open and no id: refused, nothing written, each printed command works as printed', () => {
  const { root, x, y } = two();
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'approve', '--channel=chat']);
  refused(r);
  assert.deepEqual(F.snapshot(root, T), before);
  const cmds = F.printedCommands(r.out);
  assert.equal(cmds.length, 2, r.out);
  assert.ok(r.out.includes(x) && r.out.includes(y));
  assert.ok(r.out.includes('first question') && r.out.includes('second question'));
  for (const c of cmds) assert.match(c, /--channel=chat/);
  for (const c of cmds) {
    const run = F.runPrinted(c, root);
    assert.equal(run.status, 0, run.out);
  }
  const ev = F.answered(root, T);
  assert.deepEqual(ev.map((e) => e.escalation_id).sort(), [x, y].sort());
  for (const e of ev) {
    assert.equal(e.answer, 'approve');
    assert.equal(e.resolution_channel, 'chat');
  }
});

test('the latest raise is the only open one: answered as before, with its id', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['question=one', 'options=a,b']);
  F.answer(root, [T, 'a']);
  const y = F.raise(root, T, ['question=two', 'options=c,d']);
  const r = F.answer(root, [T, 'c']);
  assert.equal(r.status, 0, r.out);
  assert.equal(F.answered(root, T).pop().escalation_id, y);
  assert.notEqual(x, y);
});

// --- one log: the command writes where emit-event.sh writes -------------------

const VARIANTS = [
  { label: 'a lower-case ticket', ticket: 'con-1' },
  { label: 'a call from inside a linked worktree', cwd: true },
  { label: '--out at a linked worktree', out: true },
];

function callVariant(root, v, value) {
  const args = [v.ticket || T, value];
  const wt = F.newWorktree(root);
  const r = v.cwd ? F.answer(root, args, { cwd: wt, noOut: true })
    : v.out ? F.answer(root, args, { out: wt })
      : F.answer(root, args);
  return { r, wt };
}

for (const v of VARIANTS) {
  test('two open, no id, from ' + v.label + ': refused, nothing recorded anywhere, gate still refused', () => {
    const root = F.newRoot();
    seedVerdict(root);
    F.raise(root, T, ['question=first', 'options=a,b']);
    F.raise(root, T, ['question=second', 'options=c,d']);
    const before = F.snapshot(root, T);
    const { r, wt } = callVariant(root, v, 'proceed-to-delivery');
    refused(r);
    assert.deepEqual(F.snapshot(root, T), before);
    assert.equal(fs.existsSync(path.join(wt, '.concertino')), false);
    assert.equal(gateFinal(root), 'fail');
  });

  test('one open, from ' + v.label + ': recorded with its id in the main checkout', () => {
    const root = F.newRoot();
    const x = F.raise(root, T, ['question=only', 'options=a,b']);
    const { r, wt } = callVariant(root, v, 'a');
    assert.equal(r.status, 0, r.out);
    const ev = F.answered(root, T);
    assert.equal(ev.length, 1);
    assert.equal(ev[0].escalation_id, x);
    assert.equal(fs.existsSync(path.join(wt, '.concertino')), false);
  });
}

test('no git repository: refused, nothing recorded', () => {
  const root = F.newRoot({ noGit: true });
  const r = F.answer(root, [T, 'a']);
  refused(r);
  assert.equal(fs.existsSync(path.join(root, '.concertino')), false);
});

test('a ticket id emit-event.sh would drop: refused, nothing recorded', () => {
  const root = F.newRoot();
  for (const bad of ['no-digit-end-x', '../x1', 'a b1']) {
    refused(F.answer(root, [bad, 'a']));
  }
  assert.equal(fs.existsSync(path.join(root, '.concertino')), false);
});

test('no emit-event.sh anywhere: refused, nothing recorded', () => {
  const root = F.newRoot({ noScript: true });
  const r = F.answer(root, [T, 'a']);
  refused(r);
  assert.equal(fs.existsSync(path.join(root, '.concertino', 'runs', T, 'answer.json')), false);
});

// --- the dashboard won, an older one is still open ----------------------------

test('the latest raise already answered, an older one open: exit 2, files identical, older one listed, gate still refused', () => {
  const root = F.newRoot();
  seedVerdict(root);
  const x = F.raise(root, T, ['question=abandoned question', 'options=a,b']);
  const y = F.raise(root, T, ['question=newer question', 'options=c,d']);
  assert.equal(F.answer(root, [T, 'c', '--escalation-id', y]).status, 0);
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'proceed-to-delivery', '--channel=chat']);
  refused(r, 2);
  assert.match(r.out, /already answered/i);
  assert.match(r.out, /belonged to the question already answered/i);
  assert.deepEqual(F.snapshot(root, T), before);
  const cmds = F.printedCommands(r.out);
  assert.equal(cmds.length, 1);
  assert.ok(cmds[0].includes(x));
  assert.equal(gateFinal(root), 'fail');
});

// --- criterion 3: an answer that cannot be attributed -------------------------

test('an unknown id is refused with exit 1 and the open escalations listed', () => {
  const { root, x, y } = two();
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'a', '--escalation-id', 'bogus']);
  refused(r);
  assert.ok(r.out.includes(x) && r.out.includes(y));
  assert.deepEqual(F.snapshot(root, T), before);
});

test('an id that is already answered is refused with exit 2', () => {
  const { root, x } = two();
  assert.equal(F.answer(root, [T, 'a', '--escalation-id', x]).status, 0);
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'b', '--escalation-id', x]);
  refused(r, 2);
  assert.match(r.out, /already answered/i);
  assert.deepEqual(F.snapshot(root, T), before);
});

test('an id that the log shows as answered is refused even when no answer file exists', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['question=q', 'options=a,b']);
  F.append(root, T, { t: Date.now(), kind: 'escalation.answered', ticket: T, project: 'p', role: 'orchestrator', escalation_id: x, answer: 'earlier' });
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'again', '--escalation-id', x]);
  refused(r, 2);
  assert.deepEqual(F.snapshot(root, T), before);
});

test('with one escalation open, an empty id and an option without its value are still refused', () => {
  const root = F.newRoot();
  F.raise(root, T, ['question=q', 'options=a,b']);
  const before = F.snapshot(root, T);
  refused(F.answer(root, [T, 'a', '--escalation-id=']));
  refused(F.answer(root, [T, 'a', '--escalation-id', '']));
  refused(F.answer(root, [T, 'a', '--sub']));
  refused(F.answer(root, [T, 'a', '--channel']));
  assert.deepEqual(F.snapshot(root, T), before);
});

test('an empty id, given either way, is refused and the open escalations are listed', () => {
  const { root, x } = two();
  const before = F.snapshot(root, T);
  for (const args of [[T, 'a', '--escalation-id='], [T, 'a', '--escalation-id', '']]) {
    const r = F.answer(root, args);
    refused(r);
    assert.ok(r.out.includes(x));
  }
  assert.deepEqual(F.snapshot(root, T), before);
});

test('an id for a ticket with no raise at all is refused', () => {
  const root = F.newRoot();
  const r = F.answer(root, [T, 'a', '--escalation-id', 'CON-1-1-abc']);
  refused(r);
  assert.deepEqual(F.snapshot(root, T), {});
});

test('a misspelled escalation option is refused, whichever way it is misspelled', () => {
  const { root, x } = two();
  const before = F.snapshot(root, T);
  const cases = [
    [T, 'a', '--escalation_id', x],
    [T, 'a', '--escalation_id=' + x],
    [T, 'a', '-escalation-id', x],
    [T, 'a', '—escalation-id', x],
    [T, 'a', '--escalationid', x],
  ];
  for (const args of cases) {
    const r = F.answer(root, args);
    refused(r);
  }
  assert.deepEqual(F.snapshot(root, T), before);
});

test('an unknown option names itself in the message', () => {
  const { root, x } = two();
  const r = F.answer(root, [T, 'a', '--escalation_id', x]);
  assert.match(r.out, /--escalation_id/);
});

test('an option without its value, and an option given twice, are refused', () => {
  const { root, x, y } = two();
  const before = F.snapshot(root, T);
  refused(F.answer(root, [T, 'a', '--sub'], { noOut: false }));
  refused(F.answer(root, [T, 'a', '--channel'], { noOut: false }));
  refused(F.answer(root, [T, 'a', '--escalation-id', x, '--escalation-id', y]));
  refused(F.answer(root, [T, 'a', '--channel=chat', '--channel=cli', '--escalation-id', x]));
  assert.deepEqual(F.snapshot(root, T), before);
});

test('a third positional argument is refused and says to quote the value', () => {
  const { root, x } = two();
  const r = F.answer(root, [T, 'two', 'words', '--escalation-id', x]);
  refused(r);
  assert.match(r.out, /quote/i);
});

test('a value that starts with -- and holds spaces is still recorded', () => {
  const root = F.newRoot();
  F.raise(root, T, ['question=q', 'options=a,b']);
  const r = F.answer(root, [T, '--squash merge, yes']);
  assert.equal(r.status, 0, r.out);
  assert.equal(F.answered(root, T)[0].answer, '--squash merge, yes');
});

test('an answer.json written by an older run stays readable and still refuses a second answer', () => {
  const root = F.newRoot();
  F.raise(root, T, ['question=q', 'options=a,b']);
  fs.writeFileSync(path.join(F.runDir(root, T), 'answer.json'), JSON.stringify({ answer: 'old' }));
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'new']);
  refused(r, 2);
  assert.match(r.out, /already answered/i);
  assert.deepEqual(F.snapshot(root, T), before);
});

// --- too long an answer ---------------------------------------------------------

test('an answer too long for one event line is refused before any write', () => {
  const { root, x } = two();
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'x'.repeat(4200), '--escalation-id', x]);
  refused(r);
  assert.match(r.out, /too long|4000/i);
  assert.deepEqual(F.snapshot(root, T), before);
});

test('multi-part: the parts already stored count toward the size limit', () => {
  const root = F.newRoot();
  const id = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  assert.equal(F.answer(root, [T, 'p'.repeat(2500), '--sub', '1', '--escalation-id', id]).status, 0);
  const before = F.snapshot(root, T);
  const r = F.answer(root, [T, 'q'.repeat(2500), '--sub', '2', '--escalation-id', id]);
  refused(r);
  assert.deepEqual(F.snapshot(root, T), before);
});

// --- --channel on an older raise ------------------------------------------------

for (const [channel, source] of [['dashboard', 'human'], ['cli', 'human'], ['chat', 'human'], ['self-approved', 'agent-default']]) {
  test('--channel=' + channel + ' by id on an older raise is recorded with that channel', () => {
    const { root, x } = two();
    const r = F.answer(root, [T, 'a', '--escalation-id', x, '--channel=' + channel]);
    assert.equal(r.status, 0, r.out);
    const e = F.answered(root, T)[0];
    assert.equal(e.resolution_channel, channel);
    assert.equal(e.answer_source, source);
    assert.equal(e.escalation_id, x);
  });
}

// --- multi-part escalations -----------------------------------------------------

test('multi-part by id on an older raise: the shape checks use that escalation, not the latest', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  const y = F.raise(root, T, ['question=single', 'options=a,b']);

  const noSub = F.answer(root, [T, 'a', '--escalation-id', x]);
  refused(noSub);
  assert.match(noSub.out, /multi-part/i);
  const subOnSingle = F.answer(root, [T, 'a', '--sub', '1', '--escalation-id', y]);
  refused(subOnSingle);
  assert.match(subOnSingle.out, /single-question/i);

  const first = F.answer(root, [T, 'yes', '--sub', '1', '--escalation-id', x]);
  assert.equal(first.status, 0, first.out);
  assert.match(first.out, /still open/i);
  assert.match(first.out, /still missing: 2\b/);
  assert.equal(F.answered(root, T).length, 0);
  assert.equal(fs.existsSync(path.join(F.runDir(root, T), 'answer.json')), false);

  const second = F.answer(root, [T, 'no', '--sub', '2', '--escalation-id', x]);
  assert.equal(second.status, 0, second.out);
  const ev = F.answered(root, T);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].escalation_id, x);
  assert.deepEqual(JSON.parse(ev[0].sub_answers), ['yes', 'no']);
  const file = F.readJson(path.join(F.runDir(root, T), 'answers', x + '.json'));
  assert.equal(file.complete, true);
});

test('the list has one command per sub-question of a multi-part escalation, none for --total', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  const y = F.raise(root, T, ['question=single', 'options=a,b']);
  const r = F.answer(root, [T, 'a']);
  refused(r);
  const cmds = F.printedCommands(r.out);
  const forX = cmds.filter((c) => c.includes(x));
  const forY = cmds.filter((c) => c.includes(y));
  assert.equal(forX.length, 2, r.out);
  assert.ok(forX.some((c) => /--sub 1\b/.test(c)) && forX.some((c) => /--sub 2\b/.test(c)));
  assert.equal(forY.length, 1);
  assert.doesNotMatch(forY[0], /--sub/);
  for (const c of cmds) assert.doesNotMatch(c, /--total/);
  assert.ok(r.out.includes('first?') && r.out.includes('second?'));
});

test('a caller who gave --sub gets one command, with that --sub, for a multi-part escalation', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  F.raise(root, T, ['question=single', 'options=a,b']);
  const r = F.answer(root, [T, 'a', '--sub', '2']);
  refused(r);
  const forX = F.printedCommands(r.out).filter((c) => c.includes(x));
  assert.equal(forX.length, 1);
  assert.match(forX[0], /--sub 2\b/);
  // The list names the sub-question that --sub picks, so two multi-part
  // escalations can be told apart, and the single question gets no --sub.
  assert.match(r.out, /second\?/);
  assert.doesNotMatch(r.out, /first\?/);
  const y = F.events(root, T).filter((e) => e.kind === 'escalation.raised')[1].escalation_id;
  const forY = F.printedCommands(r.out).filter((c) => c.includes(y));
  assert.equal(forY.length, 1);
  assert.doesNotMatch(forY[0], /--sub/);
});

test('a --sub that does not fit the escalation lists its sub-questions as without --sub', () => {
  const root = F.newRoot();
  const x = F.raise(root, T, ['sub_questions=' + F.SUBS]);
  F.raise(root, T, ['question=single', 'options=a,b']);
  const r = F.answer(root, [T, 'a', '--sub', '9']);
  refused(r);
  const forX = F.printedCommands(r.out).filter((c) => c.includes(x));
  assert.equal(forX.length, 2);
  assert.ok(r.out.includes('first?') && r.out.includes('second?'));
});

test('the Claude Code command text says the command refuses when the id is MISSING', () => {
  const text = fs.readFileSync(path.join(F.REPO, 'adapters', 'claude-code', 'command.md'), 'utf8');
  assert.match(text.replace(/\s+/g, ' '), /several open and no `--escalation-id <id>`, it records nothing and lists them/);
  assert.doesNotMatch(text.replace(/\s+/g, ' '), /when several are open: it then refuses/);
});

// --- the list itself ------------------------------------------------------------

test('control characters are removed and a long question is clipped; a raise without an id cannot be named', () => {
  const root = F.newRoot();
  const base = { ticket: T, project: 'p', role: 'orchestrator', kind: 'escalation.raised' };
  F.append(root, T, Object.assign({}, base, { t: 1, question: 'old question without id', options: 'a,b' }));
  F.append(root, T, Object.assign({}, base, { t: 2, escalation_id: 'CON-1-2-aaaaaa', question: '\u001b[31mred\u001b[0m' + 'x'.repeat(500), options: 'a,b' }));
  F.append(root, T, Object.assign({}, base, { t: 3, escalation_id: 'CON-1-3-bbbbbb', question: 'third', options: 'a,b' }));
  const r = F.answer(root, [T, 'a']);
  refused(r);
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(r.out, /\x1b/, 'no raw escape sequence from a question may reach the terminal');
  assert.doesNotMatch(r.out, /x{201}/);
  assert.match(r.out, /x{100}/);
  assert.match(r.out, /old question without id/);
  assert.match(r.out, /raised again/i);
  const cmds = F.printedCommands(r.out);
  assert.equal(cmds.length, 2, 'the raise without an id gets no command');
});

test('the list quotes a value with quotes and spaces, and an --out with a space, so each command runs as printed', () => {
  const root = F.newRoot({ name: 'my dir' });
  const x = F.raise(root, T, ['question=first', 'options=a,b']);
  const y = F.raise(root, T, ['question=second', 'options=c,d']);
  const value = "it's a \"fine\" value";
  const r = F.answer(root, [T, value, '--channel=chat']);
  refused(r);
  const cmds = F.printedCommands(r.out);
  assert.equal(cmds.length, 2);
  for (const c of cmds) assert.match(c, /--out=/);
  for (const c of cmds) assert.equal(F.runPrinted(c, os_tmp()).status, 0);
  const ev = F.answered(root, T);
  assert.deepEqual(ev.map((e) => e.escalation_id).sort(), [x, y].sort());
  for (const e of ev) assert.equal(e.answer, value);
});

function os_tmp() { return require('node:os').tmpdir(); }

test('once the older one is answered, the latest is the only open one and a call without id answers it', () => {
  const { root, x, y } = two();
  assert.equal(F.answer(root, [T, 'a', '--escalation-id', x]).status, 0);
  // Now only Y is open and it is the latest: a call without id answers it.
  const r = F.answer(root, [T, 'c']);
  assert.equal(r.status, 0, r.out);
  assert.equal(F.answered(root, T).pop().escalation_id, y);
});
