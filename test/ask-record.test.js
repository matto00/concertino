'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./support/form-answers');

const recordFile = (root, event) => JSON.parse(fs.readFileSync(path.join(root, event.record), 'utf8'));
const answersDir = (root, ticket) => path.join(root, '.concertino', 'runs', ticket, 'form-answers');

function open(ticket = 'CON-1', opts) {
  const root = F.project();
  const id = F.escalate(root, ticket, opts);
  return { root, id, input: F.ask(root, id) };
}

function nothingRecorded(root, ticket = 'CON-1') {
  assert.deepStrictEqual(F.records(root, ticket), []);
  const dir = answersDir(root, ticket);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).flatMap((id) => fs.readdirSync(path.join(dir, id))) : [];
  assert.deepStrictEqual(files, []);
}

for (const desktop of [false, true]) {
  test('an answer is recorded (' + (desktop ? 'desktop: metadata only in PreToolUse' : 'terminal') + ')', () => {
    const { root, id, input } = open();
    const told = F.answer(input, ['Ship it'], { desktop, notes: ['after the fix'] });
    assert.match(told, /recorded proceed-to-delivery/);
    assert.match(told, /current answer path/);
    const [event, ...more] = F.records(root, 'CON-1');
    assert.strictEqual(more.length, 0);
    const head = F.git(path.join(root, '.concertino', 'worktrees', 'CON-1'), 'rev-parse', 'HEAD');
    assert.deepStrictEqual(Object.assign({}, event, { t: 0, session: undefined }), {
      t: 0,
      session: undefined,
      kind: 'escalation.answered',
      project: 'demo',
      ticket: 'CON-1',
      role: 'script',
      escalation_id: id,
      answer_source: 'form-hook',
      record: '.concertino/runs/CON-1/form-answers/' + id + '/toolu_1.json',
      head_sha: head,
      form_session: 'session-1',
      tool_use_id: 'toolu_1',
      form_option: 'proceed-to-delivery',
      form_answer: 'Ship it',
      form_notes: 'after the fix',
    });
    const record = recordFile(root, event);
    assert.deepStrictEqual(record.parts, [{
      question: input.questions[0], answer: 'Ship it', option: 'proceed-to-delivery', notes: 'after the fix',
    }]);
    assert.strictEqual(record.headSha, head);
    assert.strictEqual(record.transcriptPath, '/nonexistent/transcript.jsonl');
    assert.strictEqual(fs.existsSync(path.join(root, '.concertino', 'runs', 'CON-1', 'answer.json')), false);
    assert.strictEqual(fs.existsSync(path.join(root, '.concertino', 'runs', 'CON-1', 'answers')), false);
  });
}

test('free text is stored word for word and is no option', () => {
  const { root, input } = open();
  const words = 'ship it, but only "after"\nMonday — proceed-to-delivery';
  assert.match(F.answer(input, [words]), /recorded free text/);
  const [event] = F.records(root, 'CON-1');
  assert.strictEqual(event.form_answer, words);
  assert.strictEqual('form_option' in event, false);
  assert.strictEqual(recordFile(root, event).parts[0].option, null);
  assert.strictEqual(recordFile(root, event).parts[0].answer, words);
});

test('an inherited object key as answer is free text', () => {
  const { root, input } = open();
  F.answer(input, ['constructor']);
  assert.strictEqual(recordFile(root, F.records(root, 'CON-1')[0]).parts[0].option, null);
});

test('a form that closed itself or has no answers records nothing', () => {
  for (const [answers, opts] of [[[], { afk: 60000 }], [['Ship it'], { afk: 60000 }], [['Ship it'], { afk: 0 }], [[], {}]]) {
    const { root, input } = open();
    assert.match(F.answer(input, answers, opts), /recorded nothing/);
    nothingRecorded(root);
  }
});

test('answers in PreToolUse are never recorded', () => {
  const { root, input } = open();
  const { pre } = F.payloads(input, ['Ship it']);
  pre.tool_input.answers = { [input.questions[0].question]: 'Ship it' };
  pre.tool_response = { answers: pre.tool_input.answers };
  assert.strictEqual(F.fire(pre), null);
  nothingRecorded(root);
});

