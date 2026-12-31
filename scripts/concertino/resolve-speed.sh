#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/resolve-speed.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# resolve-speed.sh — speed -> resolved budgets + per-role models
# + the two slow-only behavioral flags, as one JSON object on stdout.
#
# The runtime half of delivery-speed-presets (CON-22). `concertino sync`
# does the merge/defaulting work once, at sync time, in Node (see
# `withDefaults()` in bin/concertino) and bakes the result into a rendered
# `speeds.json` next to this script — this script does ONLY the final
# speed lookup against that already-defaulted data. It never
# re-implements defaulting itself, so it can never drift from what
# `concertino sync` actually rendered (see design.md's "Risks" section).
#
# Usage:   resolve-speed.sh [SPEED]
# Example: resolve-speed.sh fast
#
#   SPEED    optional; one of the names under speeds.json's "speeds" key
#            (fast/default/slow, or whatever a project has renamed/added).
#            Defaults to "default" when omitted or empty.
#
# Reads scripts/concertino/speeds.json (rendered by `concertino sync`
# alongside this script and .concertino.env — see copyAssets()/renderEnv()
# in bin/concertino):
#   {
#     "budgets":    { executionCycles, skepticDesignRounds, skepticFinalRounds, debugAttempts },
#     "speeds":     { "<name>": { budgets: {...partial...}, roleTiers: {...}, secondFinalGateSkeptic?, evaluatorCleanWorktree? } },
#     "modelTiers": { "claude-code": { cheap, standard, capable } },
#     "models":     { "claude-code": { <role>: "<explicit model>", ... } }   // sparse
#   }
#
# Prints one JSON object to stdout on success:
#   {"speed":"<name>","budgets":{...},"models":{...},
#    "secondFinalGateSkeptic":bool,"evaluatorCleanWorktree":bool}
#
# Exits non-zero with "FAIL <reason>" on stderr for an unrecognized speed
# name or missing modelTiers data — the orchestrator treats this
# as a BLOCKER (environmental), matching the existing "Server start"
# circuit-breaker shape; the launch plan screen treats it as "models
# unknown" (rendered, not fatal).
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SPEEDS_JSON="${SCRIPT_DIR}/speeds.json"

if [ ! -f "$SPEEDS_JSON" ]; then
  echo "FAIL ${SPEEDS_JSON} not found — run \`concertino sync\` in this project" >&2
  exit 1
fi
if ! command -v jq >/dev/null 2>&1; then
  echo "FAIL jq is required but not found on PATH" >&2
  exit 1
fi

SPEED="${1:-}"
[ -z "$SPEED" ] && SPEED="default"

SPEED_EXISTS="$(jq -e --arg s "$SPEED" '.speeds[$s] != null' "$SPEEDS_JSON" 2>/dev/null)"
if [ "$SPEED_EXISTS" != "true" ]; then
  KNOWN="$(jq -r '.speeds | keys | join(", ")' "$SPEEDS_JSON" 2>/dev/null)"
  echo "FAIL unknown speed \"${SPEED}\" — known speeds: ${KNOWN}" >&2
  exit 1
fi

TIERS_EXIST="$(jq -e '.modelTiers["claude-code"] != null' "$SPEEDS_JSON" 2>/dev/null)"
if [ "$TIERS_EXIST" != "true" ]; then
  echo "FAIL ${SPEEDS_JSON} has no modelTiers data for claude-code — run \`concertino sync\` in this project" >&2
  exit 1
fi

jq -c --arg speed "$SPEED" '
  .speeds[$speed] as $sp
  | .modelTiers["claude-code"] as $tiers
  | (.models["claude-code"] // {}) as $explicit
  | (.budgets // {}) as $baseBudgets
  | ($sp.budgets // {}) as $override
  | {
      speed: $speed,
      # Partial merge: any field the speed does not mention falls back to
      # the project'"'"'s top-level default, never a hardcoded number
      # (design.md Decision 2).
      budgets: ($baseBudgets + $override),
      # Explicit models["claude-code"].<role> always wins; otherwise resolve
      # the speed'"'"'s roleTiers entry (defaulting to "standard" if the speed
      # somehow omits a role) through modelTiers. This is resolveModel()'"'"'s
      # exact precedence (lib/config.js), applied at lookup time instead of
      # baked in at render time.
      models: (reduce ("orchestrator", "executor", "evaluator", "skeptic", "auditor") as $role
        ({}; . + { ($role): ($explicit[$role] // $tiers[($sp.roleTiers[$role] // "standard")]) })),
      secondFinalGateSkeptic: ($sp.secondFinalGateSkeptic // false),
      evaluatorCleanWorktree: ($sp.evaluatorCleanWorktree // false)
    }
' "$SPEEDS_JSON"
