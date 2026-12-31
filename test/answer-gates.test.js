'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('./support/form-answers');
const { answerForm } = require('./support/verified-answer');

// CON-339: what clears a refused gate, through check-gate-verdicts.sh.

const CONFIG = F.ENV.CLAUDE_CONFIG_DIR;
const T = 'CON-1';
const CHECK = path.join(F.CORE, 'check-gate-verdicts.sh');
const GATES = {
  design: { role: 'skeptic', gate: 'design', bad: 'REFUTE', token: 'proceed-to-execution', extend: 'extend-design-gate' },
  evaluator: { role: 'evaluator', gate: null, bad: 'FAIL', token: 'proceed-past-evaluation', extend: 'extend-evaluator-gate' },
  final: { role: 'skeptic', gate: 'final', bad: 'REFUTE', token: 'proceed-to-delivery', extend: 'extend-final-gate' },
};
const optionsOf = (name) => [GATES[name].token, GATES[name].extend, 'halt'];

// A run whose gates all pass, except `refused`.
function run(refused) {
  const root = F.project();
  F.escalate(root, T, { options: 'a,b' });
  const worktree = path.join(root, '.concertino', 'worktrees', T);
  fs.mkdirSync(path.join(worktree, 'src'), { recursive: true });
  const commit = (text) => {
    fs.writeFileSync(path.join(worktree, 'src', 'a.txt'), text);
    F.git(worktree, 'add', 'src/a.txt');
    F.git(worktree, 'commit', '-q', '-m', text);
    return F.git(worktree, 'rev-parse', 'HEAD');
  };
  const head = commit('code');
  for (const name of Object.keys(GATES)) verdict(root, name, name === refused ? GATES[name].bad : null, head);
  return { root, worktree, head, commit };
}

let reports = 0;
function verdict(root, name, value, head) {
  const g = GATES[name];
  const report = path.join(root, '.concertino', 'runs', T, 'report-' + (++reports) + '.md');
  fs.writeFileSync(report, 'report\n');
  F.emit(root, ['verdict', 'ticket=' + T, 'role=' + g.role, ...(g.gate ? ['gate=' + g.gate] : []),
    'verdict=' + (value || (name === 'evaluator' ? 'PASS' : 'CONFIRM')), 'head_sha=' + head, 'ref=' + report,
    ...(value === g.bad ? ['finding=behaviour'] : [])]);
}

const owner = (r, name, opts = {}) => answerForm(r.root, T, Object.assign(
  { options: optionsOf(name), choose: GATES[name].token, config: CONFIG }, opts));

function check(r) {
  const at = F.git(r.worktree, 'rev-parse', 'HEAD');
  const p = spawnSync('bash', [CHECK, r.worktree, T, 'openspec', at, 'main'], { env: F.ENV, encoding: 'utf8' });
  return { status: p.status, err: p.stderr };
}

for (const name of Object.keys(GATES)) {
  test(name + ': the owner\'s verified answer clears a refusal, as an override', () => {
    const r = run(name);
    assert.strictEqual(check(r).status, 1);
    owner(r, name);
    const c = check(r);
    assert.strictEqual(c.status, 0, c.err);
    assert.match(c.err, /cleared by owner override/);
  });

  test(name + ': a driver ruling, a hand-written line, a hook-supplied, timed-out or mismatched answer clear nothing', () => {
    const r = run(name);
    const { token } = GATES[name];
    const id = F.escalate(r.root, T, { options: optionsOf(name).join(',') });
    for (const source of ['driver', 'human', 'owner', 'form-hook']) {
      // Written by hand: the event writer refuses `owner` and `human` (CON-342).
      fs.appendFileSync(path.join(r.root, '.concertino', 'runs', T, 'events.jsonl'), JSON.stringify(
        { t: Date.now(), kind: 'escalation.answered', ticket: T, answer: token, answer_source: source, escalation_id: id }) + '\n');
      const c = check(r);
      assert.strictEqual(c.status, 1, source + ': ' + c.err);
      assert.match(c.err, /concertino ask/);
      assert.doesNotMatch(c.err, /owner override/);
    }
    for (const edit of [
      { result: (l) => { l.permissionDecision = { decision: 'accept', source: 'hook', reasonType: 'hook' }; } },
      { result: (l) => { l.toolUseResult.afkTimeoutMs = 1000; } },
      { call: (l) => { l.message.content[0].input.questions[0].question = 'Something else?'; } },
    ]) {
      owner(r, name, { edit });
      const c = check(r);
      assert.strictEqual(c.status, 1, c.err);
      assert.doesNotMatch(c.err, /owner override/);
    }
  });

  test(name + ': the answer counts for its own gate only, and only after the verdict', () => {
    const r = run(name);
    // The other gates' options, chosen after this verdict.
    for (const other of Object.keys(GATES).filter((g) => g !== name)) owner(r, other);
    assert.strictEqual(check(r).status, 1);
    // Given before the verdict, by the time in the transcript.
    owner(r, name, { at: Date.now() - 3600000 });
    const early = check(r);
    assert.strictEqual(early.status, 1, early.err);
    assert.match(early.err, /before/);
    // Raised and answered, then the gate refuses again.
    owner(r, name);
    assert.strictEqual(check(r).status, 0);
    verdict(r.root, name, GATES[name].bad, r.head);
    assert.strictEqual(check(r).status, 1);
  });

  test(name + ': only the latest raise offering the option after the verdict counts', () => {
    const r = run(name);
    owner(r, name);
    const id = F.escalate(r.root, T, { options: optionsOf(name).join(',') });
    const c = check(r);
    assert.strictEqual(c.status, 1, c.err);
    assert.match(c.err, new RegExp(id + ': no form answer yet'));
  });

  test(name + ': another option, free text or another sub-question clears nothing', () => {
    const r = run(name);
    owner(r, name, { choose: GATES[name].extend });
    assert.strictEqual(check(r).status, 1);
    owner(r, name, { choose: { text: GATES[name].token + ' please' } });
    assert.strictEqual(check(r).status, 1);
    const subs = [optionsOf(name), ['yes', GATES[name].extend]];
    owner(r, name, { subs, choose: [GATES[name].extend, 'yes'] });
    assert.strictEqual(check(r).status, 1);
    owner(r, name, { subs, choose: [GATES[name].token, 'yes'] });
    const c = check(r);
    assert.strictEqual(c.status, 0, c.err);
  });
}

