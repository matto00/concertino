'use strict';
// CON-295: the follow-up policy rules (core/scripts/lib/follow-up-rules.cjs).
// Each test names the rule it holds and fails when that rule is broken.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const R = require('../core/scripts/lib/follow-up-rules.cjs');
const { makeScriptsDir, DEFAULT_POLICY } = require('./support/follow-up-policy');

const POLICY = { followUpLabel: 'Follow-up', parkedLabel: 'parked', parkPriorities: ['none', 'low'], neverParkLabels: ['Bug'] };
const labels = (priority, ticketLabels, policy) => R.labelsFor(policy || POLICY, priority, ticketLabels).labels;

test('labelsFor: Low gets both labels', () => assert.deepEqual(labels('low', []), ['Follow-up', 'parked']));
test('labelsFor: no priority (none) gets both labels', () => assert.deepEqual(labels('none', []), ['Follow-up', 'parked']));
test('labelsFor: Medium, High and Urgent get the follow-up label only', () => {
  for (const p of ['medium', 'high', 'urgent']) assert.deepEqual(labels(p, []), ['Follow-up'], p);
});
test('labelsFor: a low bug gets the follow-up label only', () => assert.deepEqual(labels('low', ['Bug']), ['Follow-up']));
test('labelsFor: a bug with no priority gets the follow-up label only', () => assert.deepEqual(labels('none', ['infra', 'Bug']), ['Follow-up']));
test('labelsFor: a medium bug gets the follow-up label only', () => assert.deepEqual(labels('medium', ['Bug']), ['Follow-up']));
test('labelsFor: a label that differs from a never-park label by case does not stop parking (exact match)', () => {
  assert.deepEqual(labels('low', ['bug']), ['Follow-up', 'parked']);
});
test('labelsFor: parked says whether the parked label was added', () => {
  assert.equal(R.labelsFor(POLICY, 'low', []).parked, true);
  assert.equal(R.labelsFor(POLICY, 'low', ['Bug']).parked, false);
  assert.equal(R.labelsFor(POLICY, 'high', []).parked, false);
});
test('labelsFor: parkPriorities decides which priorities park', () => {
  const p = Object.assign({}, POLICY, { parkPriorities: ['medium'] });
  assert.deepEqual(labels('medium', [], p), ['Follow-up', 'parked']);
  assert.deepEqual(labels('low', [], p), ['Follow-up']);
});
test('labelsFor: an unknown priority throws, it is not none', () => {
  for (const p of ['soon', undefined, null, 4, '']) assert.throws(() => R.labelsFor(POLICY, p, []), TypeError);
});

test('priorityWord: each number by name', () => {
  assert.equal(R.priorityWord(0), 'none');
  assert.equal(R.priorityWord(1), 'urgent');
  assert.equal(R.priorityWord(2), 'high');
  assert.equal(R.priorityWord(3), 'medium');
  assert.equal(R.priorityWord(4), 'low');
});
test('priorityWord: the same numbers as strings, and the words', () => {
  ['0', '1', '2', '3', '4'].forEach((n, i) => assert.equal(R.priorityWord(n), R.priorityWord(i)));
  for (const w of ['none', 'low', 'medium', 'high', 'urgent']) assert.equal(R.priorityWord(w), w);
  assert.equal(R.priorityWord(' Low '), 'low');
});
test('priorityWord: anything else is unknown', () => {
  for (const v of [5, -1, 2.5, '5', 'soon', '', null, undefined, true, {}, [], NaN]) assert.strictEqual(R.priorityWord(v), null, JSON.stringify(v));
});
test('existingPriorityWord: a missing priority on an existing ticket is none; an unknown one is still unknown', () => {
  assert.equal(R.existingPriorityWord(null), 'none');
  assert.equal(R.existingPriorityWord(undefined), 'none');
  assert.strictEqual(R.existingPriorityWord(9), null);
  assert.equal(R.existingPriorityWord(4), 'low');
});

test('nearMiss: a case-only difference names the right spelling; an exact match and a different name are not near misses', () => {
  assert.equal(R.nearMiss('bug', ['Bug']), 'Bug');
  assert.equal(R.nearMiss('PARKED', ['Follow-up', 'parked']), 'parked');
  assert.equal(R.nearMiss('Bug', ['Bug']), null);
  assert.equal(R.nearMiss('infra', ['Bug']), null);
  assert.equal(R.nearMiss(3, ['Bug']), null);
});
test('nearMisses: lists every near miss across the three kinds of name', () => {
  assert.deepEqual(R.nearMisses(POLICY, ['follow-up', 'PARKED', 'bug', 'infra', 'Bug']).map((m) => m.right), ['Follow-up', 'parked', 'Bug']);
});

