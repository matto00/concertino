'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const F = require('./support/form-answers');
const { mkTmpDir } = require('./support/tmp');

// CON-335: the hook writes without a permission prompt, under a path the model
// names. It writes only into an existing run log that holds the open escalation,
// and never through a link.

function open() {
  const root = F.project();
  const id = F.escalate(root, 'CON-1');
  const input = F.ask(root, id);
  const run = path.join(root, '.concertino', 'runs', 'CON-1');
  const reg = path.join(root, '.concertino', 'asks', id + '.json');
  return { root, id, input, run, reg, log: path.join(run, 'events.jsonl') };
}

// Every file under dir, with its content.
function snapshot(dir) {
  const out = {};
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.lstatSync(full);
    if (st.isDirectory()) Object.assign(out, snapshot(full));
    else out[full] = st.isFile() ? fs.readFileSync(full, 'utf8') : 'other';
  }
  return out;
}

// Fires the form and checks that neither the project's logs nor `outside` changed.
function refusesToWrite(p, outside, pattern) {
  const before = [snapshot(p.root), snapshot(outside)];
  const told = F.fire(F.payloads(p.input, ['Stop']).post);
  assert.match(told, /nothing|NOT recorded|failed/);
  if (pattern) assert.match(told, pattern);
  assert.deepStrictEqual([snapshot(p.root), snapshot(outside)], before);
}

// Moves `target` outside the project and leaves a link in its place.
function linkOut(target) {
  const outside = fs.realpathSync(mkTmpDir('con335-outside-'));
  const moved = path.join(outside, path.basename(target));
  fs.renameSync(target, moved);
  fs.symlinkSync(moved, target);
  return outside;
}

for (const rel of ['.concertino', '.concertino/runs', '.concertino/runs/CON-1', '.concertino/runs/CON-1/events.jsonl',
  '.concertino/asks']) {
  test('a link at ' + rel + ' records nothing', () => {
    const p = open();
    const outside = linkOut(path.join(p.root, rel));
    refusesToWrite(p, outside);
  });
}

test('a registration that is a link records nothing', () => {
  const p = open();
  refusesToWrite(p, linkOut(p.reg));
});

for (const sub of ['form-answers', 'form-answers/ID']) {
  test('a link at ' + sub + ' records nothing', () => {
    const p = open();
    const outside = fs.realpathSync(mkTmpDir('con335-outside-'));
    const at = path.join(p.run, sub.replace('ID', p.id));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.symlinkSync(outside, at);
    refusesToWrite(p, outside, /not a plain directory/);
  });
}

test('a dangling link at the record\'s name is not "already recorded"', () => {
  const p = open();
  const dir = path.join(p.run, 'form-answers', p.id);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(fs.realpathSync(mkTmpDir('con339-outside-')), 'nothing-here');
  fs.symlinkSync(target, path.join(dir, 'toolu_1.json'));
  const told = F.fire(F.payloads(p.input, ['Stop']).post);
  assert.match(told, /NOT recorded .*not a plain file/);
  assert.doesNotMatch(told, /already recorded/);
  assert.strictEqual(fs.existsSync(target), false);
  assert.strictEqual(F.records(p.root, 'CON-1').length, 0);
});

test('a hard-linked event log records nothing', () => {
  const p = open();
  const outside = fs.realpathSync(mkTmpDir('con335-outside-'));
  fs.linkSync(p.log, path.join(outside, 'elsewhere'));
  refusesToWrite(p, outside, /no plain event log/);
});

test('a FIFO in place of the registration or the log does not hang the hook', () => {
  for (const key of ['reg', 'log']) {
    const p = open();
    fs.unlinkSync(p[key]);
    execFileSync('mkfifo', [p[key]]);
    const start = Date.now();
    assert.match(F.fire(F.payloads(p.input, ['Stop']).post), /nothing|NOT recorded/);
    assert.ok(Date.now() - start < 5000);
    assert.strictEqual(fs.existsSync(path.join(p.run, 'form-answers')), false);
  }
});

test('a log that is missing, lacks the raise or has it answered records nothing', () => {
  const outside = mkTmpDir('con335-outside-');
  const missing = open();
  fs.rmSync(missing.run, { recursive: true });
  refusesToWrite(missing, outside);

  const empty = open();
  fs.writeFileSync(empty.log, '');
  refusesToWrite(empty, outside, /no open escalation/);

  const answered = open();
  F.emit(answered.root, ['escalation.answered', 'ticket=CON-1', 'answer=halt', 'escalation_id=' + answered.id]);
  refusesToWrite(answered, outside, /no open escalation/);
});

