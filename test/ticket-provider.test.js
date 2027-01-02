'use strict';
const { test } = require('node:test');
const assert = require('node:assert');

const provider = require('../lib/ui/ticket-provider');

// CON-95 switched ALIASES from `{}` to `Object.create(null)` so a hand-written
// `kind` of `constructor`/`toString`/`hasOwnProperty` misses the table instead
// of silently resolving to an inherited Object.prototype member (e.g.
// ALIASES.constructor would otherwise be the Object constructor itself). `{}`
// and `Object.create(null)` behave identically for every OTHER kind, so this is
// the only case that would catch a future "simplification" back to `{}`.
test('kindFor treats prototype-chain kinds as unknown, never as inherited Object.prototype members', () => {
  for (const kind of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
    assert.equal(provider.kindFor({ ticketProvider: { kind } }), kind,
      'kindFor must return the raw kind "' + kind + '" unresolved, not an inherited ALIASES member');
  }
});

// CON-44: `manual` is the pre-local name for the same provider, and
// `concertino validate` tells the user it "reads as local". lib/config.js's
// withDefaults rewrites it, but `fleet` reads the raw config, so the alias has
// to resolve here too.
test('a raw, un-normalised "manual" config reads as local, and the config is not changed', () => {
  const raw = { ticketProvider: { kind: 'manual' } };
  assert.equal(provider.kindFor(raw), 'local');
  assert.equal(raw.ticketProvider.kind, 'manual');
});

test('kindFor is undefined when no kind is configured, and never throws', () => {
  assert.equal(provider.kindFor({}), undefined);
  assert.equal(provider.kindFor(undefined), undefined);
});
