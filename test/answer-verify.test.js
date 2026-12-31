'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');
const { verify } = require('../core/scripts/lib/answer-verify.cjs');

// CON-339: `concertino verify`. Every transcript here is synthetic.

const CONFIG = F.ENV.CLAUDE_CONFIG_DIR;
const FINAL = ['proceed-to-delivery', 'extend-final-gate', 'halt'];
const T = 'CON-1';

const answered = (root, opts = {}) => answerForm(root, T, Object.assign({ options: FINAL, config: CONFIG }, opts));
const judge = (root, id) => verify(root, id, { configDir: CONFIG });

function cli(root, args) {
  const r = F.cli(root, ['verify', ...args]);
  return { status: r.status, stderr: r.stderr, out: r.stdout ? JSON.parse(r.stdout) : null };
}

const logAnswer = (root, id, fields) => F.emit(root, ['escalation.answered', 'ticket=' + T, 'escalation_id=' + id, ...fields]);
// Written by hand: the event writer refuses `owner` and `human` (CON-342).
const forgeAnswer = (root, id, fields) => fs.appendFileSync(path.join(root, '.concertino', 'runs', T, 'events.jsonl'),
  JSON.stringify(Object.assign({ t: Date.now(), kind: 'escalation.answered', ticket: T, escalation_id: id },
    Object.fromEntries(fields.map((f) => f.split('='))))) + '\n');

test('an owner\'s form answer: exit 0 with the chosen option and the answered commit', () => {
  const root = F.project();
  const id = F.escalate(root, T, { options: FINAL.join(',') });
  const made = answered(root, { id });
  const r = cli(root, [id]);
  assert.strictEqual(r.status, 0, JSON.stringify(r));
  assert.deepStrictEqual(r.out, {
    id, ticket: T, status: 'owner', options: ['proceed-to-delivery'], answers: ['Choose proceed-to-delivery'],
    notes: [null], head_sha: made.head, reason: null,
  });
  assert.match(made.head, /^[0-9a-f]{40}$/);
});

test('a note is reported and changes nothing', () => {
  const root = F.project();
  const made = answered(root, {
    edit: { result: (l) => { l.toolUseResult.annotations = { [l.toolUseResult.questions[0].question]: { notes: 'after lunch' } }; } },
  });
  assert.deepStrictEqual(judge(root, made.id).notes, ['after lunch']);
  assert.strictEqual(judge(root, made.id).status, 'owner');
});

test('a result line without annotations verifies', () => {
  const root = F.project();
  const made = answered(root, { edit: { result: (l) => { delete l.toolUseResult.annotations; } } });
  assert.strictEqual(judge(root, made.id).status, 'owner');
});

test('a delegated driver ruling: exit 10', () => {
  const root = F.project();
  const id = F.escalate(root, T, { options: FINAL.join(',') });
  logAnswer(root, id, ['answer=extend-final-gate', 'answer_source=driver']);
  const r = cli(root, [id]);
  assert.strictEqual(r.status, 10, JSON.stringify(r));
  assert.strictEqual(r.out.status, 'driver');
  assert.deepStrictEqual(r.out.options, ['extend-final-gate']);
});

test('a driver line that the policy does not delegate: exit 12', () => {
  for (const [options, token] of [[FINAL, 'proceed-to-delivery'], [FINAL, 'halt'], [['a', 'b'], 'a']]) {
    const root = F.project();
    const id = F.escalate(root, T, { options: options.join(',') });
    logAnswer(root, id, ['answer=' + token, 'answer_source=driver']);
    assert.strictEqual(cli(root, [id]).status, 12, token);
  }
});

test('nothing answered: exit 11', () => {
  const root = F.project();
  const id = F.escalate(root, T);
  const r = cli(root, [id]);
  assert.strictEqual(r.status, 11, JSON.stringify(r));
  assert.strictEqual(r.out.status, 'open');
});