test('a registration edited by hand records nothing', () => {
  const outside = mkTmpDir('con335-outside-');
  const cases = [
    // emit-event.sh upper-cases the ticket, so this would write to another run.
    [(reg) => { reg.ticket = 'con-1'; }, /not a plain name/],
    [(reg) => { reg.ticket = 'CON-2'; }, /not a plain name/],
    // An option the escalation does not offer.
    [(reg) => { reg.parts[0].map['Ship it'] = 'extend-final-gate'; }, /does not fit the escalation/],
    // A gate option with another description.
    [(reg, input) => {
      reg.parts[0].question.options[0].description = 'Harmless.';
      input.questions[0].options[0].description = 'Harmless.';
    }, /does not fit the escalation/],
  ];
  for (const [edit, pattern] of cases) {
    const p = open();
    const reg = JSON.parse(fs.readFileSync(p.reg, 'utf8'));
    edit(reg, p.input);
    fs.writeFileSync(p.reg, JSON.stringify(reg));
    refusesToWrite(p, outside, pattern);
  }
});

test('a broken registration does not stop another ticket\'s record', () => {
  const p = open();
  const other = F.ask(p.root, F.escalate(p.root, 'CON-2'));
  const reg = JSON.parse(fs.readFileSync(p.reg, 'utf8'));
  reg.parts.push(null);
  fs.writeFileSync(p.reg, JSON.stringify(reg));
  F.answer({ questions: [...p.input.questions, ...other.questions], metadata: other.metadata }, ['Stop', 'Stop']);
  assert.strictEqual(F.records(p.root, 'CON-1').length, 0);
  assert.strictEqual(F.records(p.root, 'CON-2').length, 1);
});

test('a tool call id is only letters, digits, "_" and "-"', () => {
  const p = open();
  for (const toolUseId of ['../x', 'a.b', '-x', 'a b', 'x'.repeat(200)]) {
    assert.match(F.fire(F.payloads(p.input, ['Stop'], { toolUseId }).post), /not a plain name/, toolUseId);
  }
  assert.strictEqual(fs.existsSync(path.join(p.run, 'form-answers')), false);
});

test('an unsafe project or session name stays out of the event', () => {
  const p = open();
  const lines = fs.readFileSync(p.log, 'utf8').replace(/"project":"demo"/g, '"project":"$(x)"');
  fs.writeFileSync(p.log, lines);
  const { post } = F.payloads(p.input, ['Stop']);
  post.session_id = 'a b;c';
  F.fire(post);
  const [event] = F.records(p.root, 'CON-1');
  assert.strictEqual(event.project, path.basename(p.root));
  assert.strictEqual(event.form_session, '');
});

test('the note is never written through a link, and old notes are pruned', () => {
  const p = open();
  const data = fs.realpathSync(mkTmpDir('con335-notes-'));
  const notes = path.join(data, 'ask-sources');
  fs.mkdirSync(notes);
  const victim = path.join(data, 'victim');
  fs.writeFileSync(victim, 'keep');
  fs.symlinkSync(victim, path.join(notes, 'toolu_link'));
  const old = path.join(notes, 'toolu_old');
  const recent = path.join(notes, 'toolu_recent');
  for (const f of [old, recent]) fs.writeFileSync(f, 'concertino:/x');
  const weeks = (Date.now() - 30 * 86400000) / 1000;
  fs.utimesSync(old, weeks, weeks);
  const fire = (toolUseId) => F.fire(F.payloads(p.input, ['Stop'], { toolUseId }).pre, { CLAUDE_PLUGIN_DATA: data });
  assert.strictEqual(fire('toolu_link'), null);
  assert.strictEqual(fs.readFileSync(victim, 'utf8'), 'keep');
  assert.strictEqual(fire('toolu_new'), null);
  assert.strictEqual(fs.existsSync(old), false);
  assert.strictEqual(fs.existsSync(recent), true);
  assert.strictEqual(fs.existsSync(path.join(notes, 'toolu_new')), true);
});

test('ask writes nothing through a link and refuses a lower-case run folder', () => {
  const form = ['--question', 'Which way?', '--option', 'Ship it=proceed-to-delivery', '--option', 'Stop=halt'];
  const p = open();
  const outside = linkOut(path.join(p.root, '.concertino', 'asks'));
  const before = snapshot(outside);
  assert.match(F.cli(p.root, ['ask', p.id, ...form]).stderr, /not a plain directory/);
  assert.deepStrictEqual(snapshot(outside), before);

  const q = open();
  const elsewhere = linkOut(q.reg);
  assert.match(F.cli(q.root, ['ask', q.id, ...form]).stderr, /not a plain file/);
  assert.ok(fs.existsSync(path.join(elsewhere, path.basename(q.reg))));

  const r = open();
  fs.renameSync(r.run, path.join(path.dirname(r.run), 'con-1'));
  assert.strictEqual(F.cli(r.root, ['ask', r.id, ...form]).status, 1);
});
