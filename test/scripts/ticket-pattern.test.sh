#!/usr/bin/env bash
# The ticket-shape pattern is carried in seven places that must never drift
# apart: lib/ui/ticket.js's TICKET_RE, and the looks_like_ticket regex
# inlined into core/scripts/assert-phase.sh, start-servers.sh, emit-event.sh,
# persist-evidence.sh, set-ticket-state.sh and lib/ticket-state.sh (see ticket.js's header comment
# for why there is one definition, not two). cleanup.sh no longer carries its
# own copy — CON-64 removed its pre-gate on the run.end emission precisely
# because a silent regex failure there was indistinguishable from success; it
# now defers to emit-event.sh's validation (and loud terminal-event warning).
#
# CON-44 added set-ticket-state.sh to this set: it shipped a sixth, LOOSER
# variant (`^[A-Za-z0-9][A-Za-z0-9._-]*$`) that accepted dots — the exact
# shape ticket.js documents as breaking tmux's session:window.pane addressing.
#
# This test extracts the literal bracket-expression body each script actually
# ships, confirms the five shell copies are byte-identical, and exercises it
# against ordinary ticket shapes plus the dotted shape that used to be
# accepted and broke tmux target addressing (session:window.pane) — orphaning
# a window. Run: bash test/scripts/ticket-pattern.test.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ok   $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL $1"; }

echo "ticket-id pattern (assert-phase.sh / start-servers.sh / emit-event.sh / persist-evidence.sh / set-ticket-state.sh)"

extract() {
  # Pull the ^...$ bracket-expression body out of the script's [[ =~ ]] test.
  # No match is empty; a failed search is the library's token (CON-217).
  local m; m="$(al_grep_out "$1" -o -E -e '\^\[A-Za-z#\]\[A-Za-z0-9_-\]\*\[0-9\]\$')" || { printf '%s\n' "$m"; return 2; }
  printf '%s' "$m" | head -1
}

P_ASSERT="$(extract "$ROOT/core/scripts/assert-phase.sh")"
P_SERVERS="$(extract "$ROOT/core/scripts/start-servers.sh")"
P_EMIT="$(extract "$ROOT/core/scripts/emit-event.sh")"
P_PERSIST="$(extract "$ROOT/core/scripts/persist-evidence.sh")"
P_SETSTATE="$(extract "$ROOT/core/scripts/set-ticket-state.sh")"

if al_found "$P_ASSERT"; then ok "assert-phase.sh carries the pattern"; else bad "assert-phase.sh: pattern not found"; fi
if al_found "$P_SERVERS"; then ok "start-servers.sh carries the pattern"; else bad "start-servers.sh: pattern not found"; fi
if al_found "$P_EMIT"; then ok "emit-event.sh carries the pattern"; else bad "emit-event.sh: pattern not found"; fi
if al_found "$P_PERSIST"; then ok "persist-evidence.sh carries the pattern"; else bad "persist-evidence.sh: pattern not found"; fi
if al_found "$P_SETSTATE"; then ok "set-ticket-state.sh carries the pattern"; else bad "set-ticket-state.sh: pattern not found"; fi

# CON-44: the looser dotted variant this script used to ship must not come
# back — it is the one shape ticket.js singles out as breaking tmux addressing.
if grep -qF 'A-Za-z0-9._-' "$ROOT/core/scripts/set-ticket-state.sh"; then
  bad "set-ticket-state.sh has regrown its dot-accepting variant"
else
  ok "set-ticket-state.sh carries no dot-accepting variant"
fi

# CON-232: the shared ticket-state helper decides which commits cleanup.sh may
# rewrite, so its copy must not drift either.
if [ "$(extract "$ROOT/core/scripts/lib/ticket-state.sh")" = "$P_SETSTATE" ]; then
  ok "lib/ticket-state.sh carries the identical pattern"
else
  bad "lib/ticket-state.sh: pattern missing or drifted"
fi

# CON-64: cleanup.sh must NOT regrow an inline pre-gate on the ticket shape —
# that silent-failure gate is exactly what left runs permanently non-terminal.
if [ -z "$(extract "$ROOT/core/scripts/cleanup.sh")" ]; then
  ok "cleanup.sh carries no inline copy (defers to emit-event.sh — CON-64)"
else
  bad "cleanup.sh has regrown an inline ticket-shape gate (CON-64 removed it)"
fi

if [ "$P_ASSERT" = "$P_SERVERS" ] && [ "$P_SERVERS" = "$P_EMIT" ] && \
   [ "$P_EMIT" = "$P_PERSIST" ] && [ "$P_PERSIST" = "$P_SETSTATE" ]; then
  ok "all five scripts carry the identical pattern"
else
  bad "scripts have drifted: [$P_ASSERT] vs [$P_SERVERS] vs [$P_EMIT] vs [$P_PERSIST] vs [$P_SETSTATE]"
fi

# Exercise the pattern itself (bash's =~ against the same bracket expression
# the scripts use) rather than trusting the extraction alone.
check_accept() {
  if [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; then ok "accepts $1"; else bad "should accept $1"; fi
}
check_reject() {
  if [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; then bad "should reject $1"; else ok "rejects $1"; fi
}

for t in HEL-334 '#123' TICKET-1 CON-777 a_b_c-9; do check_accept "$t"; done
for t in 'a.b_c-9' 'CON-1.2' '.CON-1' 'CON-1.'; do check_reject "$t"; done

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
