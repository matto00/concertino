#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/find-run.sh (the next sync overwrites local edits)
# lib/find-run.sh — which recorded run belongs to a branch (CON-185).
#
# find_run_by_branch <runs-dir> <branch> <worktree>
#
# For a caller that has a branch and no ticket id. Prints the ticket folder of
# every run whose log's LAST run.start names <branch>; with several, the one
# whose worktree is <worktree> (resolved paths), else the newest. Prints
# nothing when no run is recorded for the branch. Needs only jq, so a broken
# node cannot change the answer. Returns 1, with a FAIL line on stderr, when a
# log that names the branch cannot be read.
find_run_by_branch() {
  local runs="$1" branch="$2" out wt here="" log name t rwt best="" best_t=-1 best_here="" mine=0
  here="$(cd "$3" 2>/dev/null && pwd -P)" || here="$3"
  for log in "$runs"/*/events.jsonl; do
    [ -f "$log" ] || continue
    name="$(basename "$(dirname "$log")")"
    if ! out="$(jq -R -s -r --arg b "$branch" '
      split("\n") | map(select(length > 0) | try fromjson catch empty)
      | map(select(type == "object" and .kind == "run.start")) | last
      | select(. != null and .branch == $b) | [(.t // 0 | tostring), (.worktree // "")] | @tsv' "$log" 2>/dev/null)"; then
      # A log jq cannot read that mentions the branch may be this run's: refuse.
      # One that never mentions it is another ticket's and does not matter here.
      if grep -qF -- "$branch" "$log" 2>/dev/null; then
        echo "FAIL could not read the event log ${log} (jq failed), and it names branch ${branch}" >&2
        return 1
      fi
      continue
    fi
    IFS=$'\t' read -r t rwt <<< "$out"
    [ -n "${t:-}" ] || continue
    wt="$(cd "$rwt" 2>/dev/null && pwd -P)" || wt="$rwt"
    mine=0; [ -n "$rwt" ] && [ "$wt" = "$here" ] && mine=1
    # A run of this worktree beats any other; among equals the newest wins.
    if [ -z "$best" ] || [ "$mine" -gt "$best_here" ] || { [ "$mine" -eq "$best_here" ] && [ "${t%.*}" -gt "$best_t" ]; }; then
      best="$name"; best_t="${t%.*}"; best_here="$mine"
    fi
  done
  [ -n "$best" ] && printf '%s\n' "$best"
  return 0
}
