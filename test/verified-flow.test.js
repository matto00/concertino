'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/form-answers');
const { raises } = require('../lib/next/answers');
const { answerForm } = require('./support/verified-answer');

// CON-342: a question raised with answer_via=form is closed by the form hook's
// one owner event; no caller can write that answer.

const T = 'CON-1';
const OLD_EMIT = path.join(__dirname, 'scripts', 'fixtures', 'old-emit-event', 'emit-event.sh');

const run = (root, args, env, script = F.EMIT) => spawnSync('bash', [script, ...args],
  { cwd: root, env: Object.assign({}, F.ENV, env), encoding: 'utf8', timeout: 90000 });
const logFile = (root, ticket = T) => path.join(root, '.concertino', 'runs', ticket, 'events.jsonl');
const ofKind = (root, kind) => F.events(root, T).filter((e) => e.kind === kind);
const raisedId = (root) => ofKind(root, 'escalation.raised').pop().escalation_id;

function open(opts) {
  const root = F.project();
  const id = F.escalate(root, T, Object.assign({ form: true }, opts));
  return { root, id };
}

// ---------- the event writer ------------------------------------------------

test('a caller cannot supply an owner or human answer', () => {
  const { root, id } = open();
  const before = fs.readFileSync(logFile(root), 'utf8');
  for (const source of ['owner', 'human']) {
    for (const extra of [[], ['answer_source=driver']]) {
      const r = run(root, ['escalation.answered', 'ticket=' + T, 'answer=halt', 'escalation_id=' + id,
        'answer_source=' + source, ...extra]);
      assert.strictEqual(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /cannot be supplied/);
    }
  }
  assert.strictEqual(fs.readFileSync(logFile(root), 'utf8'), before);
  assert.strictEqual(run(root, ['escalation.answered', 'ticket=' + T, 'answer=halt', 'answer_source=driver']).status, 0);
});

test('--raise-only prints the id for a form question only', () => {
  const root = F.project();
  const base = ['escalation', '--raise-only', 'ticket=' + T, 'question=q', 'options=a,b'];
  const plain = run(root, base);
  assert.deepStrictEqual([plain.status, plain.stdout], [0, '']);
  const form = run(root, [...base, 'answer_via=form']);
  assert.strictEqual(form.status, 0, form.stderr);
  assert.strictEqual(form.stdout, 'ESCALATION ' + raisedId(root) + '\n');
  assert.strictEqual(ofKind(root, 'escalation.raised').pop().answer_via, 'form');
});

// ---------- the form hook ---------------------------------------------------

