#!/usr/bin/env bash
# CON-91: the `standalone` triage branch of the "Triaging a suggested
# follow-up" sub-procedure (core/roles/orchestrator.md) is now rendered via a
# provider-conditional `{{block:standaloneTicket}}` seam. This asserts:
#   - `linear` files with `CreateIssue`; `github` files with `gh issue create`
#     and names no Linear tool (CON-324).
#   - `local` rendered output names an action the orchestrator can actually
#     perform under that provider (allocate an id via next-ticket-id.sh and
#     write tickets/<id>.md), never the unexecutable Linear MCP call.
#
# CON-332: on Claude Code the bullet names the action and points to the ticket
# definition (.concertino/ticket.md), so the filing rules are asserted there.
# Run: bash test/scripts/standalone-triage-render.test.sh
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
# lacks <label> <bullet> <needle>: absent from a bullet that was actually read. An
# empty bullet or the library's token is a failure, not an absence (CON-217).
lacks() {
  al_found "$2" || { bad "$1" "could not search: no bullet was read: [$2]"; return; }
  assert_str_lacks "$1" "$3" "$2"
}

echo "standalone triage rendering (CON-91 / CON-190)"

extract_standalone_bullet() {
  # Prints the `standalone` bullet's lines (its own line through the line
  # immediately before the next top-level `- **` bullet).
  # A file that cannot be read, or has no such bullet, gives the library's token.
  local out
  out="$(al_run awk '
    /- \*\*`standalone`\*\*/ { grab=1; print; next }
    grab && /^   - \*\*/ { exit }
    grab { print }
  ' "$1")" || { printf '%s\n' "$out"; return 2; }
  [ -n "$out" ] || { _al_unknown "no standalone bullet in $1"; return; }
  printf '%s\n' "$out"
}

# --- linear fixture ----------------------------------------------------------
OUT="$(mktemp -d)"
node "$ROOT/bin/concertino" sync --config="$ROOT/config/examples/concertino.json" --out="$OUT" > "$OUT/sync.txt" 2>&1
RC=$?
check "linear: sync exits zero" "$RC" "0"
ORCH="$OUT/.claude/agents/concertino-orchestrator.md"
BULLET="$(extract_standalone_bullet "$ORCH")"
if printf '%s' "$BULLET" | grep -qF 'mcp__linear__CreateIssue'; then
  ok "linear: names the Linear MCP create call"
else
  bad "linear: names the Linear MCP create call" "not found in: $BULLET"
fi
if grep -qF 'origin_kind: followup' "$OUT/.concertino/ticket.md"; then
  ok "linear: ticket description carries origin_kind: followup (CON-190)"
else
  bad "linear: ticket description carries origin_kind: followup (CON-190)" "not found in the definition"
fi
if printf '%s' "$BULLET" | grep -qF 'ticket.filed'; then
  ok "linear: emits ticket.filed (CON-190)"
else
  bad "linear: emits ticket.filed (CON-190)" "not found in: $BULLET"
fi
if printf '%s' "$BULLET" | grep -qF 'origin_repo="$ORIGIN_REPO"'; then
  ok "linear: ticket.filed records origin_repo derived from the running repository, not the ticket prefix"
else
  bad "linear: ticket.filed records origin_repo derived from the running repository, not the ticket prefix" "not found in: $BULLET"
fi
rm -rf "$OUT"

# --- github fixture -----------------------------------------------------------
OUT="$(mktemp -d)"
node "$ROOT/bin/concertino" sync --config="$ROOT/config/examples/generic.json" --out="$OUT" > "$OUT/sync.txt" 2>&1
RC=$?
check "github: sync exits zero" "$RC" "0"
ORCH="$OUT/.claude/agents/concertino-orchestrator.md"
BULLET="$(extract_standalone_bullet "$ORCH")"
if printf '%s' "$BULLET" | grep -qF 'gh issue create'; then
  ok "github: files with gh issue create"
else
  bad "github: files with gh issue create" "not found in: $BULLET"
fi
lacks "github: names no Linear MCP tool" "$BULLET" 'mcp__linear__'
for needle in '--body-file <path>' "--title '<title>'" "as \`'\\''\`" "--label '\"a,b\"'"; do
  if grep -qF -- "$needle" "$OUT/.concertino/ticket.md"; then
    ok "github: quoting rule holds $needle"
  else
    bad "github: quoting rule holds $needle" "not found in the definition"
  fi
done
lacks "github: no body on the command line" "$BULLET" '--body "'
if printf '%s' "$BULLET" | grep -qF 'ticket.filed'; then
  ok "github: emits ticket.filed (CON-190)"
else
  bad "github: emits ticket.filed (CON-190)" "not found in: $BULLET"
fi
rm -rf "$OUT"

# --- local fixture -------------------------------------------------------------
OUT="$(mktemp -d)"
CFG="$OUT/concertino.config.json"
node -e '
  const fs = require("fs");
  fs.writeFileSync(process.argv[2], JSON.stringify({
    harnesses: ["claude-code"],
    project: { name: "fixture-project", baseBranch: "main" },
    ticketProvider: { kind: "local", idExample: "CON-1", teamKey: "CON" },
    specProvider: { kind: "none" },
    worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
    gates: [{ name: "test", when: "always", command: "true" }],
  }, null, 2));
