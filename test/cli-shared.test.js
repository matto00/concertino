'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { harnessFlagError } = require('../lib/cli/shared');

// `--harness` on sync/diff/eject accepts claude-code and nothing else (CON-330).
// The helper is pure (never calls process.exit), so it is tested in-process.

test('harnessFlagError: an omitted or empty flag is fine', () => {
  assert.equal(harnessFlagError(undefined), null);
  assert.equal(harnessFlagError(''), null);
});

test('harnessFlagError: claude-code is accepted, with spaces and empty entries dropped', () => {
  assert.equal(harnessFlagError('claude-code'), null);
  assert.equal(harnessFlagError(' claude-code ,,claude-code,'), null);
});

test('harnessFlagError: every other value is named in one error', () => {
  const error = harnessFlagError('codex,claude-code,bogus');
  assert.match(error, /unknown harness "codex,bogus"/);
  assert.match(error, /valid: claude-code\)/);
});

test('harnessFlagError: the flag with no value is refused', () => {
  assert.match(harnessFlagError(true), /unknown harness "true"/);
});