test('a chosen option is the one owner event, and closes the question', () => {
  const { root, id } = open();
  const input = F.ask(root, id);
  const told = F.answer(input, ['Ship it']);
  assert.match(told, new RegExp('recorded proceed-to-delivery; verify it, then send the run RESUME ' + T));
  assert.doesNotMatch(told, /raise the question again/);
  const [event, ...more] = F.records(root, T);
  assert.strictEqual(more.length, 0);
  assert.strictEqual(event.answer_source, 'owner');
  assert.strictEqual(event.resolution_channel, 'chat');
  assert.strictEqual(event.answer, 'proceed-to-delivery');
  assert.strictEqual(event.form_answer, 'Ship it');
  assert.strictEqual(event.escalation_id, id);
  assert.ok(fs.existsSync(path.join(root, event.record)));

  // A second form records nothing, and both commands say it is answered.
  assert.match(F.answer(input, ['Stop'], { toolUseId: 'toolu_2' }), /NOT recorded \(the run log holds no open escalation/);
  assert.strictEqual(F.records(root, T).length, 1);
  assert.match(F.cli(root, ['ask', id, '--question', 'Again?']).stderr, /already answered/);
  const rule = F.cli(root, ['rule', id, 'halt', '--reason', 'r']);
  assert.strictEqual(rule.status, 2, rule.stderr);
});

test('a repeat firing of the closing form adds no second event', () => {
  const { root, id } = open();
  const { post } = F.payloads(F.ask(root, id), ['Stop']);
  F.fire(post);
  assert.match(F.fire(post), /already recorded; verify it/);
  assert.strictEqual(F.records(root, T).length, 1);
});

test('the hook writes the fields the event writer would', () => {
  const root = F.project();
  const env = { CLAUDE_CODE_SESSION_ID: 's'.repeat(200) };
  const id = F.escalate(root, T, { form: true });
  const { post } = F.payloads(F.ask(root, id), ['Stop']);
  F.fire(post, env);
  assert.strictEqual(run(root, ['note', 'ticket=' + T, 'project=demo', 'role=script'], env).status, 0);
  const own = F.records(root, T)[0];
  const emitted = ofKind(root, 'note')[0];
  const common = (e) => [typeof e.t, e.project, e.ticket, e.role, e.session];
  assert.strictEqual(own.answer_source, 'owner'); // the line the hook appends itself
  assert.deepStrictEqual(common(own), common(emitted));
  assert.strictEqual(own.session.length, 128);
  assert.deepStrictEqual(Object.keys(own).slice(0, 6), ['t', 'kind', 'project', 'ticket', 'role', 'session']);
});

test('free text on a gate question stays a record: the same id is asked again', () => {
  const { root, id } = open();
  const input = F.ask(root, id);
  const told = F.answer(input, ['ship, but later']);
  assert.match(told, /recorded free text; the question stays open, ask the same id again; do not resume the run/);
  assert.doesNotMatch(told, /RESUME|raise the question again/);
  const [event] = F.records(root, T);
  assert.strictEqual(event.answer_source, 'form-hook');
  assert.strictEqual('answer' in event, false);
  assert.match(F.answer(input, ['Stop'], { toolUseId: 'toolu_2' }), /RESUME/);
  assert.strictEqual(F.records(root, T).pop().answer_source, 'owner');

  // With a transcript behind the free text, the same id is also asked again.
  const second = open();
  answerForm(second.root, T, { id: second.id, choose: [{ text: 'later' }], config: F.ENV.CLAUDE_CONFIG_DIR });
  assert.strictEqual(F.cli(second.root, ['verify', second.id]).status, 0);
  F.ask(second.root, second.id);
});

test('free text on a question with no gate option is the answer', () => {
  const { root, id } = open({ options: 'as-recommended,leave-open' });
  const input = F.ask(root, id, ['--question', 'Which?', '--option', 'Yes=as-recommended', '--option', 'No=leave-open']);
  assert.match(F.answer(input, ['neither, rename it']), /recorded free text; verify it, then send the run RESUME/);
  const [event] = F.records(root, T);
  assert.deepStrictEqual([event.answer_source, event.answer], ['owner', 'neither, rename it']);
});

test('sub-questions close with sub_answers, the option else the text', () => {
  const root = F.project();
  const subs = [{ question: 'a', options: ['yes', 'no'] }, { question: 'b', options: ['x', 'y'] }];
  const id = F.escalate(root, T, { subs, form: true });
  const input = F.ask(root, id, ['--question', 'A?', '--option', 'Yes=yes', '--option', 'No=no',
    '--question', 'B?', '--option', 'X=x', '--option', 'Y=y']);
  F.answer(input, ['Yes', 'something else']);
  const [event] = F.records(root, T);
  assert.strictEqual(event.answer_source, 'owner');
  assert.deepStrictEqual(JSON.parse(event.sub_answers), ['yes', 'something else']);
});

test('a long answer leaves the line whole: the text stays in the record', () => {
  const { root, id } = open({ options: 'a,b' });
  const input = F.ask(root, id, ['--question', 'Which?', '--option', 'A=a', '--option', 'B=b']);
  const words = 'é'.repeat(3000);
  F.answer(input, [words]);
  const [event] = F.records(root, T);
  assert.strictEqual(event.answer_source, 'owner');
  assert.strictEqual('answer' in event, false);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, event.record), 'utf8')).parts[0].answer, words);
  for (const line of fs.readFileSync(logFile(root), 'utf8').split('\n')) assert.ok(Buffer.byteLength(line) < 4000);
});

test('a form holding both kinds tells only the unstamped one to be raised again', () => {
  const root = F.project();
  const one = F.ask(root, F.escalate(root, 'CON-1', { form: true }));
  const two = F.ask(root, F.escalate(root, 'CON-2'));
  const told = F.answer({ questions: [...one.questions, ...two.questions], metadata: one.metadata }, ['Stop', 'Stop']);
  const [stamped, plain] = told.split('; CON-2-');
  assert.match(stamped, /RESUME CON-1/);
  assert.doesNotMatch(stamped, /raise the question again/);
  assert.match(plain, /raise the question again with answer_via=form/);
});

