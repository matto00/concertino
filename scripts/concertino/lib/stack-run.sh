#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/stack-run.sh (the next sync overwrites local edits)
# lib/stack-run.sh (CON-323): is a run a stack run? Source it; it defines
# functions only. Needs only jq.
#
# A run is a stack run only when its id is STACK-<n> AND its last run.start
# names members (`stack=`), so no ticket run can borrow the rules of a stack.

# stack_id <text>: is this the shape of a stack id?
stack_id() { [[ "$1" =~ ^[Ss][Tt][Aa][Cc][Kk]-[0-9]+$ ]]; }

# stack_run_members <main checkout> <ticket>
#   Prints the members (comma separated, bottom first) and returns 0 for a
#   stack run; returns 1 for anything else, and 2 when it cannot tell (a
#   STACK-<n> id whose log cannot be read). The single-ticket path refuses on
#   0 and on 2.
stack_run_members() {
  local root="$1" id log members
  stack_id "$2" || return 1
  [ -n "$root" ] || return 2
  id="$(printf '%s' "$2" | tr '[:lower:]' '[:upper:]')"
  log="${root}/.concertino/runs/${id}/events.jsonl"
  [ -e "$log" ] || return 1
  members="$(jq -R -s -r '
    split("\n") | map(select(length > 0) | try fromjson catch empty)
    | map(select(type == "object" and .kind == "run.start")) | last
    | .stack // empty' "$log" 2>/dev/null)" || return 2
  [ -n "$members" ] || return 1
  printf '%s\n' "$members"
}

# stack_run_refusal <ticket>: what the single-ticket merge path says.
stack_run_refusal() {
  printf '%s is a stack run: it is judged and merged only by check-stack-readiness.sh and merge-stack.sh, never as one pull request' "$1"
}