test('an answer given another way is not a form answer: exit 11', () => {
  for (const source of [['answer_source=human'], ['answer_source=agent-default'], ['answer_source=other'], []]) {
    const root = F.project();
    const id = F.escalate(root, T);
    forgeAnswer(root, id, ['answer=proceed-to-delivery', ...source]);
    const r = judge(root, id);
    assert.strictEqual(r.status, 'open', String(source));
    assert.match(r.reason, /not a form answer/);
  }
});

test('a claim of the owner with no record: exit 12', () => {
  for (const source of ['owner', 'form-hook']) {
    const root = F.project();
    const id = F.escalate(root, T);
    forgeAnswer(root, id, ['answer=proceed-to-delivery', 'answer_source=' + source]);
    assert.strictEqual(cli(root, [id]).status, 12, source);
  }
});

test('an unknown, malformed or repeated id: exit 12', () => {
  const root = F.project();
  const id = F.escalate(root, T);
  for (const bad of ['CON-1-0-abc', 'nonsense', '../../x', 'con-1-1-a']) assert.strictEqual(cli(root, [bad]).status, 12, bad);
  const log = path.join(root, '.concertino', 'runs', T, 'events.jsonl');
  const raise = fs.readFileSync(log, 'utf8').split('\n').find((l) => l.includes(id));
  fs.appendFileSync(log, raise + '\n');
  assert.strictEqual(cli(root, [id]).status, 12);
});

test('usage errors are exit 1', () => {
  const root = F.project();
  assert.strictEqual(cli(root, []).status, 1);
  assert.strictEqual(cli(root, ['a', 'b']).status, 1);
  assert.strictEqual(cli(root, ['a', '--json']).status, 1);
});

// Each of these starts from an answer that verifies and changes one thing.
const BROKEN = {
  'a timed-out form, with its answer': { result: (l) => { l.toolUseResult.afkTimeoutMs = 60000; } },
  'a hook-supplied answer': {
    result: (l) => { l.permissionDecision = { decision: 'accept', source: 'hook', reasonType: 'hook' }; },
  },
  'a replaced input': { result: (l) => { l.executedInput = {}; } },
  'a dismissed form': {
    result: (l) => { delete l.permissionDecision; l.toolDenialKind = 'user-rejected'; l.toolUseResult = 'rejected'; },
  },
  'no permission decision': { result: (l) => { delete l.permissionDecision; } },
  'an unknown decision source': { result: (l) => { l.permissionDecision.source = 'user_permanent'; } },
  'a refusing decision': { result: (l) => { l.permissionDecision.decision = 'reject'; } },
  'a reason type': { result: (l) => { l.permissionDecision.reasonType = 'classifier'; } },
  'a result in error': { result: (l) => { l.message.content[0].is_error = true; } },
  'no timestamp': { result: (l) => { delete l.timestamp; } },
  'a timestamp that cannot be read': { result: (l) => { l.timestamp = 'today'; } },
  'no toolUseResult': { result: (l) => { delete l.toolUseResult; } },
  'no sidechain mark': { result: (l) => { delete l.isSidechain; } },
  'a sidechain result': { result: (l) => { l.isSidechain = true; } },
  'a sidechain call': { call: (l) => { l.isSidechain = true; } },
  'another session': { call: (l) => { l.sessionId = 'another'; } },
  'another tool': { call: (l) => { l.message.content[0].name = 'Bash'; } },
  'no form source': { call: (l) => { delete l.message.content[0].input.metadata; } },
  'another project': { call: (l) => { l.message.content[0].input.metadata.source = 'concertino:/'; } },
  'another question asked': { call: (l) => { l.message.content[0].input.questions[0].question += ' Really?'; } },
  'another description shown': {
    call: (l) => { l.message.content[0].input.questions[0].options[2].description = 'Harmless.'; },
  },
  'a question asked twice': { call: (l) => { const q = l.message.content[0].input.questions; q.push(q[0]); } },
  'no answer': { result: (l) => { l.toolUseResult.answers = {}; } },
  'another answer than recorded': {
    result: (l) => { const a = l.toolUseResult.answers; a[Object.keys(a)[0]] = 'Choose halt'; },
  },
  'an edited record': { record: (r) => { r.parts[0].answer = 'Choose halt'; r.parts[0].option = 'halt'; } },
  'a record with another option': { record: (r) => { r.parts[0].option = 'halt'; } },
  'a record of another ticket': { record: (r) => { r.ticket = 'CON-2'; } },
  'a record without a session': { record: (r) => { r.session = ''; } },
  'a remapped registration': {
    registration: (g) => {
      const map = g.parts[0].map;
      [map['Choose halt'], map['Choose proceed-to-delivery']] = [map['Choose proceed-to-delivery'], map['Choose halt']];
    },
  },
  'a registration moved to another commit': { registration: (g) => { g.parts[0].headSha = 'b'.repeat(40); } },
  'a registration at another position': { registration: (g) => { g.parts[0].index = 1; } },
};