test('a question raised by scripts from before the switch is closed the same way', () => {
  const root = F.project();
  const r = run(root, ['escalation', '--raise-only', 'ticket=' + T, 'question=q', 'options=proceed-to-delivery,halt',
    'answer_via=form'], {}, OLD_EMIT);
  assert.strictEqual(r.status, 0, r.stderr);
  F.answer(F.ask(root, raisedId(root)), ['Stop']);
  assert.strictEqual(F.records(root, T)[0].answer_source, 'owner');
});

// ---------- ask and answer --------------------------------------------------

test('a form question asks past a worktree with scripts from before form records', () => {
  for (const form of [true, false]) {
    const root = F.project();
    const id = F.escalate(root, T, { form });
    const stale = path.join(root, '.concertino', 'worktrees', T, 'scripts', 'concertino');
    fs.mkdirSync(stale, { recursive: true });
    fs.writeFileSync(path.join(stale, 'emit-event.sh'), '# an older copy\n');
    const r = F.cli(root, ['ask', id, '--question', 'Q?', '--option', 'Go=proceed-to-delivery', '--option', 'Stop=halt']);
    assert.strictEqual(r.status, form ? 0 : 1, r.stderr);
    // The main checkout's copy is checked either way.
    fs.writeFileSync(path.join(root, 'scripts', 'concertino', 'emit-event.sh'), '# an older copy\n');
    assert.strictEqual(F.cli(root, ['ask', id, '--question', 'Q?', '--option', 'Go=proceed-to-delivery',
      '--option', 'Stop=halt']).status, 1);
  }
});

test('a form question the form cannot hold is to be raised again', () => {
  const { root, id } = open({ options: 'a,b,c,d,e' });
  const r = F.cli(root, ['ask', id, '--question', 'Q?', '--option', 'A=a']);
  assert.match(r.stderr, /raise it again/);
  assert.doesNotMatch(r.stderr, /with answer_via=form/);
});

test('ask --show prints the open question and registers nothing', () => {
  const root = F.project();
  const id = F.escalate(root, T, { form: true });
  const r = F.cli(root, ['ask', id, '--show']);
  assert.strictEqual(r.status, 0, r.stderr);
  const gates = require('../core/scripts/lib/answer-policy.json').gatePassing;
  assert.deepStrictEqual(JSON.parse(r.stdout), {
    escalationId: id,
    ticket: T,
    role: ofKind(root, 'escalation.raised')[0].role,
    question: 'Which way?',
    options: ['proceed-to-delivery', 'halt'],
    context: null,
    gates: { 'proceed-to-delivery': gates['proceed-to-delivery'].description },
  });
  assert.strictEqual(fs.existsSync(path.join(root, '.concertino', 'asks')), false);
  assert.match(F.cli(root, ['ask', id, '--show', '--question', 'Q']).stderr, /takes no --question/);
  run(root, ['escalation.answered', 'ticket=' + T, 'answer=halt', 'answer_source=driver', 'escalation_id=' + id]);
  assert.match(F.cli(root, ['ask', id, '--show']).stderr, /already answered/);

  const sub = F.escalate(root, 'CON-2', { subs: [{ question: 'a?', options: ['y', 'n'] }] });
  assert.deepStrictEqual(JSON.parse(F.cli(root, ['ask', sub, '--show']).stdout).subQuestions,
    [{ question: 'a?', options: ['y', 'n'] }]);
});

// ---------- readers ---------------------------------------------------------

test('next: only the owner or a ruling answers a form question', () => {
  const events = (form, source) => [
    { kind: 'escalation.raised', escalation_id: 'e', options: 'a,b', ...(form ? { answer_via: 'form' } : {}) },
    { kind: 'escalation.answered', escalation_id: 'e', answer: 'a', ...(source ? { answer_source: source } : {}) },
  ];
  for (const source of [undefined, 'human', 'owner', 'driver', 'agent-default']) {
    const [plain] = raises(events(false, source));
    assert.strictEqual(!!plain.answer, source !== 'agent-default', 'unstamped ' + source);
    const [form] = raises(events(true, source));
    assert.strictEqual(!!form.answer, source === 'owner' || source === 'driver', 'form ' + source);
    assert.strictEqual(form.ignored, null, 'form ' + source + ' stays open');
  }
});
