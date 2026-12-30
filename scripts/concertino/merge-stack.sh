#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/merge-stack.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# merge-stack.sh (CON-323): the auditor's last step for a PR stack. It merges
# the whole stack in one request, or nothing.
#
#   merge-stack.sh <STACK> <head,head,...>
#
# The heads are the ones the auditor traced the criteria at, bottom first (the
# `HEADS` line of check-stack-readiness.sh). Run in the stack's worktree. The
# first step that fails ends the script, and no merge request has been sent:
# the run is not a human's; the heads are the record's; agentMerge.stacks is on
# and the method is squash; the permission grant; check-stack-readiness.sh
# --audit; then once more the base, GitHub's stack and every head, state and
# review, every ticket's offer and own final verdict, and the gates of the stack
# and its tickets; and last the base again, directly before
#   PUT repos/{owner}/{repo}/pulls/<top>/merge-async
#       { sha: <top head>, merge_method: squash, merge_action: direct_merge }
# and it polls that request. After a merge it compares each landed commit's
# tree with its audited head and records stack.landed per ticket. A second call
# after a merge sends nothing and reports it.
#
# What the request pins is the top head. A lower head that gains a commit makes
# GitHub refuse; one that moves back does not, and the base is not pinned at
# all. The last reads cover a lower head until the comparison and the base until
# the request; the comparison afterwards reports what slipped past (RACED).
#
# Stdout on success: MERGED ..., then RACED lines if any, then one
# `LANDED ticket= pr= commit= head=` per ticket. Exit codes: 0 merged (even when
# RACED), 1 failed, 3 pending (CI or the merge request; call again), 4 stale
# review, 5 a human must merge, 6 the base moved.
#
# Tunables (env): CONCERTINO_CI_WAIT_TIMEOUT_SEC (540), CONCERTINO_STACK_POLL_SEC
# (3), CONCERTINO_STACK_MERGE_MIN_WAIT_SEC (30: the least time the request is
# followed), CONCERTINO_MERGE_STATE_RETRIES (4), CONCERTINO_MERGE_STATE_WAIT_SEC (3).
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/stack-common.sh" || { echo "FAIL lib/stack-common.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
USAGE="usage: merge-stack.sh <STACK> <head,head,...> (40 lowercase hex each, bottom first)"

[ "$#" -eq 2 ] || stack_die "$USAGE"
stack_id "$1" || stack_die "$USAGE"
AUDITED="$2"
[[ "$AUDITED" =~ ^[0-9a-f]{40}(,[0-9a-f]{40})*$ ]] || stack_die "$USAGE"

stack_init
stack_load "$1"
{ [ "$REC_HUMAN" = false ] && [ "$RUN_HUMAN" = false ]; } \
  || stack_die "${STACK_ID} was built for a human: no script merges it"
[ "$AUDITED" = "$(IFS=,; printf '%s' "${M_COMMIT[*]}")" ] \
  || stack_die "the heads given are not the recorded heads of ${STACK_ID}; audit it again"
[ "$(node "${SCRIPT_DIR}/lib/merge-settings.cjs" stacks "$CONFIG" 2>/dev/null)" = true ] \
  || stack_die "stack merging is off: agentMerge.stacks is not true in concertino.config.json; a human merges this stack"
METHOD="$(node "${SCRIPT_DIR}/lib/merge-settings.cjs" method "$CONFIG" 2>&1)" || stack_die "$METHOD"
[ "$METHOD" = squash ] \
  || stack_die "stacks are merged with squash only; agentMerge.mergeMethod is ${METHOD}"
[ "$STATE" != abandoned ] || stack_die "${STACK_ID} was closed"
WT="$(git rev-parse --show-toplevel 2>/dev/null)" || stack_die "not inside a git working tree"
stack_require_worktree "$WT"
# The same rule as merge-pr.sh for which harnesses have no grant to check.
SKIP_PERMISSION=0
case "$RUN_HARNESS" in
  codex|opencode) [ -z "${CLAUDECODE:-}" ] && SKIP_PERMISSION=1 ;;