const tp = (over, policy) => ({ kind: 'linear', followUpLabel: 'Follow-up', followUpPolicy: Object.assign({ parkedLabel: 'parked', neverParkLabels: ['Bug'] }, policy), ...(over || {}) });
const errs = (t) => R.normalizePolicy(t).errors.map((e) => e.path);

test('normalizePolicy: unset is not an error and gives no policy', () => {
  assert.deepEqual(R.normalizePolicy({ kind: 'linear' }), { policy: null, errors: [] });
  assert.deepEqual(R.normalizePolicy(undefined), { policy: null, errors: [] });
});
test('normalizePolicy: a good policy gets the default parkPriorities and trimmed names', () => {
  const r = R.normalizePolicy(tp({ followUpLabel: ' Follow-up ' }, { parkedLabel: ' parked ', neverParkLabels: [' Bug '] }));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.policy, POLICY);
});
test('normalizePolicy: parkPriorities is kept in word order and deduplicated', () => {
  const r = R.normalizePolicy(tp({}, { parkPriorities: ['low', 'none', 'low'] }));
  assert.deepEqual(r.policy.parkPriorities, ['none', 'low']);
});
test('normalizePolicy: neverParkLabels may be empty', () => {
  assert.deepEqual(R.normalizePolicy(tp({}, { neverParkLabels: [] })).errors, []);
});
test('normalizePolicy: every broken shape is an error naming its key', () => {
  const cases = [
    [{ followUpPolicy: 'x' }, 'ticketProvider.followUpPolicy'],
    [{ followUpPolicy: null }, 'ticketProvider.followUpPolicy'],
    [{ followUpPolicy: [] }, 'ticketProvider.followUpPolicy'],
    [tp({}, { parkedLabel: undefined }), 'ticketProvider.followUpPolicy.parkedLabel'],
    [tp({}, { parkedLabel: '' }), 'ticketProvider.followUpPolicy.parkedLabel'],
    [tp({}, { parkedLabel: 7 }), 'ticketProvider.followUpPolicy.parkedLabel'],
    [tp({}, { neverParkLabels: undefined }), 'ticketProvider.followUpPolicy.neverParkLabels'],
    [tp({}, { neverParkLabels: 'Bug' }), 'ticketProvider.followUpPolicy.neverParkLabels'],
    [tp({}, { neverParkLabels: ['Bug', ''] }), 'ticketProvider.followUpPolicy.neverParkLabels'],
    [tp({}, { parkPriorities: [] }), 'ticketProvider.followUpPolicy.parkPriorities'],
    [tp({}, { parkPriorities: 'low' }), 'ticketProvider.followUpPolicy.parkPriorities'],
    [tp({}, { parkPriorities: ['low', 'minor'] }), 'ticketProvider.followUpPolicy.parkPriorities'],
    [tp({}, { parkPriorities: [4] }), 'ticketProvider.followUpPolicy.parkPriorities'],
    [tp({}, { parkPriorities: ['Low'] }), 'ticketProvider.followUpPolicy.parkPriorities'],
    [tp({}, { extra: 1 }), 'ticketProvider.followUpPolicy.extra'],
    [tp({ followUpLabel: undefined }), 'ticketProvider.followUpLabel'],
    [tp({ followUpLabel: '  ' }), 'ticketProvider.followUpLabel'],
    [tp({}, { parkedLabel: 'Follow-up' }), 'ticketProvider.followUpPolicy.parkedLabel'],
    [tp({}, { neverParkLabels: ['parked'] }), 'ticketProvider.followUpPolicy.neverParkLabels'],
    [tp({}, { neverParkLabels: ['Follow-up'] }), 'ticketProvider.followUpPolicy.neverParkLabels'],
  ];
  for (const [t, key] of cases) {
    const r = R.normalizePolicy(t);
    assert.ok(r.errors.some((e) => e.path === key), key + ' for ' + JSON.stringify(t.followUpPolicy) + ' got ' + JSON.stringify(errs(t)));
    assert.equal(r.policy, null);
  }
});
test('normalizePolicy: labels are compared exactly, so a differing case is not a clash', () => {
  assert.deepEqual(R.normalizePolicy(tp({}, { parkedLabel: 'follow-up' })).errors, []);
  assert.deepEqual(R.normalizePolicy(tp({}, { neverParkLabels: ['follow-up', 'PARKED'] })).errors, []);
});

