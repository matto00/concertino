'use strict';

// CON-44: the one place that reads which ticket provider a project uses.

// Object.create(null), not `{}` — a hand-written `ticketProvider.kind` of
// `constructor`/`toString`/`hasOwnProperty` must miss this table, not resolve
// to an inherited member and silently masquerade as an alias.
//
// `manual` is the pre-CON-44 name for the same boardless provider.
// lib/config.js's withDefaults() already rewrites it, but a caller may hand in
// the raw parsed config, so the alias is resolved here too.
const ALIASES = Object.assign(Object.create(null), { manual: 'local' });

// The resolved (post-alias) `ticketProvider.kind`, or undefined when none is
// configured. Never throws.
function kindFor(config) {
  const raw = ((config || {}).ticketProvider || {}).kind;
  return ALIASES[raw] || raw;
}

module.exports = { kindFor };
