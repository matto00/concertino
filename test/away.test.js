'use strict';

// CON-365: the away period, and the driver ruling a marked internal choice
// while it lasts. Real subprocesses on temporary projects.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');
const store = require('../lib/ui/store');
const { LIMIT_MS } = require('../lib/ask/away');
const { internalRefusal, policyRule } = require('../core/scripts/lib/answer-verify.cjs');
const POLICY = require('../core/scripts/lib/answer-policy.json');

const T = 'CON-1';
const AWAY = 'AWAY-0';
const HOUR = 60 * 60 * 1000;
const OPTIONS = 'keep-name,rename';
const UNDO = 'rename it back';

const log = (root, ticket) => path.join(root, '.concertino', 'runs', ticket, 'events.jsonl');
const append = (root, ticket, event) => fs.appendFileSync(log(root, ticket),
  JSON.stringify(Object.assign({ t: Date.now(), ticket }, event)) + '\n');
const answerLine = (root, ticket, id, answer, extra) => append(root, ticket, Object.assign(
  { kind: 'escalation.answered', escalation_id: id, answer_source: 'owner', answer }, extra));
const verdict = (root, role, value, gate) => append(root, T, Object.assign({ kind: 'verdict', role, verdict: value },
  gate ? { gate } : {}));
const rule = (root, id, option) => F.cli(root, ['rule', id, option, '--reason', 'small and local']);
const rulings = (root) => F.records(root, T).filter((e) => e.answer_source === 'driver');

function openAway(root) {
  const r = F.cli(root, ['away', 'open']);
  assert.strictEqual(r.status, 0, r.stderr);
  return /^ESCALATION (\S+)$/m.exec(r.stdout)[1];
}

// The owner's verified form answer, `at` in the transcript and `t` in the log.
function goAway(root, { at = Date.now() - 1000, t, note } = {}) {
  const id = openAway(root);
  const edit = note === undefined ? {} : { result: (r) => {
    r.toolUseResult.annotations = { [r.toolUseResult.questions[0].question]: { notes: note } };
  } };
  answerForm(root, AWAY, { id, options: ['start-away', 'stay'], choose: 'start-away', at, edit, config: F.ENV.CLAUDE_CONFIG_DIR });
  answerLine(root, AWAY, id, 'start-away', { t: t === undefined ? at : t });
  return { id, at };
}

// A spawned run, then one marked question. Returns its id.
function raise(root, fields = {}) {
  const all = Object.assign({ role: 'orchestrator', question: 'Which name?', options: OPTIONS, internal: 'true', undo: UNDO }, fields);
  F.emit(root, ['escalation', '--raise-only', 'ticket=' + T,
    ...Object.entries(all).filter(([, v]) => v !== undefined).map(([k, v]) => k + '=' + v)]);
  return F.events(root, T).filter((e) => e.kind === 'escalation.raised').pop().escalation_id;
}

function project() {
  const root = F.project();
  F.escalate(root, T, { options: 'x,y' });
  F.emit(root, ['run.topology', 'ticket=' + T, 'role=orchestrator', 'topology=spawned']);
  return root;
}

function refused(root, id, option, pattern) {
  const r = rule(root, id, option);
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /the owner must decide \u2014 nothing was recorded/);
  assert.match(r.stderr, pattern);
  assert.strictEqual(rulings(root).length, 0);
}

function accepted(root, id, option) {
  const r = rule(root, id, option);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
}

test('a marked choice is recorded while the owner is away, and verifies as the driver\'s', () => {
  const root = project();
  const { at } = goAway(root);
  const id = raise(root);
  accepted(root, id, 'rename');
  const [ruling] = rulings(root);
  assert.strictEqual(ruling.answer, 'rename');
  assert.strictEqual(ruling.away_since, at);
  const v = F.cli(root, ['verify', id]);
  assert.strictEqual(v.status, 10, v.stdout + v.stderr);
});

test('verify refuses a driver line on an unmarked question', () => {
  const root = project();
  const id = raise(root, { internal: undefined });
  answerLine(root, T, id, 'rename', { answer_source: 'driver' });
  assert.strictEqual(F.cli(root, ['verify', id]).status, 12);
});

const SUBS = JSON.stringify([{ question: 'a?', options: ['a', 'b'] }, { question: 'b?', options: ['c', 'd'] }]);