test('evaluator and final: code added after the answer is STALE', () => {
  for (const name of ['evaluator', 'final']) {
    const r = run(name);
    owner(r, name);
    assert.strictEqual(check(r).status, 0);
    r.commit('more code');
    const c = check(r);
    assert.strictEqual(c.status, 4, name + ': ' + c.err);
    assert.match(c.err, /STALE .*changed=src\/a\.txt/);
  }
});

test('evaluator and final: code added between the refusal and the answer is STALE', () => {
  for (const name of ['evaluator', 'final']) {
    const r = run(name);
    r.commit('a fix nobody reviewed');
    owner(r, name);
    const c = check(r);
    assert.strictEqual(c.status, 4, name + ': ' + c.err);
    assert.match(c.err, new RegExp('reviewed=' + r.head));
  }
});

test('evaluator and final: once code changed after the refusal, only a new verdict helps, and it says so', () => {
  for (const name of ['evaluator', 'final']) {
    const r = run(name);
    owner(r, name);
    const changed = r.commit('changed after the answer');
    // A fresh verified answer, about the changed code itself.
    owner(r, name);
    const c = check(r);
    assert.strictEqual(c.status, 4, name + ': ' + c.err);
    assert.match(c.err, /a new answer cannot help: run that gate again/);
    assert.doesNotMatch(c.err, /raise the question again/);
    // New verdicts on the changed code, for this gate and the other one.
    for (const gate of ['evaluator', 'final']) verdict(r.root, gate, null, changed);
    assert.strictEqual(check(r).status, 0);
  }
});

test('evaluator and final: an answer about other code than the review read can be asked again', () => {
  for (const name of ['evaluator', 'final']) {
    const r = run(name);
    r.commit('other code');
    owner(r, name);
    r.commit('code'); // back to what the review read
    const c = check(r);
    assert.strictEqual(c.status, 4, name + ': ' + c.err);
    assert.match(c.err, /raise the question again, or run that gate again/);
    owner(r, name);
    assert.strictEqual(check(r).status, 0);
  }
});

test('a refusal says when raising the question can clear it', () => {
  for (const name of Object.keys(GATES)) {
    const { err } = check(run(name));
    assert.match(err, /run the gate again/, name);
    // The design gate is not compared with the code.
    assert.strictEqual(/only while the code is what that review read/.test(err), name !== 'design', name + ': ' + err);
  }
});

test('an answer about a commit that cannot be resolved is STALE', () => {
  const r = run('final');
  owner(r, 'final', { head: 'unknown' });
  assert.strictEqual(check(r).status, 4);
});

test('the design override is not compared with later code', () => {
  const r = run('design');
  owner(r, 'design');
  r.commit('the implementation');
  verdict(r.root, 'evaluator', null, F.git(r.worktree, 'rev-parse', 'HEAD'));
  verdict(r.root, 'final', null, F.git(r.worktree, 'rev-parse', 'HEAD'));
  const c = check(r);
  assert.strictEqual(c.status, 0, c.err);
});

test('a late answer to a question raised before the verdict clears nothing (CON-216)', () => {
  const r = run('final');
  const id = F.escalate(r.root, T, { options: optionsOf('final').join(',') });
  verdict(r.root, 'final', 'REFUTE', r.head);
  owner(r, 'final', { id });
  const c = check(r);
  assert.strictEqual(c.status, 1, c.err);
  assert.match(c.err, /no question offering proceed-to-delivery/);
});

test('an answer clears no gate that has no verdict', () => {
  const root = F.project();
  F.escalate(root, T, { options: 'a,b' });
  const worktree = path.join(root, '.concertino', 'worktrees', T);
  const r = { root, worktree };
  for (const name of Object.keys(GATES)) owner(r, name);
  const c = check(r);
  assert.strictEqual(c.status, 1);
  assert.match(c.err, /gate=final verdict: MISSING/);
  assert.match(c.err, /gate=design verdict: MISSING/);
});

test('a squash with the same content keeps the override', () => {
  const r = run('final');
  owner(r, 'final');
  F.git(r.worktree, 'reset', '-q', '--soft', 'main');
  F.git(r.worktree, 'commit', '-q', '-m', 'squashed');
  const c = check(r);
  assert.strictEqual(c.status, 0, c.err);
});