' _ "$CFG"
node "$ROOT/bin/concertino" sync --out="$OUT" --config="$CFG" > "$OUT/sync.txt" 2>&1
RC=$?
check "local: sync exits zero" "$RC" "0"
ORCH="$OUT/.claude/agents/concertino-orchestrator.md"
BULLET="$(extract_standalone_bullet "$ORCH")"
al_found "$BULLET" && ok "local: standalone bullet renders" || bad "local: standalone bullet renders" "empty extraction from $ORCH"
if grep -qF 'next-ticket-id.sh' "$OUT/.concertino/ticket.md"; then
  ok "local: names the id-allocator script"
else
  bad "local: names the id-allocator script" "not found in the definition"
fi
if printf '%s' "$BULLET" | grep -qF 'tickets/'; then
  ok "local: mentions the tickets/ path convention"
else
  bad "local: mentions the tickets/ path convention" "not found in: $BULLET"
fi
if grep -qF 'state: backlog' "$OUT/.concertino/ticket.md"; then
  ok "local: names the backlog frontmatter state"
else
  bad "local: names the backlog frontmatter state" "not found in the definition"
fi
lacks "local: does not name the unexecutable Linear MCP call" "$BULLET" 'mcp__linear__'
if grep -qF 'origin_kind: followup' "$OUT/.concertino/ticket.md" && grep -qF 'two frontmatter lines' "$OUT/.concertino/ticket.md"; then
  ok "local: frontmatter carries origin_kind: followup (CON-190)"
else
  bad "local: frontmatter carries origin_kind: followup (CON-190)" "not found in the definition"
fi
if printf '%s' "$BULLET" | grep -qF 'ticket.filed'; then
  ok "local: emits ticket.filed (CON-190)"
else
  bad "local: emits ticket.filed (CON-190)" "not found in: $BULLET"
fi
rm -rf "$OUT"

# --- ticketProvider.followUpLabel ---------------------------------------------
# A filed follow-up must be distinguishable from original scope on the board
# itself, not only by scanning description text for `origin_kind:`. When the
# project configures `ticketProvider.followUpLabel`, the ticket definition tells
# the filer to apply it at filing time. When unset, it gives no label
# instruction (asserted here by the absence of one, on top of the existing
# per-provider assertions above). The link to the origin is made either way.

render_with_label() {
  # $1 = provider kind, $2 = label ("" for none) -> prints the ticket definition
  local out cfg
  out="$(mktemp -d)"
  cfg="$out/concertino.config.json"
  node -e '
    const fs = require("fs");
    const [kind, label, dest] = process.argv.slice(2);
    const tp = { kind, idExample: "CON-1", teamKey: "CON" };
    if (label) tp.followUpLabel = label;
    fs.writeFileSync(dest, JSON.stringify({
      harnesses: ["claude-code"],
      project: { name: "fixture-project", baseBranch: "main" },
      ticketProvider: tp,
      specProvider: { kind: "none" },
      worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
      gates: [{ name: "test", when: "always", command: "true" }],
    }, null, 2));
  ' _ "$1" "$2" "$cfg"
  node "$ROOT/bin/concertino" sync --out="$out" --config="$cfg" > "$out/sync.txt" 2>&1 || { _al_unknown "sync failed: $(< "$out/sync.txt")"; rm -rf "$out"; return 2; }
  al_run awk '{ print }' "$out/.concertino/ticket.md"
  rm -rf "$out"
}

BULLET="$(render_with_label linear 'Follow-up')"
if printf '%s' "$BULLET" | grep -qF 'labels: [{"name": "Follow-up"}]'; then
  ok "label: linear names labels with the configured label"
else
  bad "label: linear names labels with the configured label" "not found in: $BULLET"
fi
if printf '%s' "$BULLET" | grep -qF 'origin_kind: followup'; then
  ok "label: linear still carries the origin_kind description fallback"
else
  bad "label: linear still carries the origin_kind description fallback" "not found in: $BULLET"
fi

if printf '%s' "$BULLET" | grep -qF 'isRelatedTo'; then
  ok "label: linear links the filed follow-up to its origin via isRelatedTo"
else
  bad "label: linear links the filed follow-up to its origin via isRelatedTo" "not found in: $BULLET"
fi

BULLET="$(render_with_label linear '')"
lacks "label: linear with no followUpLabel emits no label instruction" "$BULLET" 'labels:'

BULLET="$(render_with_label github 'Follow-up')"
if printf '%s' "$BULLET" | grep -qF -- "--label 'Follow-up'"; then
  ok "label: github names --label with the configured label"
else
  bad "label: github names --label with the configured label" "not found in: $BULLET"
fi

BULLET="$(render_with_label local 'Follow-up')"
if printf '%s' "$BULLET" | grep -qF 'labels: ["Follow-up"]'; then
  ok "label: local names frontmatter labels with the configured label"
else
  bad "label: local names frontmatter labels with the configured label" "not found in: $BULLET"
fi

BULLET="$(render_with_label local '')"
lacks "label: local with no followUpLabel emits no label instruction" "$BULLET" 'labels:'

echo "  ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