test('policyFileText: carries the marker, the kind and the normalised policy, and only those', () => {
  const doc = JSON.parse(R.policyFileText(tp()));
  assert.deepEqual(Object.keys(doc).sort(), ['followUpLabel', 'generatedBy', 'kind', 'neverParkLabels', 'parkPriorities', 'parkedLabel']);
  assert.equal(doc.generatedBy, 'concertino sync');
  assert.equal(doc.kind, 'linear');
  assert.ok(R.isOwnPolicyFile(R.policyFileText(tp())));
  assert.equal(R.isOwnPolicyFile('{"generatedBy":"someone"}'), false);
  assert.equal(R.isOwnPolicyFile('nope'), false);
});

test('loadPolicy: a valid file is on, with its kind and policy', () => {
  const d = makeScriptsDir();
  const r = R.loadPolicy(d.dir);
  assert.equal(r.state, 'on');
  assert.equal(r.kind, 'linear');
  assert.deepEqual(r.policy, POLICY);
});
test('loadPolicy: no file and a manifest that does not list one is off', () => {
  assert.deepEqual(R.loadPolicy(makeScriptsDir({ policy: null }).dir), { state: 'off' });
});
test('loadPolicy: every other state is an error with a reason', () => {
  const bad = [
    makeScriptsDir({ policy: null, listed: true }),
    makeScriptsDir({ policy: null, manifest: false }),
    makeScriptsDir({ raw: '{nope' }),
    makeScriptsDir({ raw: '[]' }),
    makeScriptsDir({ policy: Object.assign({}, DEFAULT_POLICY, { kind: 'jira' }) }),
    makeScriptsDir({ policy: Object.assign({}, DEFAULT_POLICY, { neverParkLabels: ['parked'] }) }),
  ];
  for (const d of bad) {
    const r = R.loadPolicy(d.dir);
    assert.equal(r.state, 'error', JSON.stringify(r));
    assert.ok(r.reason.length > 0);
  }
  assert.equal(R.loadPolicy(path.join(makeScriptsDir().root, 'nowhere')).state, 'error');
});
test('loadPolicy: a manifest without a rendered list is an error when the file is missing', () => {
  const d = makeScriptsDir({ policy: null, manifest: false });
  require('node:fs').writeFileSync(path.join(d.dir, '.instrumentation-manifest.json'), '{"digest":"x"}');
  assert.equal(R.loadPolicy(d.dir).state, 'error');
});

// ---------- cycle 5: white space around a name is a near miss ------------------------
test('nearMiss: white space around a name is a near miss, like a difference in case', () => {
  assert.equal(R.nearMiss('parked ', ['parked']), 'parked');
  assert.equal(R.nearMiss(' Follow-up', ['Follow-up']), 'Follow-up');
  assert.equal(R.nearMiss('\tBUG ', ['Bug']), 'Bug');
  assert.equal(R.nearMiss('parked', ['parked']), null);
  assert.equal(R.nearMiss(' ', ['parked']), null);
  assert.equal(R.nearMiss('parked it', ['parked']), null);
});

// ---------- the local provider: not supported yet ---------------------------------------
test('normalizePolicy: a policy with the local provider (or its old name) is the one error, and no policy', () => {
  for (const kind of ['local', 'manual']) {
    const r = R.normalizePolicy(Object.assign(tp(), { kind }));
    assert.equal(r.policy, null);
    assert.equal(r.errors.length, 1, kind);
    assert.equal(r.errors[0].path, 'ticketProvider.followUpPolicy');
    assert.equal(r.errors[0].message, 'ticketProvider.followUpPolicy is not supported yet with ticketProvider.kind "local" (tickets in local files). Remove followUpPolicy, or use linear or github.');
  }
  assert.deepEqual(R.normalizePolicy({ kind: 'local' }), { policy: null, errors: [] });
  assert.equal(R.normalizePolicy(tp({ kind: 'github' })).errors.length, 0);
});
test('loadPolicy: a policy file for the local provider is an error that says so', () => {
  for (const kind of ['local', 'manual']) {
    const r = R.loadPolicy(makeScriptsDir({ policy: Object.assign({}, DEFAULT_POLICY, { kind }) }).dir);
    assert.equal(r.state, 'error');
    assert.match(r.reason, /local files.*does not support yet/);
  }
});
