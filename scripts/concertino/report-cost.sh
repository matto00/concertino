#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/report-cost.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# report-cost.sh — Claude Code Stop + SessionEnd + SubagentStop hook body.
#
# Wired into `.claude/settings.json` by `concertino sync` while
# `costTracking.tokens` (default on) or `costTracking.enabled` (dollars,
# default off) is true (lib/cli/claude-settings.js). Records the usage in the
# firing hook's transcript as `run.cost` events through emit-event.sh. The
# parsing, attribution and counting live in lib/usage.cjs.
#
#   - `Stop` records a main session after each turn, so an inline delivery is
#     recorded without waiting for the session to close. `SessionEnd` catches
#     what is left.
#   - `SubagentStop` is the only signal for a sub-agent. A resumed sub-agent
#     fires it again for the same agent_id and the same, appended transcript,
#     so each firing subtracts what the ticket's ledger already holds.
#
# `cost_usd` is added only when the rendered `.concertino.env` says
# CONCERTINO_COST_USD=1; no line means no dollars.
#
# Best-effort telemetry: every exit path is 0 and nothing is printed, so a
# session is never failed or blocked by it.
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# The MAIN checkout, from the project Claude Code was started in (a sub-agent's
# worktree may be gone by the time it stops), falling back to the cwd. GIT_*
# is dropped so an inherited GIT_DIR cannot point somewhere else.
main_checkout() (
  unset -v $(compgen -v GIT_) 2>/dev/null || true
  cd "${CLAUDE_PROJECT_DIR:-$PWD}" 2>/dev/null || return 1
  common="$(git rev-parse --git-common-dir 2>/dev/null)" || return 1
  common="$(cd "$common" 2>/dev/null && pwd)" || return 1
  cd "$(dirname "$common")" 2>/dev/null && pwd
)
ROOT="$(main_checkout)" || exit 0
[ -d "${ROOT}/.concertino/runs" ] || exit 0

# Next to this script first, then the main checkout (a worktree's copy has no
# .concertino.env), the same two places emit-event.sh looks.
beside() {
  if [ -f "${SCRIPT_DIR}/$1" ]; then printf '%s' "${SCRIPT_DIR}/$1"
  else printf '%s' "${ROOT}/scripts/concertino/$1"; fi
}
ENV_FILE="$(beside .concertino.env)"
COST_USD="$(
  unset CONCERTINO_COST_USD
  [ -f "$ENV_FILE" ] && . "$ENV_FILE" >/dev/null 2>&1
  printf '%s' "${CONCERTINO_COST_USD:-}"
)"

node "${SCRIPT_DIR}/lib/usage.cjs" "$ROOT" "$(beside emit-event.sh)" "$(beside pricing-table.json)" "$COST_USD" >/dev/null 2>&1

exit 0