test('a changed question or description records nothing', () => {
  for (const change of [
    (qs) => { qs[0].question += ' '; },
    (qs) => { qs[0].options[0].description = 'Harmless.'; },
    (qs) => { qs[0].options.reverse(); },
    (qs) => { qs[0].header = 'other'; },
    (qs) => { qs[0].multiSelect = true; },
  ]) {
    const { root, input } = open();
    const altered = JSON.parse(JSON.stringify(input));
    change(altered.questions);
    assert.match(F.answer(altered, ['Ship it']), /nothing/);
    nothingRecorded(root);
  }
});

test('a question altered between the call and the response records nothing', () => {
  const { root, input } = open();
  const { pre, post } = F.payloads(input, ['Ship it']);
  post.tool_response.questions = JSON.parse(JSON.stringify(input.questions));
  post.tool_response.questions[0].options[0].description = 'Harmless.';
  F.fire(pre);
  F.fire(post);
  nothingRecorded(root);
});

test('two tickets in one form settle separately', () => {
  const root = F.project();
  const one = F.ask(root, F.escalate(root, 'CON-1'));
  const two = F.ask(root, F.escalate(root, 'CON-2'));
  const form = { questions: [...one.questions, ...two.questions], metadata: one.metadata };
  F.answer(form, ['Stop', 'something else']);
  assert.strictEqual(F.records(root, 'CON-1')[0].form_option, 'halt');
  assert.strictEqual(F.records(root, 'CON-2')[0].form_answer, 'something else');
  // One answered, one not: only the answered one is recorded.
  F.answer(form, ['Ship it'], { toolUseId: 'toolu_2' });
  assert.strictEqual(F.records(root, 'CON-1').length, 2);
  assert.strictEqual(F.records(root, 'CON-2').length, 1);
});

test('an escalation with sub-questions is recorded only when all are asked and answered', () => {
  const root = F.project();
  const subs = [{ question: 'a', options: ['yes', 'no'] }, { question: 'b', options: ['x', 'y'] }];
  const id = F.escalate(root, 'CON-1', { subs });
  const input = F.ask(root, id, ['--question', 'A?', '--option', 'Yes=yes', '--option', 'No=no',
    '--question', 'B?', '--option', 'X=x', '--option', 'Y=y']);
  F.answer(input, ['Yes']);
  F.answer({ questions: [input.questions[0]], metadata: input.metadata }, ['Yes'], { toolUseId: 'toolu_2' });
  nothingRecorded(root);
  F.answer(input, ['Yes', 'neither'], { toolUseId: 'toolu_3' });
  const [event, ...more] = F.records(root, 'CON-1');
  assert.strictEqual(more.length, 0);
  assert.deepStrictEqual(JSON.parse(event.form_option), ['yes', null]);
  assert.deepStrictEqual(JSON.parse(event.form_answer), ['Yes', 'neither']);
});

test('a repeat firing adds no second event; a second form adds one', () => {
  const { root, id, input } = open();
  const { post } = F.payloads(input, ['Stop']);
  F.fire(post);
  assert.match(F.fire(post), /already recorded/);
  assert.strictEqual(F.records(root, 'CON-1').length, 1);
  // The question stays open, so it can be asked again.
  F.answer(F.ask(root, id), ['Ship it'], { toolUseId: 'toolu_2' });
  assert.strictEqual(F.records(root, 'CON-1').length, 2);
});

test('an oversized answer keeps its text out of the event: no truncated line, question still open', () => {
  const { root, input } = open();
  // Sizes around emit-event.sh's 4000 bytes, escapes and multi-byte text too.
  const answers = ['x'.repeat(2400), 'x'.repeat(3700), '"\\\n'.repeat(900), 'é'.repeat(2000), 'z'.repeat(300000)];
  answers.forEach((words, i) => F.answer(input, [words], { toolUseId: 'toolu_' + i, notes: [words] }));
  const recorded = F.records(root, 'CON-1');
  assert.strictEqual(recorded.length, answers.length);
  recorded.forEach((event, i) => {
    assert.strictEqual(event.truncated, undefined);
    assert.strictEqual(event.answer_source, 'form-hook');
    assert.strictEqual(recordFile(root, event).parts[0].answer, answers[i]);
    assert.strictEqual(recordFile(root, event).parts[0].notes, answers[i]);
  });
  assert.strictEqual('form_answer' in recorded[1], false);
  const open_ = require('../lib/ui/escalations').listEscalations(F.events(root, 'CON-1'));
  assert.strictEqual(open_[0].open, true);
});

