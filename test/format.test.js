'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { counters } = require('../lib/ui/format');

test('counters names both execution counts, and the compact form is for narrow rows', () => {
  assert.equal(counters(1, 3), 'eval fails 1 · exec runs 3');
  assert.equal(counters(1, 3, true), 'f1 r3');
});

test('counters leaves out a count that is not known, and is empty when neither is', () => {
  assert.equal(counters(0, null), 'eval fails 0');
  assert.equal(counters(null, 2), 'exec runs 2');
  assert.equal(counters(undefined, undefined), '');
});
