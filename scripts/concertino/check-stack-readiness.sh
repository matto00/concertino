#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/check-stack-readiness.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# check-stack-readiness.sh (CON-323): the pre-merge gate of a PR stack, the
# counterpart of check-merge-readiness.sh for a STACK-<n> run.
#
#   check-stack-readiness.sh <STACK> [--audit]
#
# Run in the stack's worktree. --audit takes the auditor lease; the auditor and
# merge-stack.sh pass it, and the auditor's verdict releases it. In order:
#   1  this is the run's worktree and branch, at the built top
#   2  the fetched base is the commit below the bottom one (GitHub does not
#      check this)
#   3  GitHub's stack holds exactly the recorded PRs, in order, on the recorded
#      base; each open, not a draft, not from a fork, at the recorded head
#   4  CI: the lower PRs (agentMerge.stackLowerChecks when set), then the top
#      (ci.requiredChecks). A newer workflow run replaces an older run's checks
#      only as far as it ran them again. A run that concluded other than
#      success, skipped or neutral blocks, whatever its checks say, unless a
#      newer run did its work again (lib/ci-rollup.cjs has the rule)
#   5  every PR is CLEAN and mergeable with no outstanding review; UNKNOWN is
#      polled for a limited time
#   6  the gates (check-gate-verdicts.sh)
#   7  every member's latest offer still allows an agent to merge it and is
#      still the built commit; no member touches a protected path
#
# Prints `HEADS <sha>,<sha>,...` (bottom first) and `PASS`. Exit codes as
# check-merge-readiness.sh: 0, 1 failed, 3 CI pending (re-invoke), 4 stale
# review, 5 a human must merge, 6 the base moved. 1 wins over 5, 5 over 4.
# For a stack built --human, 7's reservations are NOTEs.
#
# All waiting shares one deadline (CONCERTINO_CI_WAIT_TIMEOUT_SEC, default 540).
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for _lib in stack-common ci-gate auditor-lease protected-paths; do
  # shellcheck disable=SC1090
  source "${SCRIPT_DIR}/lib/${_lib}.sh" || { echo "FAIL lib/${_lib}.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
done
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
USAGE="usage: check-stack-readiness.sh <STACK> [--audit]"

AUDIT=0
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || stack_die "$USAGE"
[ "$#" -eq 1 ] || { [ "$2" = --audit ] || stack_die "$USAGE"; AUDIT=1; }
stack_id "$1" || stack_die "$USAGE"

FAILED=0
STALE=0
PROTECTED_MATCH=0
fail() { echo "FAIL $*" >&2; FAILED=1; return 0; }

stack_init
stack_load "$1"
[ "$STATE" = open ] || stack_die "${STACK_ID} is ${STATE}, not an open stack"
WT="$(git rev-parse --show-toplevel 2>/dev/null)" || stack_die "not inside a git working tree"
stack_require_worktree "$WT"
# A review may have been repeated since `open`: tracked files only, so that what
# a test run or a spot check leaves behind does not stop the merge. A verdict
# given over such a leftover records `clean: false` (CON-352) and does not count,
# so this does not let an unclean review through.
changes="$(git -C "$WT" status --porcelain --untracked-files=no --ignore-submodules=none 2>&1)" \
  || stack_die "git status failed in the stack's worktree: ${WT}"
[ -z "$changes" ] \
  || stack_die "the stack's worktree has uncommitted changes, so what was reviewed there is not what would be merged: ${WT}"
for ((i = 0; i < M_N; i++)); do
  [ -n "${M_PR[$i]}" ] || stack_die "${M_TICKET[$i]} has no pull request yet: run stack.sh open ${STACK_ID}"
done
if [ "$AUDIT" -eq 1 ]; then
  lease_acquire "$ROOT" "$STACK_ID" "$WT" "check-stack-readiness.sh" || echo "note: could not record auditor lease (non-fatal)" >&2
fi
DEADLINE=$(($(date +%s) + $(ci_gate_seconds CONCERTINO_CI_WAIT_TIMEOUT_SEC 540 0)))

# --- 2: the base ----------------------------------------------------------------
stack_check_base "$WT"
rc=$?
if [ $rc -eq 6 ]; then
  printf '%s\n' "$STACK_BASE_MESSAGE" >&2
  exit 6
fi
[ $rc -eq 0 ] || stack_die "$STACK_BASE_MESSAGE"

# --- 3: GitHub holds what was built ---------------------------------------------
stack_compare_github || FAILED=1
below="$REC_BASE"
for ((i = 0; i < M_N; i++)); do
  [ "$(git -C "$WT" rev-list --parents -n 1 "${M_COMMIT[$i]}" 2>/dev/null)" = "${M_COMMIT[$i]} ${below}" ] \
    || fail "${M_TICKET[$i]}: the only parent of ${M_COMMIT[$i]} is not ${below}"
  below="${M_COMMIT[$i]}"
done
[ "$FAILED" -eq 0 ] || exit 1

# --- 4: CI, lower PRs first, then the top -----------------------------------------
for ((i = 0; i < M_N; i++)); do
  list=lower
  [ "$i" -eq $((M_N - 1)) ] && list=top
  ci_gate_wait "$WT" "${M_PR[$i]}" "${M_COMMIT[$i]}" "$list" "$DEADLINE" superseded
  rc=$?
  if [ $rc -eq 3 ]; then
    [ "$FAILED" -eq 0 ] || exit 1
    echo "PENDING PR #${M_PR[$i]} (${M_TICKET[$i]}): ${CI_GATE_MESSAGE}" >&2
    exit 3
  elif [ $rc -ne 0 ]; then
    fail "PR #${M_PR[$i]} (${M_TICKET[$i]}): ${CI_GATE_MESSAGE}"
  fi
done

# --- 5: every PR can be merged, as a single ticket's would have to ---------------
# UNKNOWN is GitHub still working it out: polled within one limit for all PRs,
# and never past the shared deadline.
interval="$(ci_gate_seconds CONCERTINO_MERGE_RECHECK_INTERVAL_SEC 10 1)"
stop=$(($(date +%s) + $(ci_gate_seconds CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC 90 0)))
[ "$stop" -le "$DEADLINE" ] || stop="$DEADLINE"
for ((i = 0; i < M_N; i++)); do
  while :; do
    if ! raw="$(cd "$WT" && gh_json pr view "${M_PR[$i]}" --json mergeable,mergeStateStatus,reviewDecision)"; then
      fail "could not query PR mergeability via gh for #${M_PR[$i]}: $(printf '%s' "$raw" | tr '\n' ' ' | cut -c1-200)"
      break
    fi
    stack_judge_state "$raw"
    rc=$?
    [ $rc -eq 0 ] && break
    if [ $rc -eq 2 ] && [ "$(date +%s)" -lt "$stop" ]; then
      sleep "$interval"
      continue
    fi
    fail "PR #${M_PR[$i]} (${M_TICKET[$i]}): ${STACK_STATE_MESSAGE}"
    break
  done
done

# --- 6: the gates -------------------------------------------------------------------
"${SCRIPT_DIR}/check-gate-verdicts.sh" "$WT" "$STACK_ID" "$ARCHIVE_PREFIX" "$TOP" "origin/${REC_BASE_BRANCH}" >/dev/null
rc=$?
case "$rc" in
  0) ;;
  1) FAILED=1 ;;
  4) STALE=1 ;;
  *) fail "check-gate-verdicts.sh exited ${rc}" ;;
esac

# --- 7: reservations and members that moved ----------------------------------------
HUMAN=false
{ [ "$REC_HUMAN" = true ] || [ "$RUN_HUMAN" = true ]; } && HUMAN=true
stack_check_offers "$HUMAN"
if [ "$HUMAN" != true ]; then
  protected_paths_load "$ROOT" "$REPO_ROOT"
  if [ "${#PROTECTED_PATTERNS[@]}" -gt 0 ]; then
    below="$REC_BASE"
    for ((i = 0; i < M_N; i++)); do
      protected_paths_match "$WT" "$below" "${M_COMMIT[$i]}" " (ticket ${M_TICKET[$i]})"
      below="${M_COMMIT[$i]}"
    done
  fi
fi

[ "$FAILED" -eq 0 ] || exit 1
[ "$PROTECTED_MATCH" -eq 0 ] || exit 5
[ "$STALE" -eq 0 ] || exit 4
[ "$HUMAN" = true ] && echo "NOTE a human merges this stack" >&2
echo "HEADS $(IFS=,; printf '%s' "${M_COMMIT[*]}")"
echo "PASS"