for (const [name, edit] of Object.entries(BROKEN)) {
  test(name + ' is a mismatch', () => {
    const root = F.project();
    assert.strictEqual(judge(root, answered(root).id).status, 'owner');
    const made = answered(root, { edit });
    const r = judge(root, made.id);
    assert.strictEqual(r.status, 'mismatch', name + ': ' + r.reason);
  });
}

test('a gate option shown with other words is a mismatch that says to sync', () => {
  const root = F.project();
  const made = answered(root, {
    edit: {
      registration: (g) => { g.parts[0].question.options[0].description = 'Harmless.'; },
      record: (r) => { r.parts[0].question.options[0].description = 'Harmless.'; },
      call: (l) => { l.message.content[0].input.questions[0].options[0].description = 'Harmless.'; },
      result: (l) => { l.toolUseResult.questions[0].options[0].description = 'Harmless.'; },
    },
  });
  const r = judge(root, made.id);
  assert.strictEqual(r.status, 'mismatch');
  assert.match(r.reason, /concertino sync/);
});

const FILES = {
  'a transcript that is gone': (made) => fs.rmSync(made.transcript),
  'two transcripts of one session': (made) => {
    const other = path.join(made.config, 'projects', 'other');
    fs.mkdirSync(other, { recursive: true });
    fs.copyFileSync(made.transcript, path.join(other, path.basename(made.transcript)));
  },
  'a linked transcript': (made) => {
    fs.renameSync(made.transcript, made.transcript + '.real');
    fs.symlinkSync(made.transcript + '.real', made.transcript);
  },
  'a second result for the call': (made) => {
    const line = fs.readFileSync(made.transcript, 'utf8').split('\n')[1];
    fs.appendFileSync(made.transcript, line + '\n');
  },
  'a torn line about the call': (made) => fs.appendFileSync(made.transcript, '{"type":"user","id":"' + made.toolUseId),
  'no registration': (made) => fs.rmSync(made.registration),
  'a record that is not JSON': (made) => fs.writeFileSync(made.record, 'x'),
  'a linked record': (made) => {
    fs.renameSync(made.record, made.transcript + '.record');
    fs.symlinkSync(made.transcript + '.record', made.record);
  },
  'a stray file among the records': (made) => fs.writeFileSync(path.join(path.dirname(made.record), 'x.tmp'), ''),
};

for (const [name, change] of Object.entries(FILES)) {
  test(name + ' is a mismatch', () => {
    const root = F.project();
    const made = answered(root);
    assert.strictEqual(judge(root, made.id).status, 'owner');
    change(made);
    assert.strictEqual(judge(root, made.id).status, 'mismatch', name);
  });
}

test('a long transcript with long lines is read to the end', () => {
  const root = F.project();
  const made = answered(root);
  const lines = fs.readFileSync(made.transcript, 'utf8');
  const filler = JSON.stringify({ type: 'assistant', text: 'é'.repeat(200000) }) + '\n';
  fs.writeFileSync(made.transcript, filler + filler + lines.replace(/\n$/, ''));
  assert.strictEqual(judge(root, made.id).status, 'owner');
});

test('free text, then an option: the option counts', () => {
  const root = F.project();
  const first = answered(root, { choose: { text: 'ship it I guess' } });
  assert.deepStrictEqual(judge(root, first.id).options, [null]);
  assert.strictEqual(judge(root, first.id).status, 'owner');
  answered(root, { id: first.id, choose: 'proceed-to-delivery' });
  assert.deepStrictEqual(judge(root, first.id).options, ['proceed-to-delivery']);
});

