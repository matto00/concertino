'use strict';

// CON-335 test fixtures: a temporary project with an open escalation, and the
// hook driven as Claude Code drives it. The payload shapes are synthetic, after
// docs/superpowers/specs/2026-12-29-form-answer-findings.md.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./tmp');

const REPO = path.resolve(__dirname, '..', '..');
const BIN = path.join(REPO, 'bin', 'concertino');
const HOOK = path.join(REPO, 'hooks', 'ask-record', 'hook.cjs');
const CORE = path.join(REPO, 'core', 'scripts');
const EMIT = path.join(CORE, 'emit-event.sh');

const HOME = mkTmpDir('con335-home-');
const DATA = mkTmpDir('con335-data-');
const ENV = {
  PATH: process.env.PATH,
  HOME,
  CLAUDE_CONFIG_DIR: path.join(HOME, '.claude'),
  CLAUDE_PLUGIN_DATA: DATA,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
  '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd, env: ENV, encoding: 'utf8' }).trim();

// What `ask` reads of a rendered project.
function render(root) {
  const dir = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.copyFileSync(EMIT, path.join(dir, 'emit-event.sh'));
  fs.chmodSync(path.join(dir, 'emit-event.sh'), 0o755);
  for (const lib of ['gate-verdicts.cjs', 'verdict-repeats.cjs', 'plan-fixes.cjs', 'answer-verify.cjs', 'answer-policy.json', 'now-ms.sh',
    'auditor-lease.sh']) {
    fs.copyFileSync(path.join(CORE, 'lib', lib), path.join(dir, 'lib', lib));
  }
}

function project() {
  const root = fs.realpathSync(mkTmpDir('con335-project-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'init');
  render(root);
  return root;
}

function emit(root, args) {
  return execFileSync('bash', [EMIT, ...args], { cwd: root, env: ENV, encoding: 'utf8' });
}

const events = (root, ticket) => {
  const file = path.join(root, '.concertino', 'runs', ticket, 'events.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const records = (root, ticket) => events(root, ticket).filter((e) => e.kind === 'escalation.answered');

// A run with a worktree and one open escalation. Returns its id.
function escalate(root, ticket, opts = {}) {
  const worktree = path.join(root, '.concertino', 'worktrees', ticket);
  if (!fs.existsSync(worktree)) {
    git(root, 'worktree', 'add', '-q', '-b', 'feat/' + ticket, worktree);
    emit(root, ['run.start', 'ticket=' + ticket, 'project=demo', 'worktree=' + worktree]);
  }
  const fields = ['ticket=' + ticket, 'project=demo', 'question=Which way?'];
  if (opts.subs) fields.push('sub_questions=' + JSON.stringify(opts.subs));
  else fields.push('options=' + (opts.options || 'proceed-to-delivery,halt'));
  if (opts.form) fields.push('answer_via=form'); // CON-342
  emit(root, ['escalation', '--raise-only', ...fields]);
  return events(root, ticket).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
}

function cli(root, args) {
  const r = spawnSync(process.execPath, [BIN, ...args, '--out=' + root], { env: ENV, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

const DEFAULT_GROUP = ['--question', 'Which way?', '--option', 'Ship it=proceed-to-delivery', '--option', 'Stop=halt',
  '--means', 'The run stops here.'];

function ask(root, id, group = DEFAULT_GROUP) {
  const r = cli(root, ['ask', id, ...group]);
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

// Runs the hook once. Returns the additionalContext it printed, or null.
function fire(payload, env = {}) {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(payload), env: Object.assign({}, ENV, env), encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL',
  });
  if (r.status !== 0) throw new Error('the hook exited ' + r.status + ': ' + r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null;
}

// The two firings of one form. `opts.desktop` drops metadata from PostToolUse.
function payloads(input, answers, opts = {}) {
  const base = {
    session_id: 'session-1',
    transcript_path: '/nonexistent/transcript.jsonl',
    cwd: '/nonexistent',
    tool_name: 'AskUserQuestion',
    tool_use_id: opts.toolUseId || 'toolu_1',
  };
  const toolInput = JSON.parse(JSON.stringify(input));
  const postInput = JSON.parse(JSON.stringify(input));
  if (opts.desktop) delete postInput.metadata;
  const byText = (values) => Object.fromEntries(values.map((v, i) => [input.questions[i] && input.questions[i].question, v])
    .filter(([, v]) => v !== undefined));
  const response = { questions: postInput.questions, answers: byText(answers), annotations: {} };
  if (opts.notes) response.annotations = byText(opts.notes.map((n) => (n === undefined ? undefined : { notes: n })));
  if (opts.afk !== undefined) response.afkTimeoutMs = opts.afk;
  return {
    pre: Object.assign({ hook_event_name: 'PreToolUse', tool_input: toolInput }, base),
    post: Object.assign({ hook_event_name: 'PostToolUse', tool_input: postInput, tool_response: response }, base),
  };
}

function answer(input, answers, opts = {}) {
  const p = payloads(input, answers, opts);
  fire(p.pre);
  return fire(p.post);
}

module.exports = { REPO, BIN, CORE, EMIT, HOOK, ENV, DATA, git,render, project, emit, events, records, escalate, cli, ask, fire, payloads, answer };