for (const [name, fields, option, pattern] of [
  ['an unmarked question', { internal: undefined }, 'rename', /delegates no decision/],
  ['internal=false', { internal: 'false' }, 'rename', /not marked/],
  ['no undo', { undo: undefined }, 'rename', /not marked/],
  ['several parts', { options: undefined, sub_questions: SUBS }, 'a', /several parts/],
  ['an auditor\'s question', { role: 'auditor' }, 'rename', /role "auditor"/],
  ['a script\'s question', { role: 'script' }, 'rename', /role "script"/],
  ['one option', { options: 'rename' }, 'rename', /fewer than two/],
  ['a policy token', { options: 'rename,discard' }, 'rename', /halts, passes or delivers/],
  ['a reserved token', { options: 'rename,Approve' }, 'rename', /halts, passes or delivers/],
  ['a reserved token with spaces', { options: 'rename, deny' }, 'rename', /halts, passes or delivers/],
  ['a halting word', { options: 'rename,Stop-the-run' }, 'rename', /halts, passes or delivers/],
  ['a passing word', { options: 'rename,just_ship it' }, 'rename', /halts, passes or delivers/],
  ['parking', { options: 'rename,park' }, 'park', /leave the question open/],
  ['waiting', { options: 'rename,wait-for-owner' }, 'wait-for-owner', /leave the question open/],
  ['an option it does not offer', {}, 'drop', /not an option/],
]) {
  test('refuses ' + name + ' while away', () => {
    const root = project();
    goAway(root);
    refused(root, raise(root, fields), option, pattern);
  });
}

test('no punctuation hides a refused word or token', () => {
  const marked = { role: 'orchestrator', internal: true, undo: 'u' };
  const why = (option) => internalRefusal(marked, [['keep-name', option]], option);
  for (const option of ['halt.', '`halt`', '"proceed"', '`proceed-to-delivery`', 'human-merge.', 'squash/merge',
    'merge:now', 'Approve.', 'take the human merge path']) assert.match(why(option) || '', /halts, passes or delivers/, option);
  assert.match(why('`park`'), /leave the question open/);
  assert.strictEqual(why('`rename.`'), null);
});

test('a punctuated halting option is refused by rule', () => {
  const root = project();
  goAway(root);
  refused(root, raise(root, { options: 'rename,`halt`.' }), '`halt`.', /halts, passes or delivers/);
});

test('an away answer with a note opens nothing', () => {
  const root = project();
  goAway(root, { note: 'not tonight for CON-1, ask me' });
  refused(root, raise(root), 'rename', /not away \(the answer carries a note; open away again without one\)/);
  const out = F.cli(root, ['away']).stdout;
  assert.strictEqual(out, 'not away: the answer carries a note; open away again without one\n');
  goAway(root, { at: Date.now() });
  accepted(root, raise(root), 'rename');
});

test('an offered park does not stop the other option', () => {
  const root = project();
  goAway(root);
  accepted(root, raise(root, { options: 'allow-worktree-render,park' }), 'allow-worktree-render');
});

test('refuses while a reviewer\'s latest verdict does not pass, at any gate since the last delivery', () => {
  const root = project();
  goAway(root);
  const id = raise(root);
  verdict(root, 'skeptic', 'REFUTE', 'design');
  verdict(root, 'skeptic', 'CONFIRM', 'final');
  refused(root, id, 'rename', /skeptic design does not pass/);
  verdict(root, 'skeptic', 'CONFIRM', 'design');
  verdict(root, 'evaluator', 'FAIL');
  refused(root, id, 'rename', /evaluator does not pass/);
  append(root, T, { kind: 'run.end', status: 'delivered' });
  accepted(root, id, 'rename');
});

for (const role of ['skeptic', 'evaluator']) {
  test('accepts the ' + role + '\'s own marked question, raised with its ESCALATION verdict', () => {
    const root = project();
    goAway(root);
    verdict(root, role, role === 'skeptic' ? 'CONFIRM' : 'PASS', role === 'skeptic' ? 'design' : null);
    verdict(root, role, 'ESCALATION', role === 'skeptic' ? 'design' : null);
    accepted(root, raise(root, { role }), 'rename');
  });
}

test('refuses before away is opened, and on an opening nobody answered', () => {
  const root = project();
  const id = raise(root);
  refused(root, id, 'rename', /not away \(it was never opened\)/);
  openAway(root);
  refused(root, id, 'rename', /not away/);
});

