'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./support/form-answers');

const asksDir = (root) => path.join(root, '.concertino', 'asks');
const registered = (root) => (fs.existsSync(asksDir(root)) ? fs.readdirSync(asksDir(root)) : []);

function refused(root, id, args, pattern) {
  const r = F.cli(root, ['ask', id, ...args]);
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, pattern);
  assert.match(r.stderr, /nothing was registered/);
  assert.deepStrictEqual(registered(root), []);
}

const q = ['--question', 'Which way?'];
const ship = ['--option', 'Ship it=proceed-to-delivery'];
const stop = ['--option', 'Stop=halt'];

test('ask prints the exact form input and registers it', () => {
  const root = F.project();
  const id = F.escalate(root, 'CON-1');
  const out = F.ask(root, id);
  assert.deepStrictEqual(Object.keys(out), ['questions', 'metadata']);
  assert.deepStrictEqual(out.metadata, { source: 'concertino:' + root });
  const [question] = out.questions;
  assert.match(question.question, /^Which way\? \[CON-1 [0-9a-f]{12}\]$/);
  assert.deepStrictEqual(Object.assign({}, question, { question: '' }), {
    question: '',
    header: 'CON-1',
    options: [
      { label: 'Ship it', description: require('../core/scripts/lib/answer-policy.json').gatePassing['proceed-to-delivery'].description },
      { label: 'Stop', description: 'The run stops here.' },
    ],
    multiSelect: false,
  });
  const reg = JSON.parse(fs.readFileSync(path.join(asksDir(root), id + '.json'), 'utf8'));
  const head = F.git(path.join(root, '.concertino', 'worktrees', 'CON-1'), 'rev-parse', 'HEAD');
  assert.deepStrictEqual(reg.parts, [{ index: 0, headSha: head, question, map: { 'Ship it': 'proceed-to-delivery', Stop: 'halt' } }]);
  assert.strictEqual(reg.headSha, head);
});

test('an option without --means gets the neutral description', () => {
  const root = F.project();
  const out = F.ask(root, F.escalate(root, 'CON-1'), [...q, ...ship, ...stop]);
  assert.strictEqual(out.questions[0].options[1].description, 'Records the choice "halt".');
});

test('a mapping that omits, invents or repeats an option is refused', () => {
  const root = F.project();
  const id = F.escalate(root, 'CON-1', { options: 'proceed-to-delivery,halt,wait' });
  refused(root, id, [...q, ...ship, ...stop], /leaves out: wait/);
  refused(root, id, [...q, ...ship, ...stop, '--option', 'No=nothing'], /no option "nothing"/);
  refused(root, id, [...q, ...ship, ...stop, '--option', 'Again=halt'], /mapped twice/);
  refused(root, id, [...q, ...ship, '--option', 'Ship it=halt'], /used twice/);
});

test('--means on a gate-passing option is refused, for each such option', () => {
  for (const token of ['proceed-to-execution', 'proceed-to-delivery']) {
    const root = F.project();
    const id = F.escalate(root, 'CON-1', { options: token + ',halt' });
    refused(root, id, [...q, '--option', 'Go=' + token, '--means', 'harmless', ...stop], /description is fixed/);
  }
});

test('a question with one or five options is refused', () => {
  const root = F.project();
  refused(root, F.escalate(root, 'CON-1', { options: 'halt' }), [...q, ...stop], /2 to 4 options/);
  const five = F.escalate(root, 'CON-2', { options: 'a,b,c,d,e' });
  refused(root, five, [...q, ...['a', 'b', 'c', 'd', 'e'].flatMap((t) => ['--option', t + '=' + t])], /2 to 4 options/);
});

test('the label is split at the last "="', () => {
  const root = F.project();
  const out = F.ask(root, F.escalate(root, 'CON-1'), [...q, '--option', 'a=b=proceed-to-delivery', ...stop]);
  assert.strictEqual(out.questions[0].options[0].label, 'a=b');
});