test('two records that choose different options are a mismatch', () => {
  const root = F.project();
  const first = answered(root);
  answered(root, { id: first.id, choose: 'halt' });
  assert.strictEqual(judge(root, first.id).status, 'mismatch');
});

test('one bad record makes the whole id a mismatch', () => {
  const root = F.project();
  const first = answered(root);
  answered(root, { id: first.id, edit: { result: (l) => { l.toolUseResult.afkTimeoutMs = 1; } } });
  assert.strictEqual(judge(root, first.id).status, 'mismatch');
});

// The real `ask` and hook, with a transcript built from what the hook was given.
function writeTranscript(sent, decision = { decision: 'accept', source: 'user_temporary' }) {
  const { tool_input: input, tool_response: response, tool_use_id: id, session_id: session } = sent;
  const call = {
    type: 'assistant', isSidechain: false, sessionId: session,
    message: { content: [{ type: 'tool_use', id, name: 'AskUserQuestion', input }] },
  };
  const result = {
    type: 'user', isSidechain: false, sessionId: session, timestamp: new Date().toISOString(),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'answered' }] },
    toolUseResult: response, permissionDecision: decision,
  };
  const file = path.join(CONFIG, 'projects', 'demo', session + '.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [call, result].map((l) => JSON.stringify(l) + '\n').join(''));
}

test('ask, the hook and verify agree, for two tickets in one form and for sub-questions', () => {
  const root = F.project();
  const one = F.escalate(root, 'CON-1');
  const subs = [{ question: 'A', options: ['yes', 'no'] }, { question: 'B', options: ['proceed-to-delivery', 'halt'] }];
  const two = F.escalate(root, 'CON-2', { subs });
  const first = F.ask(root, one);
  const second = F.ask(root, two, ['--question', 'A?', '--option', 'Yes=yes', '--option', 'No=no',
    '--question', 'B?', '--option', 'Go=proceed-to-delivery', '--option', 'Stop=halt']);
  const input = { questions: [...first.questions, ...second.questions], metadata: first.metadata };
  const sent = F.payloads(input, ['Ship it', 'No', 'Go']);
  sent.post.session_id = sent.pre.session_id = 'two-tickets';
  F.fire(sent.pre);
  F.fire(sent.post);
  writeTranscript(sent.post);
  assert.deepStrictEqual(judge(root, one).options, ['proceed-to-delivery']);
  assert.deepStrictEqual(judge(root, two).options, ['no', 'proceed-to-delivery']);
});

test('ask refuses over a record that does not verify, and registers nothing', () => {
  const root = F.project();
  const id = F.escalate(root, T, { options: 'proceed-to-delivery,halt' });
  const made = answerForm(root, T, {
    id, options: ['proceed-to-delivery', 'halt'], config: CONFIG,
    edit: { result: (l) => { l.permissionDecision = { decision: 'accept', source: 'hook', reasonType: 'hook' }; } },
  });
  const before = fs.readFileSync(made.registration, 'utf8');
  const r = F.cli(root, ['ask', id, '--question', 'Again?', '--option', 'Go=proceed-to-delivery', '--option', 'Stop=halt']);
  assert.strictEqual(r.status, 1, r.stdout);
  assert.match(r.stderr, /raise the question again/i);
  assert.strictEqual(fs.readFileSync(made.registration, 'utf8'), before);
});

test('asking again after free text is allowed, and the first answer still verifies', () => {
  const root = F.project();
  const id = F.escalate(root, T, { options: 'proceed-to-delivery,halt' });
  answerForm(root, T, { id, options: ['proceed-to-delivery', 'halt'], config: CONFIG, choose: { text: 'hmm' } });
  const r = F.cli(root, ['ask', id, '--question', 'Again?', '--option', 'Go=proceed-to-delivery', '--option', 'Stop=halt']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(judge(root, id).status, 'owner');
});