test('a hand-written opening opens nothing, and a later one only ends away', () => {
  const root = project();
  const id = raise(root);
  answerLine(root, AWAY, openAway(root), 'start-away');
  refused(root, id, 'rename', /does not verify/);
  goAway(root);
  answerLine(root, AWAY, openAway(root), 'start-away');
  refused(root, id, 'rename', /does not verify/);
});

test('away ends 12 hours after the transcript\'s time, never a log line\'s', () => {
  const late = project();
  goAway(late, { at: Date.now() - LIMIT_MS - HOUR, t: Date.now() });
  refused(late, raise(late), 'rename', /time limit/);

  const early = project();
  goAway(early, { at: Date.now() - HOUR, t: Date.now() - LIMIT_MS - HOUR });
  accepted(early, raise(early), 'rename');
});

test('away ends when it is closed', () => {
  const root = project();
  goAway(root);
  const r = F.cli(root, ['away', 'close']);
  assert.strictEqual(r.status, 0, r.stderr);
  refused(root, raise(root), 'rename', /it was closed/);
});

for (const source of ['owner', 'form-hook']) {
  test('away ends on a later ' + source + ' answer in another run', () => {
    const root = project();
    goAway(root);
    const other = F.escalate(root, 'CON-2', { options: 'x,y' });
    answerLine(root, 'CON-2', other, 'x', { answer_source: source, t: Date.now() });
    refused(root, raise(root), 'rename', /answered a form since/);
  });
}

test('the driver can never choose start-away', () => {
  const root = project();
  const id = openAway(root);
  F.emit(root, ['run.topology', 'ticket=' + AWAY, 'role=orchestrator', 'topology=spawned']);
  const r = rule(root, id, 'start-away');
  assert.strictEqual(r.status, 1, r.stdout);
});

test('the away question is asked with the policy\'s words, which name the limit', () => {
  const root = project();
  const input = F.ask(root, openAway(root), ['--question', 'Away?', '--option', 'Go=start-away', '--option', 'Stay=stay']);
  const said = input.questions[0].options[0].description;
  assert.strictEqual(said, POLICY.gatePassing['start-away'].description);
  assert.match(said, new RegExp('at most ' + LIMIT_MS / HOUR + ' hours'));
});

test('the form hook names no run to resume for the away question', () => {
  const root = project();
  const id = openAway(root);
  const input = F.ask(root, id, ['--question', 'Away?', '--option', 'Go=start-away', '--option', 'Stay=stay']);
  const told = F.answer(input, ['Go']);
  assert.ok(told.includes('concertino verify ' + id + ', there is no run to resume'), told);
  assert.doesNotMatch(told, /RESUME/);
});

test('--means is refused for every option whose words the policy fixes', () => {
  const root = project();
  for (const [id, token, other] of [[openAway(root), 'start-away', 'stay'],
    [F.escalate(root, T, { options: 'proceed-to-delivery,halt' }), 'proceed-to-delivery', 'halt']]) {
    const r = F.cli(root, ['ask', id, '--question', 'Q?', '--option', 'Go=' + token, '--means', 'mine', '--option', 'No=' + other]);
    assert.strictEqual(r.status, 1, r.stdout);
    assert.ok(r.stderr.includes(token + ': its description is fixed by the policy and --means is refused'), r.stderr);
  }
});

test('ask --show prints the mark', () => {
  const root = project();
  const shown = JSON.parse(F.cli(root, ['ask', raise(root), '--show']).stdout);
  assert.strictEqual(shown.internal, true);
  assert.strictEqual(shown.undo, UNDO);
});

test('refuses rendered scripts that do not know the marked class', () => {
  const root = project();
  goAway(root);
  const file = path.join(root, 'scripts', 'concertino', 'lib', 'answer-verify.cjs');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('internalRefusal').join('x'));
  const r = rule(root, raise(root), 'rename');
  assert.strictEqual(r.status, 1, r.stdout);
  assert.match(r.stderr, /concertino sync/);
});

