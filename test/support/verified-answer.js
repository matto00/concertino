'use strict';

// CON-339 test support: writes what a verified owner answer leaves behind (the
// raise, the registration, the hook's record and a Claude Code transcript). The
// transcript shapes are synthetic: keys and types only, with invented text.
//
// Shell tests: node verified-answer.js <root> <ticket> <option> [a,b,c] [head]

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { questionCode } = require('../../core/scripts/lib/answer-verify.cjs');
const POLICY = require('../../core/scripts/lib/answer-policy.json');

const readEvents = (root, ticket) => {
  try {
    return fs.readFileSync(path.join(root, '.concertino', 'runs', ticket, 'events.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } });
  } catch { return []; }
};

function headOf(root, ticket) {
  const start = readEvents(root, ticket).filter((e) => e.kind === 'run.start').pop();
  try {
    return execFileSync('git', ['-C', (start && start.worktree) || root, 'rev-parse', 'HEAD'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return 'unknown'; }
}

// Never writes into a real Claude Code folder.
function configDir(given) {
  const dir = given || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  fs.mkdirSync(dir, { recursive: true });
  const real = fs.realpathSync(dir);
  if (!real.startsWith(fs.realpathSync(os.tmpdir()) + path.sep)) {
    throw new Error('CLAUDE_CONFIG_DIR is not a temporary folder: ' + real);
  }
  return real;
}

// opts: options (the raise's) or subs ([[...], ...]); choose (one per part: an
// option, or { text } for free text); id (answer an escalation already raised);
// head; at (ms of the result); config; session; edit ({ call, result, record,
// registration }: functions that change what is about to be written).
function answerForm(root, ticket, opts = {}) {
  const expected = opts.subs || [opts.options || ['proceed-to-delivery', 'halt']];
  const choose = [].concat(opts.choose === undefined ? expected.map((o) => o[0]) : opts.choose);
  const edit = opts.edit || {};
  const run = path.join(root, '.concertino', 'runs', ticket);
  let id = opts.id;
  if (!id) {
    id = ticket + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex');
    fs.mkdirSync(run, { recursive: true });
    const raise = { t: Date.now(), kind: 'escalation.raised', ticket, role: 'orchestrator', question: 'Which way?' };
    if (opts.subs) raise.sub_questions = JSON.stringify(opts.subs.map((options) => ({ question: 'Q', options })));
    else raise.options = expected[0].join(',');
    raise.escalation_id = id;
    fs.appendFileSync(path.join(run, 'events.jsonl'), JSON.stringify(raise) + '\n');
  }
  const head = opts.head || headOf(root, ticket);

  const parts = expected.map((tokens, index) => {
    const map = Object.fromEntries(tokens.map((t) => ['Choose ' + t, t]));
    const question = {
      question: 'Part ' + (index + 1) + ', which way? [' + ticket + ' ' + questionCode(id, index, head, map) + ']',
      header: ticket.slice(0, 12),
      options: tokens.map((t) => ({
        label: 'Choose ' + t,
        description: POLICY.gatePassing[t] ? POLICY.gatePassing[t].description : 'Records the choice "' + t + '".',
      })),
      multiSelect: false,
    };
    return { index, headSha: head, question, map };
  });
  const answers = parts.map((p, i) => (typeof choose[i] === 'string' ? 'Choose ' + choose[i] : choose[i].text));

  const askFile = path.join(root, '.concertino', 'asks', id + '.json');
  fs.mkdirSync(path.dirname(askFile), { recursive: true });
  let before = null;
  try { before = JSON.parse(fs.readFileSync(askFile, 'utf8')); } catch { /* first */ }
  const registration = {
    escalationId: id,
    ticket,
    headSha: head,
    registeredAt: new Date().toISOString(),
    parts,
    history: before ? [].concat(before.history, before.parts) : [],
  };
  if (edit.registration) edit.registration(registration);
  fs.writeFileSync(askFile, JSON.stringify(registration, null, 2) + '\n');

  const session = opts.session || 'session-' + crypto.randomBytes(4).toString('hex');
  const toolUseId = 'toolu_' + crypto.randomBytes(6).toString('hex');
  const questions = parts.map((p) => p.question);
  const input = { questions, metadata: { source: 'concertino:' + root } };
  const byText = Object.fromEntries(questions.map((q, i) => [q.question, answers[i]]));
  const at = opts.at === undefined ? Date.now() + 1 : opts.at;
  const call = {
    type: 'assistant', isSidechain: false, sessionId: session, timestamp: new Date(at - 1000).toISOString(),
    message: { role: 'assistant', content: [{ type: 'tool_use', id: toolUseId, name: 'AskUserQuestion', input }] },
  };
  const result = {
    type: 'user', isSidechain: false, sessionId: session, timestamp: new Date(at).toISOString(),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content: 'The form was answered.' }] },
    toolUseResult: { questions: JSON.parse(JSON.stringify(questions)), answers: byText, annotations: {} },
    permissionDecision: { decision: 'accept', source: 'user_temporary' },
  };
  if (edit.call) edit.call(call);
  if (edit.result) edit.result(result);
  const config = configDir(opts.config);
  const transcript = path.join(config, 'projects', 'sample-project', session + '.jsonl');
  fs.mkdirSync(path.dirname(transcript), { recursive: true });
  const blob = { type: 'api-request-blob', message: { content: result.message.content } };
  fs.appendFileSync(transcript, [call, result, blob].map((l) => JSON.stringify(l) + '\n').join(''));

  const recordFile = path.join(run, 'form-answers', id, toolUseId + '.json');
  const record = {
    escalationId: id,
    ticket,
    headSha: head,
    session,
    toolUseId,
    transcriptPath: null,
    source: 'concertino:' + root,
    recordedAt: new Date().toISOString(),
    parts: parts.map((p, i) => ({
      question: p.question, answer: answers[i], option: p.map[answers[i]] || null, notes: null,
    })),
  };
  if (edit.record) edit.record(record);
  fs.mkdirSync(path.dirname(recordFile), { recursive: true });
  fs.writeFileSync(recordFile, JSON.stringify(record, null, 2) + '\n');
  return { id, head, toolUseId, session, record: recordFile, registration: askFile, transcript, config };
}

module.exports = { answerForm };

if (require.main === module) {
  const [root, ticket, option, list, head] = process.argv.slice(2);
  answerForm(fs.realpathSync(root), ticket, {
    options: list ? list.split(',') : [option, 'halt'], choose: option, head: head || undefined,
  });
}
