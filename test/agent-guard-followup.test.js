'use strict';
// CON-295: the agent guard's two ticket-filing rules, `follow-up-filing` and
// `parked-label-removal`. They apply only when a follow-up policy file is wired.
// Priorities in payloads are Linear's numbers (0 none, 1 urgent, 2 high,
// 3 medium, 4 low). No payload here reaches a tracker: the guard only judges.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeScriptsDir, DEFAULT_POLICY } = require('./support/follow-up-policy');

const SRC = path.resolve(__dirname, '..', 'core', 'scripts');
const { evaluate, refusalText } = require(path.join(SRC, 'agent-guard.cjs'));

const ON = makeScriptsDir();
const OFF = makeScriptsDir({ policy: null });
const OPTS = { refuseInPlaceEdits: true, scriptDir: ON.dir };
const TOOL = 'mcp__linear__save_issue';

const create = (input, tool) => ({ tool_name: tool || TOOL, tool_input: Object.assign({ title: 'A follow-up', team: 'CON' }, input), cwd: ON.root });
const verdict = (payload, opts) => evaluate(payload, opts || OPTS);
const text = (payload, opts) => refusalText(verdict(payload, opts));

test('a low follow-up without the parked label is refused and the text names both labels', () => {
  const v = verdict(create({ priority: 4, labels: ['Follow-up'] }));
  assert.equal(v.allow, false);
  assert.equal(v.rule, 'follow-up-filing');
  const t = text(create({ priority: 4, labels: ['Follow-up'] }));
  assert.match(t, /"Follow-up"/);
  assert.match(t, /"parked"/);
  assert.match(t, /Using that route is not a retry\./);
});

test('a follow-up with no priority counts as none and needs both labels', () => {
  assert.equal(verdict(create({ labels: ['Follow-up'] })).allow, false);
  assert.equal(verdict(create({ priority: 0, labels: ['Follow-up'] })).allow, false);
  assert.equal(verdict(create({ labels: ['Follow-up', 'parked'] })).allow, true);
  assert.equal(verdict(create({ priority: 0, addLabels: ['Follow-up', 'parked'] })).allow, true);
});

test('a medium or higher follow-up must not carry the parked label', () => {
  for (const priority of [1, 2, 3, '3', '2']) {
    assert.equal(verdict(create({ priority, labels: ['Follow-up'] })).allow, true, 'priority ' + priority);
    assert.equal(verdict(create({ priority, labels: ['Follow-up', 'parked'] })).allow, false, 'priority ' + priority);
  }
});

test('a low follow-up with both labels is allowed, also from addLabels, with other labels kept', () => {
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] })).allow, true);
  assert.equal(verdict(create({ priority: 4, addLabels: ['parked', 'Follow-up', 'infra'] })).allow, true);
});

test('a low bug gets the follow-up label only', () => {
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'Bug'] })).allow, true);
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'Bug', 'parked'] })).allow, false);
  assert.equal(verdict(create({ priority: 0, labels: ['Follow-up', 'Bug'] })).allow, true);
});

test('a bug label in another case is refused with the right spelling', () => {
  const p = create({ priority: 4, labels: ['Follow-up', 'bug', 'parked'] });
  assert.equal(verdict(p).allow, false);
  assert.match(text(p), /"Bug"/);
});

test('a policy label in another case is refused with the right spelling', () => {
  const a = create({ priority: 4, labels: ['follow-up', 'parked'] });
  assert.equal(verdict(a).allow, false);
  assert.match(text(a), /"Follow-up"/);
  const b = create({ priority: 4, labels: ['Follow-up', 'Parked'] });
  assert.equal(verdict(b).allow, false);
  assert.match(text(b), /"parked"/);
});

test('a follow-up with a parent is refused, with and without the right labels', () => {
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'], parentId: 'CON-9' })).allow, false);
  assert.equal(verdict(create({ priority: 3, labels: ['Follow-up'], parentId: 'CON-9' })).allow, false);
});

test('the refusal for a parent says the filer picks the project by the ladder, not that the guard does', () => {
  const t = text(create({ priority: 4, labels: ['Follow-up', 'parked'], parentId: 'CON-9' }));
  assert.match(t, /the filer picks the project by the placement ladder of the project/);
  assert.doesNotMatch(t, /ladder picks the project/);
});

test('a created ticket with no policy label and no origin line is allowed, parent or not', () => {
  assert.equal(verdict(create({ priority: 4, labels: ['infra'] })).allow, true);
  assert.equal(verdict(create({ priority: 4, parentId: 'CON-9', description: 'A scope addition.' })).allow, true);
  assert.equal(verdict(create({})).allow, true);
});