test('one command lists every driver ruling since away opened, also after it ended', () => {
  const root = project();
  const before = raise(root, { options: 'proceed-to-delivery,extend-final-gate,halt', internal: undefined });
  answerLine(root, T, before, 'extend-final-gate', { answer_source: 'driver', t: Date.now() - HOUR });
  goAway(root);
  accepted(root, raise(root), 'rename');
  accepted(root, raise(root, { question: 'One more?', options: 'proceed-to-execution,extend-design-gate,halt',
    internal: undefined }), 'extend-design-gate');
  assert.match(F.cli(root, ['away']).stdout, /^away since /);
  F.cli(root, ['away', 'close']);
  const out = F.cli(root, ['away']).stdout;
  assert.match(out, /^not away: it was closed\ndriver rulings since \S+: 2\n/);
  for (const text of [T, 'question: Which name?', 'choice:   rename', 'reason:   small and local', 'undo:     ' + UNDO,
    'question: One more?', 'choice:   extend-design-gate',
    'undo:     ' + POLICY.driver.find((r) => r.id === 'extra-round-design').undo]) assert.ok(out.includes(text), text + '\n' + out);
});

test('the away log is no ticket', () => {
  const root = project();
  goAway(root);
  assert.ok(fs.existsSync(log(root, AWAY)));
  assert.deepStrictEqual(store.listTickets(root), [T]);
});

test('every policy rule says how to undo it', () => {
  for (const r of POLICY.driver) assert.ok(r.undo, r.id);
});

const REPO = F.REPO;
const roleText = (file) => fs.readFileSync(path.join(REPO, file), 'utf8');

test('no option set a role writes is opened by a mark, unless a policy rule names it', () => {
  const dir = path.join(REPO, 'core', 'roles');
  const sets = fs.readdirSync(dir).flatMap((name) => [...roleText('core/roles/' + name)
    .matchAll(/options=([a-z][a-z-]*(?:,[a-z][a-z-]*)+)/g)].map((m) => m[1].split(',')))
    .filter((set) => !policyRule([set]));
  assert.ok(sets.length >= 4, 'found ' + sets.length);
  const marked = { role: 'orchestrator', internal: true, undo: 'u' };
  for (const set of sets) {
    for (const option of set) assert.ok(internalRefusal(marked, [set], option), set.join() + ' ' + option);
  }
});

test('the roles that raise and the driver skill name every subject that is never marked or ruled', () => {
  for (const file of ['core/roles/orchestrator.md', 'core/roles/executor.md', 'core/roles/evaluator.md',
    'core/roles/skeptic.md', 'skills/concertino-fleet-driver/SKILL.md']) {
    assert.ok(roleText(file).replace(/\s+/g, ' ').includes('something the user of the product sees, security, data, cost, '
      + 'dependencies, permissions, merge rules or scope'), file);
  }
});

// CON-372: `verify` takes a marked choice only from inside an away period. The
// driver lines here are written by hand, each at its own time.

const AT = () => Date.now() - 3 * HOUR;
const byHand = (root, id, t) => answerLine(root, T, id, 'rename', { answer_source: 'driver', t });

// The exit status of `verify` of a new marked question ruled at `t`.
function ruledAt(root, t) {
  const id = raise(root);
  byHand(root, id, t);
  return F.cli(root, ['verify', id]).status;
}

function notAway(root, id) {
  const r = F.cli(root, ['verify', id]);
  assert.strictEqual(r.status, 12, r.stdout + r.stderr);
  assert.match(r.stdout, /while no away period was open/);
}

test('verify refuses a marked choice when the owner was never away', () => {
  const root = project();
  const id = raise(root);
  byHand(root, id, Date.now());
  notAway(root, id);
});

test('verify counts a choice at the start of a period, and not before it', () => {
  const root = project();
  const { at } = goAway(root, { at: AT() });
  assert.strictEqual(ruledAt(root, at - 1), 12);
  assert.strictEqual(ruledAt(root, at), 10);
});

// Each writes the line that ends the period of `at`, at `end`.
for (const [name, write] of [
  ['its close', (root, end) => append(root, AWAY, { kind: 'away.closed', t: end })],
  ['an owner answer in a run', (root, end) => answerLine(root, 'CON-2', F.escalate(root, 'CON-2', { options: 'x,y' }),
    'x', { t: end })],
  ['a form-hook answer in a run', (root, end) => answerLine(root, 'CON-2', F.escalate(root, 'CON-2', { options: 'x,y' }),
    'x', { answer_source: 'form-hook', t: end })],
  // Not an owner answer line, which would end the period by itself.
  ['a later opening that does not verify', (root, end) => answerLine(root, AWAY, openAway(root), 'start-away',
    { t: end, answer_source: 'dashboard' })],
]) {
  test('verify ends a period at ' + name + ', and still counts a choice made before it', () => {
    const root = project();
    const { at } = goAway(root, { at: AT() });
    const end = at + HOUR;
    write(root, end);
    assert.match(F.cli(root, ['away']).stdout, /^not away: /);
    assert.strictEqual(ruledAt(root, end - 1), 10);
    assert.strictEqual(ruledAt(root, end), 12);
    assert.strictEqual(ruledAt(root, end + 1), 12);
  });
}

