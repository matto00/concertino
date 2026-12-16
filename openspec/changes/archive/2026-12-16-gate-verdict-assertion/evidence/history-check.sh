#!/usr/bin/env bash
# History check for CON-185 (design D4, D8). Read only: runs the REAL
# check-gate-verdicts.sh over every recorded run of the repos given, and writes
# nothing into them. No fetch; base is the local origin/main.
#
#   history-check.sh <path to check-gate-verdicts.sh> <repo main checkout>...
#
# A run is "delivered" when its last run.end says so and no run.start follows.
# It "had a merged PR" when a commit on local main or origin/main has a subject
# starting with the ticket id (gh is not called; delivered runs reach Phase 4
# only after the merge). The head judged is the auditor's recorded head, else the
# last evaluator head, else none (then the repo's HEAD stands in, so the missing
# gates are still named). One line per run:
#   repo|ticket|outcome|pre-CON-194|head-source|head|reasons
set -uo pipefail
GV="${1:?check-gate-verdicts.sh path}"; shift
for REPO in "$@"; do
  name="$(basename "$REPO")"
  for log in "$REPO"/.concertino/runs/*/events.jsonl; do
    [ -f "$log" ] || continue
    ticket="$(basename "$(dirname "$log")")"
    IFS='|' read -r delivered haspr nogate head hsrc < <(jq -R -s -r '
      (split("\n") | map(select(length > 0) | try fromjson catch empty)) as $e
      | ($e | map(.kind) | (length - 1 - (reverse | index("run.start") // length))) as $s
      | ($e | to_entries | map(select(.value.kind == "run.end")) | last) as $end
      | ($e | to_entries | map(select(.value.kind == "run.start")) | last) as $st
      | ($e[(($st.key // -1) + 1):]) as $cur
      | (($end != null and (($st == null) or $end.key > $st.key) and ($end.value.status == "delivered"))) as $del
      | ([$e[] | select(.kind == "pr")] | length > 0) as $pr
      | ([$cur[] | select(.kind == "verdict" and .role == "skeptic" and ((.gate // "") == ""))] | length > 0) as $ng
      | ([$e[] | select(.kind == "verdict" and .role == "auditor" and ((.head_sha // "") != ""))] | last | .head_sha // "") as $ah
      | ([$e[] | select(.kind == "verdict" and .role == "evaluator" and ((.head_sha // "") != ""))] | last | .head_sha // "") as $eh
      | "\($del)|\($pr)|\($ng)|\(if $ah != "" then $ah elif $eh != "" then $eh else "" end)|\(if $ah != "" then "auditor" elif $eh != "" then "evaluator" else "none" end)"
    ' "$log")
    if [ "$delivered" != true ]; then
      echo "$name|$ticket|NOT-DELIVERED|$nogate|$hsrc|$head|"; continue
    fi
    merged="$(git -C "$REPO" log -1 --format=%H main origin/main --grep="^${ticket} " 2>/dev/null)"
    if [ -z "$merged" ]; then
      echo "$name|$ticket|DELIVERED-NO-MERGE-COMMIT-FOUND|$nogate|$hsrc|$head|"; continue
    fi
    use="$head"; headin=yes
    if [ -z "$head" ] || ! git -C "$REPO" cat-file -e "${head}^{commit}" 2>/dev/null; then
      headin=no; use="$(git -C "$REPO" rev-parse HEAD)"
    fi
    err="$("$GV" "$REPO" "$ticket" openspec "$use" origin/main 2>&1 >/dev/null)"; rc=$?
    reasons="$(printf '%s' "$err" | tr '\n' ' ' | sed 's/  */ /g')"
    case "$rc:$headin" in
      0:yes) outcome=PASS ;;
      1:*)   outcome=REFUSED ;;
      4:yes) outcome=STALE ;;
      *:no)  if [ -z "$head" ]; then outcome=NO-HEAD-RECORDED; else outcome=HEAD-NOT-IN-REPO; fi ;;
      *)     outcome="EXIT-$rc" ;;
    esac
    echo "$name|$ticket|$outcome|$nogate|$hsrc|$head|exit=$rc $reasons"
  done
done