test('a description that names origin_kind: followup counts, as loosely as the report matches it', () => {
  for (const d of ['origin_kind: followup', '* `origin_kind`: followup', '**origin_kind**: `followup`']) {
    assert.equal(verdict(create({ priority: 4, description: d })).allow, false, d);
    assert.equal(verdict(create({ priority: 4, description: d, labels: ['Follow-up', 'parked'] })).allow, true, d);
  }
});

test('labels that are not a list of strings are refused', () => {
  for (const labels of ['Follow-up', [1], [null], { a: 1 }]) {
    assert.equal(verdict(create({ priority: 4, labels })).allow, false, JSON.stringify(labels));
  }
  assert.equal(verdict(create({ priority: 4, addLabels: 'parked' })).allow, false);
  assert.match(verdict(create({ priority: 4, labels: [1] })).detail, /not a list of strings/, 'refused by the rule, not by the fault handler');
});

test('an unknown priority on a follow-up is refused', () => {
  for (const priority of [9, -1, 'soon', 2.5, null, true]) {
    assert.equal(verdict(create({ priority, labels: ['Follow-up'] })).allow, false, JSON.stringify(priority));
  }
});

test('an unknown priority is refused even when the labels would be right for none', () => {
  for (const priority of ['soon', 9, {}]) {
    assert.equal(verdict(create({ priority, labels: ['Follow-up', 'parked'] })).allow, false, JSON.stringify(priority));
  }
  assert.match(text(create({ priority: 'soon', labels: ['Follow-up', 'parked'] })), /priority/);
});

test('the claude.ai tool name is judged the same way', () => {
  const name = 'mcp__claude_ai_Linear__save_issue';
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up'] }, name)).allow, false);
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] }, name)).allow, true);
});

test('an update that removes the parked label is refused and has no route', () => {
  const p = { tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels: ['parked'] }, cwd: ON.root };
  const v = verdict(p);
  assert.equal(v.allow, false);
  assert.equal(v.rule, 'parked-label-removal');
  assert.doesNotMatch(refusalText(v), /not a retry/);
  assert.equal(verdict({ tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels: ['infra', 'parked'] }, cwd: ON.root }).allow, false);
  const odd = verdict({ tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels: 'parked' }, cwd: ON.root });
  assert.equal(odd.allow, false);
  assert.equal(odd.rule, 'parked-label-removal', 'a removeLabels that is not a list is refused by the rule, not by the fault handler');
  assert.match(odd.detail, /not a list of strings/);
});

test('other updates pass', () => {
  for (const input of [{ id: 'CON-9', state: 'Done' }, { id: 'CON-9', removeLabels: ['infra'] }, { id: 'CON-9', addLabels: ['parked'] }, { id: 'CON-9', parentId: 'CON-2' }]) {
    assert.equal(verdict({ tool_name: TOOL, tool_input: input, cwd: ON.root }).allow, true, JSON.stringify(input));
  }
});

test('with no policy file, and a manifest that does not list one, a filing call is allowed', () => {
  const p = create({ priority: 4, labels: ['Follow-up'], parentId: 'CON-9' });
  assert.equal(verdict(p, { refuseInPlaceEdits: true, scriptDir: OFF.dir }).allow, true);
});

test('a policy file the manifest lists but that is missing refuses a filing call', () => {
  const d = makeScriptsDir({ policy: null, listed: true });
  const v = verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] }), { scriptDir: d.dir });
  assert.equal(v.allow, false);
  assert.equal(v.rule, 'follow-up-filing');
});

test('a policy file that is not valid, or has no manifest beside it, refuses a filing call', () => {
  const bad = makeScriptsDir({ raw: '{not json' });
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] }), { scriptDir: bad.dir }).allow, false);
  const broken = makeScriptsDir({ policy: Object.assign({}, DEFAULT_POLICY, { neverParkLabels: 'Bug' }) });
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] }), { scriptDir: broken.dir }).allow, false);
  const nomanifest = makeScriptsDir({ policy: null, manifest: false });
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'] }), { scriptDir: nomanifest.dir }).allow, false);
});

test('other tools are unaffected by the filing rules', () => {
  assert.equal(verdict({ tool_name: 'mcp__linear__get_issue', tool_input: { id: 'CON-9' }, cwd: ON.root }).allow, true);
});