test('verify ends a period after 12 hours, and still counts a choice made before then', () => {
  const root = project();
  const { at } = goAway(root, { at: Date.now() - LIMIT_MS - HOUR });
  assert.strictEqual(ruledAt(root, at + LIMIT_MS - 1), 10);
  assert.strictEqual(ruledAt(root, at + LIMIT_MS), 12);
});

test('verify finds an earlier one of several periods, and nothing between them', () => {
  const root = project();
  const first = goAway(root, { at: AT() });
  append(root, AWAY, { kind: 'away.closed', t: first.at + HOUR });
  const second = goAway(root, { at: first.at + 2 * HOUR });
  assert.strictEqual(ruledAt(root, first.at + 1), 10);
  assert.strictEqual(ruledAt(root, first.at + HOUR + 1), 12);
  assert.strictEqual(ruledAt(root, second.at + 1), 10);
});

test('verify needs every driver line of a marked question inside a period', () => {
  const root = project();
  const { at } = goAway(root, { at: AT() });
  const id = raise(root);
  byHand(root, id, at - 1);
  byHand(root, id, at + 1);
  notAway(root, id);
});

for (const [name, open] of [
  ['with no verifiable record', (root) => answerLine(root, AWAY, openAway(root), 'start-away', { t: AT() })],
  ['answered with a note', (root) => goAway(root, { at: AT(), note: 'ask me first' })],
]) {
  test('verify takes no period from an opening ' + name, () => {
    const root = project();
    open(root);
    const id = raise(root);
    byHand(root, id, Date.now());
    notAway(root, id);
  });
}

test('verify refuses a marked choice when the away log is gone or a log cannot be read', () => {
  const root = project();
  const { at } = goAway(root, { at: AT() });
  const id = raise(root);
  byHand(root, id, at + 1);
  const status = () => F.cli(root, ['verify', id]);
  assert.strictEqual(status().status, 10);

  const other = log(root, 'CON-9');
  fs.mkdirSync(other, { recursive: true }); // a directory where the log belongs
  assert.strictEqual(status().status, 12);
  assert.match(status().stdout, /could not be checked \(EISDIR\)/);
  fs.rmdirSync(other);
  assert.strictEqual(status().status, 10);

  fs.renameSync(log(root, AWAY), log(root, AWAY) + '.kept');
  notAway(root, id);
  fs.mkdirSync(log(root, AWAY));
  assert.match(status().stdout, /could not be checked \(EISDIR\)/);
});

test('verify refuses a marked choice whose time is not a number', () => {
  const root = project();
  const { at } = goAway(root, { at: AT() });
  assert.strictEqual(ruledAt(root, String(at + 1)), 12);
  assert.strictEqual(ruledAt(root, null), 12);
});

// Two of them: without the guard each level checks both again and never ends.
test('verify of marked lines in the away log does not check itself for ever', () => {
  const root = project();
  const ids = [openAway(root), openAway(root)];
  const file = log(root, AWAY);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
    .replaceAll('"options":"start-away,stay"', '"options":"keep-name,rename","internal":"true","undo":"u"')
    .replaceAll('"role":"script"', '"role":"orchestrator"'));
  for (const id of ids) {
    answerLine(root, AWAY, id, 'rename', { answer_source: 'driver' });
    answerLine(root, AWAY, id, 'start-away', { answer_source: 'dashboard' });
  }
  const r = spawnSync(process.execPath, [F.BIN, 'verify', ids[0], '--out=' + root],
    { env: F.ENV, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL' });
  assert.strictEqual(r.status, 12, r.signal || r.stdout + r.stderr);
  assert.match(r.stdout, /while no away period was open/);
});

for (const [options, choice] of [['proceed-to-execution,extend-design-gate,halt', 'extend-design-gate'],
  ['fold-in,standalone,discard', 'discard']]) {
  test('verify judges the policy ruling ' + choice + ' without any away period', () => {
    const root = project();
    const id = raise(root, { options, internal: undefined, undo: undefined });
    answerLine(root, T, id, choice, { answer_source: 'driver' });
    const r = F.cli(root, ['verify', id]);
    assert.strictEqual(r.status, 10, r.stdout + r.stderr);
  });
}
