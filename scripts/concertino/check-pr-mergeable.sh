#!/usr/bin/env bash
set -uo pipefail

# ===========================================================================
# check-pr-mergeable.sh: deterministic pre-present gate (CON-122, CON-207).
#
# Usage:
#   check-pr-mergeable.sh <WORKTREE_PATH> <BRANCH> [--update-base]
#
# --update-base (CON-236) is for the orchestrator on an agent-merge run. It
# judges step 0 by git ancestry instead of GitHub's BEHIND: when the head does
# not contain the current base, the base is merged into the branch and pushed
# (never a rebase or force-push), so CI runs on the new head. A conflict aborts
# the merge, pushes nothing, and fails for a human. Without the flag nothing
# changes. Any other argument is refused.
#
# Verifies a PR's LIVE state before the orchestrator tells a human it is ready
# to merge (the AGENT_MERGE=false path). The agent-merge path gets the same
# checks from check-merge-readiness.sh conditions 1-2. Without this an
# orchestrator can call a PR "clean" from shallow signals, and a PR with a merge
# conflict never gets its real CI jobs at all, so a mostly-green `gh pr checks`
# view proves nothing.
#
# Procedure:
#   0. Reconcile BEHIND once (lib/pr-reconcile.sh): merge the base and push,
#      never rebase or force-push. A real conflict aborts the merge and falls
#      through to the ordinary BEHIND failure. With --update-base this step
#      is judged by git ancestry (see above).
#   1. CI, by lib/ci-gate.sh (judged by lib/ci-rollup.cjs). A pass needs at
#      least one successful check on the commit being merged, every check in
#      `ci.requiredChecks` successful, and nothing failed, cancelled or
#      running. An empty list, no list, or a list for another commit is not a
#      pass; `ci.hasChecks: false` in the main checkout's concertino.config.json
#      is the one way to declare a repo without CI. Running checks are polled;
#      if the overall wait ends first the result is exit 3.
#   2. Mergeable state, polled only while UNKNOWN. CLEAN passes only after
#      lib/pr-reconcile.sh's pr_verify_head confirms local HEAD is the PR's
#      `headRefOid`. CONFLICTING, BEHIND, DIRTY, UNSTABLE and BLOCKED fail
#      naming the status (BLOCKED with REVIEW_REQUIRED names branch
#      protection); anything not listed fails closed.
#
# Prints "PASS" and exits 0 only when the PR is mergeable and CI is green.
# NOTE lines (for example "no CI was checked") go to stderr, so stdout stays
# exactly PASS. Prints "PENDING <text>" and exits 3 when there is no verdict
# yet (re-invoke; not a failure). Otherwise prints one "FAIL <reason>" line to
# stderr and exits 1. A `gh` call failing outright is worded "could not query
# ... via gh" so the caller can treat it as an environmental BLOCKER.
#
# Tunables (env):
#   CONCERTINO_CI_WAIT_TIMEOUT_SEC        (default 540 = 9m)
#   CONCERTINO_CI_REGISTER_TIMEOUT_SEC    (default 180: wait while nothing runs
#                                          and there is no verdict yet)
#   CONCERTINO_CI_POLL_INTERVAL_SEC       (default 20, at least 1)
#   CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC  (default 90 = 1.5m)
#   CONCERTINO_MERGE_RECHECK_INTERVAL_SEC (default 10)
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/pr-reconcile.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ci-gate.sh"

USAGE="usage: check-pr-mergeable.sh <WORKTREE_PATH> <BRANCH> [--update-base]"
UPDATE_BASE=0
POSITIONAL=()
for arg in "$@"; do
  case "$arg" in
    --update-base) UPDATE_BASE=1 ;;
    -*) echo "FAIL unknown argument: ${arg} (${USAGE})" >&2; exit 1 ;;
    *) POSITIONAL+=("$arg") ;;
  esac
done
if [ "${#POSITIONAL[@]}" -ne 2 ]; then
  echo "FAIL ${USAGE}" >&2
  exit 1
fi
WORKTREE_PATH="${POSITIONAL[0]}"
BRANCH="${POSITIONAL[1]}"

MERGE_RECHECK_TIMEOUT="${CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC:-90}"
MERGE_RECHECK_INTERVAL="${CONCERTINO_MERGE_RECHECK_INTERVAL_SEC:-10}"

if [ ! -d "$WORKTREE_PATH" ]; then
  echo "FAIL worktree dir missing: ${WORKTREE_PATH}" >&2
  exit 1
fi

fail() {
  echo "FAIL $*" >&2
  exit 1
}

# --- 0: reconcile a BEHIND branch once, before checking anything else ------
if [ "$UPDATE_BASE" -eq 1 ]; then
  RECONCILE_MSG="$(pr_update_base_once "$WORKTREE_PATH" "$BRANCH")"