test('the real process over stdin refuses with exit 2 and the text on stderr, and allows with exit 0', () => {
  const d = makeScriptsDir();
  const guard = path.join(d.dir, 'agent-guard.cjs');
  fs.copyFileSync(path.join(SRC, 'agent-guard.cjs'), guard);
  fs.cpSync(path.join(SRC, 'lib'), path.join(d.dir, 'lib'), { recursive: true });
  const run = (input) => spawnSync('node', [guard, '--in-place-edits=allow'], { input: JSON.stringify({ tool_name: TOOL, tool_input: input, cwd: d.root }), encoding: 'utf8' });
  const bad = run({ title: 't', priority: 4, labels: ['Follow-up'] });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /"parked"/);
  assert.equal(run({ title: 't', priority: 4, labels: ['Follow-up', 'parked'] }).status, 0);
});

// ---------- cycle 2 ------------------------------------------------------------------
test('null counts as absent for removeLabels, labels, addLabels, priority and parentId', () => {
  const upd = (extra) => verdict({ tool_name: TOOL, tool_input: Object.assign({ id: 'CON-9', title: 'x' }, extra), cwd: ON.root });
  assert.equal(upd({ removeLabels: null }).allow, true, 'removeLabels: null on an ordinary update');
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'], addLabels: null })).allow, true, 'addLabels: null');
  assert.equal(verdict(create({ priority: 4, labels: null, addLabels: ['Follow-up', 'parked'] })).allow, true, 'labels: null');
  assert.equal(verdict(create({ priority: null, labels: ['Follow-up', 'parked'] })).allow, true, 'priority: null is none');
  assert.equal(verdict(create({ priority: null, labels: ['Follow-up'] })).allow, false, 'priority: null is none, so the parked label is needed');
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'], parentId: null })).allow, true, 'parentId: null');
  assert.equal(verdict(create({ priority: 4, labels: ['Follow-up', 'parked'], parentId: 'CON-1' })).allow, false, 'a real parentId is still refused');
});

test('"Using that route is not a retry." is printed only when the refusal names a route', () => {
  const named = [
    create({ priority: 4, labels: ['Follow-up'] }),
    create({ priority: 4, labels: ['Follow-up', 'parked'], parentId: 'CON-1' }),
    create({ priority: 4, labels: ['follow-up', 'parked'] }),
    create({ priority: 'soon', labels: ['Follow-up', 'parked'] }),
  ];
  for (const p of named) assert.match(text(p), /not a retry/, JSON.stringify(p.tool_input));
  const unnamed = [
    create({ priority: 4, labels: 'Follow-up' }),
    { tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels: 'parked' }, cwd: ON.root },
  ];
  for (const p of unnamed) assert.doesNotMatch(text(p), /not a retry/, JSON.stringify(p.tool_input));
  const gone = makeScriptsDir({ policy: null, manifest: false });
  fs.writeFileSync(path.join(gone.dir, 'follow-up-policy.json'), '{ not json');
  const broken = text(create({ priority: 4, labels: ['Follow-up', 'parked'] }), { refuseInPlaceEdits: true, scriptDir: gone.dir });
  assert.match(broken, /follow-up-filing/);
  assert.doesNotMatch(broken, /not a retry/);
});

test('an ordinary ticket whose description quotes the marker is refused (the documented false refusal)', () => {
  const v = verdict(create({ priority: 3, parentId: 'CON-1', description: 'The convention says `origin_kind`: followup in the body.' }));
  assert.equal(v.allow, false);
  assert.equal(v.rule, 'follow-up-filing');
});

// ---------- cycle 5: white space around a name -----------------------------------------
test('a create with a policy label that has a space around it is refused with the right spelling', () => {
  for (const labels of [[' Follow-up', 'parked'], ['Follow-up', 'parked '], ['Follow-up', 'Bug ']]) {
    const v = verdict(create({ priority: 4, labels }));
    assert.equal(v.allow, false, JSON.stringify(labels));
    assert.equal(v.rule, 'follow-up-filing');
    assert.match(text(create({ priority: 4, labels })), /is spelled/);
  }
});
test('an update that removes the parked label with a space around it is refused', () => {
  for (const removeLabels of [['parked '], [' parked'], ['PARKED ']]) {
    const v = verdict({ tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels }, cwd: ON.root });
    assert.equal(v.allow, false, JSON.stringify(removeLabels));
    assert.equal(v.rule, 'parked-label-removal');
  }
  assert.equal(verdict({ tool_name: TOOL, tool_input: { id: 'CON-9', removeLabels: ['parked it'] }, cwd: ON.root }).allow, true);
});