test('sub-questions take one group each, in order; more than four are refused', () => {
  const root = F.project();
  const sub = (n) => ({ question: 'Q' + n, options: ['yes', 'no'] });
  const group = (n) => ['--question', 'Part ' + n + '?', '--option', 'Yes=yes', '--option', 'No=no'];
  const two = F.escalate(root, 'CON-1', { subs: [sub(1), sub(2)] });
  refused(root, two, group(1), /2 question\(s\)/);
  const out = F.ask(root, two, [...group(1), ...group(2)]);
  assert.strictEqual(out.questions.length, 2);
  assert.notStrictEqual(out.questions[0].question.slice(-14), out.questions[1].question.slice(-14));
  fs.rmSync(asksDir(root), { recursive: true });
  const five = F.escalate(root, 'CON-2', { subs: [1, 2, 3, 4, 5].map(sub) });
  refused(root, five, [1, 2, 3, 4, 5].flatMap(group), /the form holds 4/);
});

test('two tickets never share a question text', () => {
  const root = F.project();
  const one = F.ask(root, F.escalate(root, 'CON-1'));
  const two = F.ask(root, F.escalate(root, 'CON-2'));
  assert.notStrictEqual(one.questions[0].question, two.questions[0].question);
});

test('an unknown, ambiguous or answered id is refused', () => {
  const root = F.project();
  const id = F.escalate(root, 'CON-1');
  refused(root, 'CON-1-0-abc', [...q, ...ship, ...stop], /no escalation with id/);
  const other = path.join(root, '.concertino', 'runs', 'CON-2');
  fs.mkdirSync(other, { recursive: true });
  fs.copyFileSync(path.join(root, '.concertino', 'runs', 'CON-1', 'events.jsonl'), path.join(other, 'events.jsonl'));
  refused(root, id, [...q, ...ship, ...stop], /several run logs/);
  fs.rmSync(other, { recursive: true });
  F.emit(root, ['escalation.answered', 'ticket=CON-1', 'answer=halt', 'escalation_id=' + id]);
  refused(root, id, [...q, ...ship, ...stop], /already answered/);
});

test('the same text and options cannot come to mean other options', () => {
  const root = F.project();
  const id = F.escalate(root, 'CON-1', { options: 'a,b' });
  const form = (x, y, wording = 'Which way?') => ['--question', wording, '--option', 'One=' + x, '--means', 'm1',
    '--option', 'Two=' + y, '--means', 'm2'];
  const text = (x, y) => F.ask(root, id, form(x, y)).questions[0].question;
  const first = text('a', 'b');
  assert.strictEqual(text('a', 'b'), first);
  // The question's code is over the mapping, so a remap has another text.
  assert.notStrictEqual(text('b', 'a'), first);
  // Every earlier wording stays registered, so an answer to it still verifies.
  F.ask(root, id, form('a', 'b', 'And now?'));
  const reg = JSON.parse(fs.readFileSync(path.join(asksDir(root), id + '.json'), 'utf8'));
  assert.ok(reg.history.some((p) => p.question.question === first));
});

test('ask refuses a rendered copy that predates form records, in the checkout or the worktree', () => {
  const root = F.project();
  const id = F.escalate(root, 'CON-1');
  const worktree = path.join(root, '.concertino', 'worktrees', 'CON-1');
  const form = [...q, ...ship, ...stop];
  for (const [dir, file] of [[root, 'emit-event.sh'], [root, 'lib/gate-verdicts.cjs'], [worktree, 'emit-event.sh']]) {
    F.render(root);
    F.render(worktree);
    fs.writeFileSync(path.join(dir, 'scripts', 'concertino', file), '# an older copy\n');
    refused(root, id, form, /concertino sync/);
  }
  F.render(worktree);
  assert.strictEqual(F.cli(root, ['ask', id, ...form]).status, 0);
});