esac
if [ "$SKIP_PERMISSION" -eq 0 ]; then
  "${SCRIPT_DIR}/check-agent-merge-permission.sh" "$WT" --stack >/dev/null || exit 1
fi
for ((i = 0; i < M_N; i++)); do
  [ -n "${M_PR[$i]}" ] || stack_die "${M_TICKET[$i]} has no pull request yet: run stack.sh open ${STACK_ID}"
done

# already_merged: reports and ends the script if every PR is merged at its
# audited head. A part, or another head, is a failure that says what is on base.
already_merged() {
  stack_read_landing || stack_die "$STACK_LAND_MESSAGE"
  [ -z "$L_OTHER" ] || stack_die "merged at another head than audited, so it is on ${REC_BASE_BRANCH} now: ${L_OTHER}"
  [ -z "$L_AWAY" ] || stack_die "${L_AWAY}: run stack.sh landed ${STACK_ID}, then stack.sh close ${STACK_ID}"
  [ "$L_MERGED" -eq 0 ] && return 0
  [ "$L_MERGED" -eq "$M_N" ] || stack_die "only ${L_MERGED} of ${M_N} pull requests are merged: run stack.sh landed ${STACK_ID}"
  stack_report_landed
  exit 0
}
already_merged

DEADLINE=$(($(date +%s) + ${CONCERTINO_CI_WAIT_TIMEOUT_SEC:-540}))
READY_OUT="$("${SCRIPT_DIR}/check-stack-readiness.sh" "$STACK_ID" --audit)"
rc=$?
if [ $rc -ne 0 ]; then
  # "The base moved" may be this stack's own landing.
  [ $rc -eq 6 ] && already_merged
  exit "$rc"
fi
[ "$(printf '%s\n' "$READY_OUT" | sed -n 's/^HEADS //p')" = "$AUDITED" ] \
  || stack_die "the readiness check did not answer for the audited heads"

# --- the last reads; the request follows at once ------------------------------------
# require_base: exits 6 (or reports the landing) if the base moved.
require_base() {
  stack_check_base "$WT"
  local rc=$?
  if [ $rc -eq 6 ]; then
    already_merged
    printf '%s\n' "$STACK_BASE_MESSAGE" >&2
    exit 6
  fi
  [ $rc -eq 0 ] || stack_die "$STACK_BASE_MESSAGE"
}
TOP_PR="${M_PR[$((M_N - 1))]}"
ERRFILE="$(mktemp)" || stack_die "could not create a temporary file"
trap 'rm -f "$ERRFILE"' EXIT
require_base
# GitHub's stack, every head, and every PR's state and reviews once more.
stack_compare_github final || { already_merged; exit 1; }
# A ticket reserved, offered again or refused by its own final gate, and a gate
# of the stack or of a ticket that was refused, since the readiness check read
# them. Local reads. Exit codes as there: 1 wins over 5, 5 over 4.
FAILED=0; PROTECTED_MATCH=0; STALE=0
fail() { echo "FAIL $*" >&2; FAILED=1; return 0; }
stack_check_offers false
"${SCRIPT_DIR}/check-gate-verdicts.sh" "$WT" "$STACK_ID" "$ARCHIVE_PREFIX" "$TOP" "origin/${REC_BASE_BRANCH}" >/dev/null
case $? in
  0) ;;
  4) STALE=1 ;;
  *) fail "the gates of ${STACK_ID} do not hold any more (see above)" ;;
esac
[ "$FAILED" -eq 0 ] || exit 1
[ "$PROTECTED_MATCH" -eq 0 ] || exit 5
[ "$STALE" -eq 0 ] || exit 4
# The comparison takes several calls, so the base is checked again, LAST, as
# merge-pr.sh does: GitHub does not refuse a base that moved.
require_base
ANSWER="$(printf '{"merge_method":"squash","merge_action":"direct_merge","sha":"%s"}' "$TOP" \
  | (cd "$ROOT" && gh api -X PUT "repos/{owner}/{repo}/pulls/${TOP_PR}/merge-async" --input - 2>"$ERRFILE"))"
