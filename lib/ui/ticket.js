'use strict';

// What a ticket id looks like, project-wide. The procedure scripts already
// guard path-derived ticket ids with this exact pattern (see
// core/scripts/assert-phase.sh's looks_like_ticket) — reused here verbatim so
// there is one definition, not two that can drift apart.
//
// It admits letters, digits, `#`, underscore, hyphen — and nothing else. In
// particular: no `$`, backtick, `(`, `)`, `;`, quote, backslash, whitespace —
// or dot, so a value that matches carries no shell metacharacter and no path
// traversal.
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/;

function looksLikeTicket(value) {
  return typeof value === 'string' && TICKET_RE.test(value);
}

module.exports = { looksLikeTicket, TICKET_RE };
