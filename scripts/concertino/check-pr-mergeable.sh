#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/check-pr-mergeable.sh (the next sync overwrites local edits)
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
#   0b. The run's gate verdicts (CON-185), by check-gate-verdicts.sh: a
#      design-gate CONFIRM, an evaluator PASS and a final-gate CONFIRM with
#      reports, the last two for this HEAD. The run is found by BRANCH (the
#      last run.start of a log in the main checkout names it); a branch with
#      no recorded run gets a NOTE and goes on. FAIL lines exit 1; a stale
#      review exits 4 (run the named gate again, then call this script again),
#      or is only a NOTE with --update-base.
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
# yet (re-invoke; not a failure). Prints "STALE <role> ..." and exits 4 when
# the reviewed code moved after that role's verdict (CON-185): run the named gate
# again, then call again. Otherwise prints one "FAIL <reason>" line to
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
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/find-run.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/stack-run.sh" || { echo "FAIL lib/stack-run.sh is missing (run \`concertino sync\`)" >&2; exit 1; }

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

# CON-323: the branch of a stack run is refused before anything is asked of
# GitHub or pushed. A run that cannot be looked up is reported at step 0b.
STACK_COMMON="$(git -C "$WORKTREE_PATH" rev-parse --git-common-dir 2>/dev/null)"
case "$STACK_COMMON" in
  "") STACK_ROOT="" ;;
  /*) STACK_ROOT="$(cd "$(dirname "$STACK_COMMON")" 2>/dev/null && pwd)" ;;
  *)  STACK_ROOT="$(cd "$WORKTREE_PATH" && cd "$STACK_COMMON" 2>/dev/null && cd .. && pwd)" ;;
esac
if [[ "$BRANCH" =~ ^stack/(STACK-[0-9]+)/ ]]; then
  # A branch of this shape is only ever a stack's, whatever can be read.
  fail "$(stack_run_refusal "${BASH_REMATCH[1]}")"
fi
if [ -n "$STACK_ROOT" ]; then
  STACK_TICKET="$(find_run_by_branch "${STACK_ROOT}/.concertino/runs" "$BRANCH" "$WORKTREE_PATH" 2>/dev/null)" || STACK_TICKET=""
  if stack_run_members "$STACK_ROOT" "$STACK_TICKET" >/dev/null; then
    fail "$(stack_run_refusal "$STACK_TICKET")"
  fi
fi

# --- 0: reconcile a BEHIND branch once, before checking anything else ------
if [ "$UPDATE_BASE" -eq 1 ]; then
  RECONCILE_MSG="$(pr_update_base_once "$WORKTREE_PATH" "$BRANCH")"
else
  RECONCILE_MSG="$(pr_reconcile_behind_once "$WORKTREE_PATH" "$BRANCH")"
fi
if [ $? -ne 0 ]; then
  fail "$RECONCILE_MSG"
fi

# --- 0b: the run's gate verdicts (CON-185) ----------------------------------
# check-gate-verdicts.sh holds the rules. The run is found by the branch alone
# (this script has no ticket); a branch with no recorded run is not a delivery
# run, and that is said on stderr. With --update-base a stale review is only a
# note: the base update comes before the re-review, and the merge check
# follows. Exit 4 from here means the same as from check-merge-readiness.sh:
# run the named gate again on the current head, then call this script again.
GV_COMMON="$(git -C "$WORKTREE_PATH" rev-parse --git-common-dir 2>/dev/null)"
case "$GV_COMMON" in
  "") GV_ROOT="" ;;
  /*) GV_ROOT="$(cd "$(dirname "$GV_COMMON")" 2>/dev/null && pwd)" ;;
  *)  GV_ROOT="$(cd "$WORKTREE_PATH" && cd "$GV_COMMON" 2>/dev/null && cd .. && pwd)" ;;
esac
[ -n "$GV_ROOT" ] || fail "could not resolve main checkout to check the gate verdicts"
GV_TICKET="$(find_run_by_branch "${GV_ROOT}/.concertino/runs" "$BRANCH" "$WORKTREE_PATH")" || exit 1
if [ -z "$GV_TICKET" ]; then
  echo "NOTE no run is recorded for branch ${BRANCH}, so gate verdicts were not checked" >&2
else
  GV_PREFIX="$(node "${SCRIPT_DIR}/lib/merge-settings.cjs" archive-prefix "${GV_ROOT}/concertino.config.json" 2>&1)" \
    || fail "could not derive the planning-artifact prefix to check the gate verdicts: $(printf '%s' "$GV_PREFIX" | tr '\n' ' ' | cut -c1-150)"
  if ! pr_base_name "$WORKTREE_PATH" "$BRANCH"; then
    fail "$PR_BASE_MESSAGE"
  fi
  GV_BASE="-"
  if (cd "$WORKTREE_PATH" && git fetch origin "$PR_BASE_NAME" >/dev/null 2>&1); then
    GV_BASE="origin/${PR_BASE_NAME}"
  fi
  GV_ERR="$("${SCRIPT_DIR}/check-gate-verdicts.sh" "$WORKTREE_PATH" "$GV_TICKET" "$GV_PREFIX" "$(git -C "$WORKTREE_PATH" rev-parse HEAD)" "$GV_BASE" 2>&1 >/dev/null)"
  GV_RC=$?
  if [ "$GV_RC" -eq 4 ] && [ "$UPDATE_BASE" -eq 1 ]; then
    printf '%s\n' "$GV_ERR" | sed 's/^STALE /NOTE stale review, checked again at the merge: /' >&2
  elif [ "$GV_RC" -ne 0 ]; then
    [ -n "$GV_ERR" ] && printf '%s\n' "$GV_ERR" >&2
    [ "$GV_RC" -eq 1 ] || [ "$GV_RC" -eq 4 ] || echo "FAIL check-gate-verdicts.sh exited ${GV_RC}" >&2
    [ "$GV_RC" -eq 4 ] && exit 4
    exit 1
  else
    [ -n "$GV_ERR" ] && printf '%s\n' "$GV_ERR" >&2
  fi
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
  MERGE_RAW="$(cd "$WORKTREE_PATH" && gh_json pr view "$BRANCH" --json mergeable,mergeStateStatus,reviewDecision,headRefOid)"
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