PUT_RC=$?
PUT_ERR="$(tr '\n' ' ' < "$ERRFILE" | cut -c1-200)"
rm -f "$ERRFILE"

answer() { printf '%s' "$ANSWER" | jq -r "$1" 2>/dev/null; }

# refused <reason>: GitHub did not merge. Nothing is recorded.
refused() {
  already_merged
  stack_check_base "$WT"
  local rc=$?
  if [ $rc -eq 6 ]; then
    printf '%s\n' "$STACK_BASE_MESSAGE" >&2
    echo "GitHub refused the merge: $1" >&2
    exit 6
  fi
  stack_die "GitHub refused the merge, nothing landed: $1"
}

STATUS="$(answer '.status // ""')"
case "$STATUS" in
  pending)
    # A 409 reports a request that was already pending: follow only our own.
    UUID="$(answer '.details.uuid // ""')"
    [ -n "$UUID" ] && [ "$(answer '.details.expected_head_sha // ""')" = "$TOP" ] \
      && [ "$(answer '.details.merge_method // ""')" = squash ] && [ "$(answer '.details.merge_action // ""')" = direct_merge ] \
      || stack_die "a merge request is pending that is not this one (or GitHub's answer lacks its details); not following it. It may still merge: check PR #${TOP_PR}"
    ;;
  merged) UUID="" ;;
  failed) refused "$(answer '.details.message // "no reason given"')" ;;
  *)
    already_merged
    stack_die "could not submit the merge via gh (exit ${PUT_RC}); it may have merged or still merge, check PR #${TOP_PR}: $(printf '%s %s' "$ANSWER" "$PUT_ERR" | tr '\n' ' ' | cut -c1-200)"
    ;;
esac

POLL="${CONCERTINO_STACK_POLL_SEC:-3}"
least=$(($(date +%s) + ${CONCERTINO_STACK_MERGE_MIN_WAIT_SEC:-30}))
[ "$least" -gt "$DEADLINE" ] && DEADLINE="$least"
while [ "$STATUS" = pending ]; do
  ANSWER="$(stack_api "repos/{owner}/{repo}/pulls/${TOP_PR}/merge-async/${UUID}")" || ANSWER=""
  case "$(answer '.status // ""')" in
    merged) STATUS=merged ;;
    failed) refused "$(answer '.details.message // "no reason given"')" ;;
  esac
  [ "$STATUS" = merged ] && break
  if [ "$(date +%s)" -ge "$DEADLINE" ]; then
    already_merged
    echo "PENDING the merge request ${UUID} is still pending; call merge-stack.sh again with the same arguments" >&2
    exit 3
  fi
  sleep "$POLL"
done

# GitHub says merged: report it only when every PR shows it.
RETRIES="${CONCERTINO_MERGE_STATE_RETRIES:-4}"
for ((try = 1; try <= RETRIES; try++)); do
  if stack_read_landing; then
    [ -z "$L_OTHER" ] || stack_die "merged at another head than audited, so it is on ${REC_BASE_BRANCH} now: ${L_OTHER}"
    [ -z "$L_AWAY" ] || stack_die "${L_AWAY}: run stack.sh landed ${STACK_ID}, then stack.sh close ${STACK_ID}"
    if [ "$L_MERGED" -eq "$M_N" ]; then
      stack_report_landed
      exit 0
    fi
  fi
  [ "$try" -lt "$RETRIES" ] && sleep "${CONCERTINO_MERGE_STATE_WAIT_SEC:-3}"
done
stack_die "GitHub reported the request as merged, but not every pull request is seen on ${REC_BASE_BRANCH} (${L_MERGED:-0} of ${M_N}); it may have merged, check by hand, then run stack.sh landed ${STACK_ID}${STACK_LAND_MESSAGE:+. ${STACK_LAND_MESSAGE}}"
