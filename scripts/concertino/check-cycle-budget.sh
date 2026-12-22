#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/check-cycle-budget.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# check-cycle-budget.sh: is the execution budget of this run used up? (CON-221)
#
# Usage:
#   check-cycle-budget.sh <path to workflow-state.md>
#
# EXECUTION_CYCLES bounds evaluation cycles (EVAL_CYCLES: evaluator FAIL
# verdicts) and nothing else. EXECUTOR_RUNS counts every executor spawn or
# resume, is bounded by nothing, and is deliberately not read here; neither is
# the pre-CON-221 CYCLE field.
#
# Output (one line on stdout) and exit status:
#   OK eval_cycles=<n> limit=<m>          exit 0  rounds are left
#   EXHAUSTED eval_cycles=<n> limit=<m>   exit 3  n >= m
#   UNKNOWN <reason>                      exit 2  usage cannot be established
# UNKNOWN is not "rounds are left": the caller must not resume on it.
# ===========================================================================

unknown() { echo "UNKNOWN $1"; exit 2; }

[ "$#" -eq 1 ] || unknown "usage: check-cycle-budget.sh <workflow-state.md>"
STATE="$1"
[ -f "$STATE" ] && [ -r "$STATE" ] || unknown "cannot read the state file: $STATE"

# field <NAME>: print the value of the one "NAME: <non-negative integer>" line.
field() {
  local lines value
  lines="$(grep -E "^$1:" "$STATE")" || return 1
  [[ "$lines" != *$'\n'* ]] || return 1
  value="${lines#"$1":}"
  [[ "$value" =~ ^[[:space:]]*([0-9]{1,9})[[:space:]]*$ ]] || return 1
  echo "$((10#${BASH_REMATCH[1]}))"
}

USED="$(field EVAL_CYCLES)" || unknown "no single non-negative integer EVAL_CYCLES in $STATE"
LIMIT="$(field EXECUTION_CYCLES)" || unknown "no single non-negative integer EXECUTION_CYCLES in $STATE"

if [ "$USED" -ge "$LIMIT" ]; then
  echo "EXHAUSTED eval_cycles=$USED limit=$LIMIT"
  exit 3
fi
echo "OK eval_cycles=$USED limit=$LIMIT"