else
  RECONCILE_MSG="$(pr_reconcile_behind_once "$WORKTREE_PATH" "$BRANCH")"
fi
if [ $? -ne 0 ]; then
  fail "$RECONCILE_MSG"
fi

# --- 1: CI green, polled to a terminal state --------------------------------
# lib/ci-gate.sh judges the checks (see there for the states and settings).
ci_gate_wait "$WORKTREE_PATH" "$BRANCH"
CI_RC=$?
if [ "$CI_RC" -eq 3 ]; then
  echo "PENDING ${CI_GATE_MESSAGE}" >&2
  exit 3
elif [ "$CI_RC" -ne 0 ]; then
  fail "${CI_GATE_MESSAGE}"
fi

# --- 2: mergeable, polled only on the transient UNKNOWN state --------------
merge_elapsed=0
while :; do
  MERGE_RAW="$(cd "$WORKTREE_PATH" && gh pr view "$BRANCH" --json mergeable,mergeStateStatus,reviewDecision,headRefOid 2>&1)"
  if [ $? -ne 0 ]; then
    fail "could not query PR mergeability via gh: $(printf '%s' "$MERGE_RAW" | tr '\n' ' ' | cut -c1-200)"
  fi
  MERGEABLE="$(printf '%s' "$MERGE_RAW" | jq -r '.mergeable // "UNKNOWN"' 2>/dev/null)"
  MERGE_STATUS="$(printf '%s' "$MERGE_RAW" | jq -r '.mergeStateStatus // "UNKNOWN"' 2>/dev/null)"
  REVIEW_DECISION="$(printf '%s' "$MERGE_RAW" | jq -r '.reviewDecision // ""' 2>/dev/null)"
  HEAD_REF_OID="$(printf '%s' "$MERGE_RAW" | jq -r '.headRefOid // ""' 2>/dev/null)"
  [ -z "$MERGEABLE" ] && MERGEABLE="UNKNOWN"
  [ -z "$MERGE_STATUS" ] && MERGE_STATUS="UNKNOWN"

  # `mergeable` (CONFLICTING/MERGEABLE/UNKNOWN) is GitHub's independent
  # yes/no merge-ref-computability signal — checked explicitly (CON-122
  # cycle 2, finding 5) rather than relying on mergeStateStatus alone, since
  # a real conflict is exactly what CONFLICTING means and is the precise
  # HEL-412/HEL-703 incident shape (a merge ref GitHub could not compute).
  if [ "$MERGEABLE" = "CONFLICTING" ]; then
    fail "not mergeable: CONFLICTING"
  fi

  case "$MERGE_STATUS" in
    CLEAN)
      # CON-122 cycle 3, finding 4: without this, a `gh pr view` right after
      # THIS SCRIPT'S OWN reconcile push (condition 0 above) can return a
      # mergeability read GitHub computed for the PRE-push head — a stale
      # "CLEAN" for a commit whose CI never actually ran. Verify the head
      # being judged is really the head that would be merged (shared with
      # check-merge-readiness.sh's own condition 2b via
      # lib/pr-reconcile.sh's pr_verify_head) before trusting CLEAN.
      if ! VERIFIED_HEAD="$(pr_verify_head "$WORKTREE_PATH" "$BRANCH" "$HEAD_REF_OID")"; then
        LOCAL_HEAD="$(cd "$WORKTREE_PATH" && git rev-parse HEAD 2>/dev/null)"
        fail "local HEAD (${LOCAL_HEAD:-unknown}) does not match the pull request's head (${HEAD_REF_OID:-unresolvable}) — refusing to trust a mergeable read for a state that is not the one being merged"
      fi
      echo "PASS"
      exit 0
      ;;
    BEHIND|DIRTY|UNSTABLE)
      fail "not mergeable: ${MERGE_STATUS}"
      ;;
    BLOCKED)
      if [ "$REVIEW_DECISION" = "REVIEW_REQUIRED" ]; then
        fail "branch protection requires human review"
      else
        fail "not mergeable: BLOCKED"
      fi
      ;;
    UNKNOWN)
      if [ "$merge_elapsed" -ge "$MERGE_RECHECK_TIMEOUT" ]; then
        fail "mergeability not yet determined: UNKNOWN (timed out after ${MERGE_RECHECK_TIMEOUT}s)"
      fi
      sleep "$MERGE_RECHECK_INTERVAL"
      merge_elapsed=$((merge_elapsed + MERGE_RECHECK_INTERVAL))
      ;;
    *)
      fail "mergeability not yet determined: ${MERGE_STATUS}"
      ;;
  esac
done