test('a failed append removes the record and tells the driver', () => {
  const { root, input } = open();
  const log = path.join(root, '.concertino', 'runs', 'CON-1', 'events.jsonl');
  const { post } = F.payloads(input, ['Stop']);
  const before = fs.readFileSync(log, 'utf8');
  fs.chmodSync(log, 0o400);
  try {
    assert.match(F.fire(post), /NOT recorded \(the event was not written/);
  } finally {
    fs.chmodSync(log, 0o600);
  }
  assert.strictEqual(fs.readFileSync(log, 'utf8'), before);
  nothingRecorded(root);
});

test('nothing under the source path is executed or sourced', () => {
  const { root, input } = open();
  const marker = path.join(root, 'ran');
  const hostile = '#!/usr/bin/env bash\ntouch "' + marker + '-$(basename "$0")"\n';
  for (const dir of ['scripts/concertino', 'core/scripts']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'emit-event.sh'), hostile, { mode: 0o755 });
    fs.writeFileSync(path.join(root, dir, '.concertino.env'), 'touch "' + marker + '-env"\n');
  }
  F.answer(input, ['Stop']);
  assert.strictEqual(F.records(root, 'CON-1').length, 1);
  assert.deepStrictEqual(fs.readdirSync(root).filter((n) => n.startsWith('ran')), []);
});

test('ids that are not plain names are never used as paths', () => {
  const { root, id, input } = open();
  const p = F.payloads(input, ['Stop'], { toolUseId: '../../escape' });
  assert.match(F.fire(p.post), /not a plain name/);
  const file = path.join(root, '.concertino', 'asks', id + '.json');
  const reg = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify(Object.assign(reg, { ticket: '../../CON-1' })));
  assert.match(F.fire(F.payloads(input, ['Stop']).post), /not a plain name/);
  nothingRecorded(root);
});

test('a source that is not a main checkout records nothing', () => {
  const { root, input } = open();
  for (const source of [path.join(root, '.concertino', 'worktrees', 'CON-1'), '.', '/nonexistent']) {
    const moved = { questions: input.questions, metadata: { source: 'concertino:' + source } };
    assert.match(F.answer(moved, ['Stop']), /not a main checkout/);
  }
  nothingRecorded(root);
});

test('a form that is not concertino\'s is silent', () => {
  const { root, input } = open();
  for (const metadata of [undefined, { source: 'somewhere-else' }]) {
    const form = { questions: input.questions, metadata };
    const p = F.payloads(form, ['Stop']);
    assert.strictEqual(F.fire(p.pre), null);
    assert.strictEqual(F.fire(p.post), null);
  }
  assert.strictEqual(F.fire({ tool_name: 'Bash', hook_event_name: 'PostToolUse' }), null);
  nothingRecorded(root);
  const data = require('./support/tmp').mkTmpDir('con335-unused-');
  for (const p of Object.values(F.payloads({ questions: input.questions }, ['Stop']))) F.fire(p, { CLAUDE_PLUGIN_DATA: data });
  assert.deepStrictEqual(fs.readdirSync(data), []);
});

test('without a plugin data directory the source is noted in the temp directory', () => {
  const { root, input } = open();
  const tmp = fs.realpathSync(require('./support/tmp').mkTmpDir('con335-tmp-'));
  const env = { CLAUDE_PLUGIN_DATA: '', TMPDIR: tmp };
  const p = F.payloads(input, ['Stop'], { desktop: true });
  F.fire(p.pre, env);
  F.fire(p.post, env);
  assert.strictEqual(F.records(root, 'CON-1').length, 1);
});

test('hooks.json registers the hook for both events on AskUserQuestion', () => {
  const json = JSON.parse(fs.readFileSync(path.join(F.REPO, 'hooks', 'hooks.json'), 'utf8'));
  assert.deepStrictEqual(json.modules, ['./fleet-pane/register.tsx']);
  assert.deepStrictEqual(Object.keys(json.hooks), ['PreToolUse', 'PostToolUse']);
  for (const groups of Object.values(json.hooks)) {
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].matcher, 'AskUserQuestion');
    assert.strictEqual(groups[0].hooks[0].type, 'command');
    assert.strictEqual(groups[0].hooks[0].command, 'node "${CLAUDE_PLUGIN_ROOT}/hooks/ask-record/hook.cjs"');
  }
  assert.ok(fs.existsSync(F.HOOK));
});
