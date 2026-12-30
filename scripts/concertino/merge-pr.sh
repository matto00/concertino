#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/merge-pr.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# merge-pr.sh: the auditor's last step. It runs every readiness check, checks
# once more that the head contains the current base, and merges (CON-236,
# CON-231).
#
# Usage:
#   merge-pr.sh <TICKET_ID> <AUDITED_HEAD>
#
# AUDITED_HEAD is the full 40-character SHA the auditor traced the criteria at.
# Nothing else is accepted: no flag, no repo, no PR number. Everything else is
# read from the run's own record and the main checkout's config, and the script
# refuses to run anywhere but that run's worktree, on that run's branch.
#
# Steps. The first one that fails ends the script, and no merge command has run:
#   1  this is the run's own worktree and branch
#   2  the permission grant (check-agent-merge-permission.sh)
#   3  the PR is open, for this branch, not a draft, not from a fork
#   4  check-merge-readiness.sh, its output and exit code passed through
#   5  local HEAD is AUDITED_HEAD
#   6  fetch the base; the head must contain it
#   7  gh pr merge <number> --<method> --match-head-commit <AUDITED_HEAD>
# Nothing runs between 6 and 7. Never --auto, --admin or --delete-branch.
#
# After the merge it asks GitHub what happened, because gh can fail after a
# merge went through and can succeed without merging (a merge queue). It then
# compares what landed with AUDITED_HEAD. A second call after a merge finds the
# PR merged at AUDITED_HEAD, runs no merge command and reports it.
#
# One race stays: GitHub pins the head but not the base, so another merge can
# land between step 6 and step 7. The script finds that out afterwards and says
# so (RACED). Only a merge queue closes it.
#
# Stdout on success: MERGED pr=<n> commit=<sha> head=<sha> base=<sha> method=<m>
# and, if the base moved, RACED lines or RACE-CHECK unknown. Exit codes: 0
# merged (even when RACED), 1 failed, 3 CI pending (re-invoke), 4 stale review,
# 5 protected path, 6 the head lacks the base. A reason that begins "could not
# query ... via gh" or "could not fetch" is environmental.
#
# Tunables (env): CONCERTINO_MERGE_STATE_RETRIES (default 4) and
# CONCERTINO_MERGE_STATE_WAIT_SEC (default 3) bound the reads of the PR state
# after the merge command; the readiness script has its own.
# ===========================================================================

# gh must talk to the repo this checkout belongs to, not one the environment names.
unset GH_REPO GH_HOST

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/pr-reconcile.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/stack-run.sh" || { echo "FAIL lib/stack-run.sh is missing (run \`concertino sync\`)" >&2; exit 1; }

USAGE="usage: merge-pr.sh <TICKET_ID> <AUDITED_HEAD (40 lowercase hex)>"

die() {
  echo "FAIL $*" >&2
  exit 1
}

# --- arguments: exactly two, both checked before anything else ---------------
if [ "$#" -ne 2 ]; then
  die "${USAGE}"
fi
TICKET_ID="$1"
AUDITED_HEAD="$2"
if ! [[ "$TICKET_ID" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; then
  die "invalid TICKET_ID: ${TICKET_ID}"
fi
if ! [[ "$AUDITED_HEAD" =~ ^[0-9a-f]{40}$ ]]; then
  die "AUDITED_HEAD must be the full 40-character lowercase SHA, got: ${AUDITED_HEAD}"
fi

# --- repo root, from the current directory -------------------------------------
common="$(git rev-parse --git-common-dir 2>/dev/null)" || die "not inside a git repository"
case "$common" in
  /*) ;;
   *) common="$(cd "$common" 2>/dev/null && pwd)" || die "could not resolve the git directory" ;;
esac
ROOT="$(cd "$(dirname "$common")" 2>/dev/null && pwd)" || die "could not resolve the main checkout"

# CON-323: a stack run has no pull request of its own to merge. One opened on
# its work branch would land every ticket as one commit.
stack_run_members "$ROOT" "$TICKET_ID" >/dev/null
[ $? -eq 1 ] || die "$(stack_run_refusal "$TICKET_ID")"

# --- the run's record: worktree, branch, harness -------------------------------
LOG="${ROOT}/.concertino/runs/${TICKET_ID}/events.jsonl"
[ -f "$LOG" ] || die "no event log for ${TICKET_ID} at ${LOG}"
RUN_START="$(jq -R -s -r '
  split("\n") | map(select(length > 0) | try fromjson catch empty)
  | map(select(.kind == "run.start")) | last
  | if . == null then empty else [(.worktree // ""), (.branch // ""), (.harness // "")] | @tsv end
' "$LOG" 2>/dev/null)"
[ -n "$RUN_START" ] || die "no run.start event for ${TICKET_ID}: cannot tell which worktree and branch are this run's"
IFS=$'\t' read -r RUN_WORKTREE BRANCH HARNESS <<< "$RUN_START"
[ -n "$RUN_WORKTREE" ] && [ -n "$BRANCH" ] || die "the run.start event for ${TICKET_ID} has no worktree or branch"

# --- what the main checkout's config says -------------------------------------
CONFIG="${ROOT}/concertino.config.json"
[ -f "$CONFIG" ] || die "no concertino.config.json in the main checkout (${ROOT})"
ARCHIVE_PREFIX="$(node "${SCRIPT_DIR}/lib/merge-settings.cjs" archive-prefix "$CONFIG" 2>&1)" \
  || die "could not derive the planning-artifact prefix: ${ARCHIVE_PREFIX}"
[ -n "$ARCHIVE_PREFIX" ] || die "the planning-artifact prefix is empty"
METHOD="$(node "${SCRIPT_DIR}/lib/merge-settings.cjs" method "$CONFIG" 2>&1)" \
  || die "${METHOD}"
case "$METHOD" in squash|merge|rebase) ;; *) die "unsupported merge method: ${METHOD}" ;; esac

# --- 1: this is the run's own worktree and branch ------------------------------
TOP="$(git rev-parse --show-toplevel 2>/dev/null)" || die "not inside a git working tree"
TOP_PHYS="$(cd "$TOP" 2>/dev/null && pwd -P)" || die "could not resolve the current worktree"
RUN_PHYS="$(cd "$RUN_WORKTREE" 2>/dev/null && pwd -P)" || die "the run's worktree is missing: ${RUN_WORKTREE}"
if [ "$TOP_PHYS" != "$RUN_PHYS" ]; then
  die "not run ${TICKET_ID}'s worktree: this is ${TOP_PHYS}, the run's is ${RUN_PHYS}"
fi
CURRENT_BRANCH="$(git symbolic-ref --short -q HEAD 2>/dev/null)" || die "HEAD is detached; expected branch ${BRANCH}"
if [ "$CURRENT_BRANCH" != "$BRANCH" ]; then
  die "worktree is on branch ${CURRENT_BRANCH}, the run's branch is ${BRANCH}"
fi
WORKTREE="$TOP"

# --- 2: the permission grant ---------------------------------------------------
# Skipped only for a run recorded as codex or opencode that is not inside Claude
# Code (the same presence test setup-worktree.sh uses). A missing or `unknown`
# harness, and a `codex` run inside Claude Code, are checked.
SKIP_PERMISSION=0
case "$HARNESS" in
  codex|opencode) [ -z "${CLAUDECODE:-}" ] && SKIP_PERMISSION=1 ;;
esac
if [ "$SKIP_PERMISSION" -eq 0 ]; then
  "${SCRIPT_DIR}/check-agent-merge-permission.sh" "$WORKTREE" >/dev/null || exit 1
fi

# --- 3: the pull request -------------------------------------------------------
# Prints gh's answer, or its error text when gh fails (then returns non-zero).
pr_json() { # <ref> <fields>
  local raw rc
  raw="$(gh_json pr view "$1" --json "$2")"
  rc=$?
  printf '%s' "$raw" | tr '\n' ' '
  return "$rc"
}

PR_RAW="$(pr_json "$BRANCH" number,state,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,mergeCommit)" \
  || die "could not query the pull request via gh: $(printf '%s' "$PR_RAW" | cut -c1-200)"
PR_NUMBER="$(printf '%s' "$PR_RAW" | jq -r '.number // ""' 2>/dev/null)"
PR_STATE="$(printf '%s' "$PR_RAW" | jq -r '.state // ""' 2>/dev/null)"
PR_HEAD="$(printf '%s' "$PR_RAW" | jq -r '.headRefOid // ""' 2>/dev/null)"
PR_HEAD_NAME="$(printf '%s' "$PR_RAW" | jq -r '.headRefName // ""' 2>/dev/null)"
PR_BASE="$(printf '%s' "$PR_RAW" | jq -r '.baseRefName // ""' 2>/dev/null)"
# No default for these two: a missing field must refuse, not read as "fine".
PR_FORK="$(printf '%s' "$PR_RAW" | jq -r '.isCrossRepository' 2>/dev/null)"
PR_DRAFT="$(printf '%s' "$PR_RAW" | jq -r '.isDraft' 2>/dev/null)"
[[ "$PR_NUMBER" =~ ^[0-9]+$ ]] || die "the pull request for ${BRANCH} has no number in gh's answer"
[ "$PR_HEAD_NAME" = "$BRANCH" ] || die "the pull request found is for branch '${PR_HEAD_NAME}', not this run's '${BRANCH}'"
[ -n "$PR_BASE" ] || die "no base branch name for the pull request; not guessing one"

# What landed, against what was tested; sets the report. Never fails the script:
# the merge happened, and a merge must not be reported as not merged.
# <landed> may be empty (then the race check is unknown).
report_merged() {
  local landed="$1" checked_base="$2" out landed_tree head_tree others shown count

  git fetch --no-tags origin "+refs/heads/${PR_BASE}:refs/remotes/origin/${PR_BASE}" >/dev/null 2>&1 \
    || git fetch --no-tags origin "+refs/heads/${PR_BASE}:refs/remotes/origin/${PR_BASE}" >/dev/null 2>&1
  FETCHED=$?

  if [ -z "$checked_base" ] && [ -n "$landed" ] && git cat-file -e "${landed}^{commit}" 2>/dev/null; then
    # A second call: the base that was checked is where the PR branched off the
    # base the merge landed on.
    if [ "$METHOD" = "rebase" ]; then
      checked_base="$(git merge-base "$landed" "$AUDITED_HEAD" 2>/dev/null)"
    else
      checked_base="$(git merge-base "${landed}^1" "$AUDITED_HEAD" 2>/dev/null)"
    fi
  fi

  echo "MERGED pr=${PR_NUMBER} commit=${landed:-unknown} head=${AUDITED_HEAD} base=${checked_base:-unknown} method=${METHOD}"

  if [ -z "$landed" ]; then
    echo "RACE-CHECK unknown: GitHub gave no merge commit"
    return 0
  fi
  if ! git cat-file -e "${landed}^{commit}" 2>/dev/null; then
    echo "RACE-CHECK unknown: the merge commit ${landed} is not in this repository (fetch of origin/${PR_BASE} exit ${FETCHED})"
    return 0
  fi
  landed_tree="$(git rev-parse "${landed}^{tree}" 2>/dev/null)"
  head_tree="$(git rev-parse "${AUDITED_HEAD}^{tree}" 2>/dev/null)"
  if [ -z "$landed_tree" ] || [ -z "$head_tree" ]; then
    echo "RACE-CHECK unknown: could not read the trees of the merge commit and the audited head"
    return 0
  fi
  if [ "$landed_tree" = "$head_tree" ]; then
    return 0
  fi

  echo "RACED base moved between the last check and the merge; landed on commits CI never tested with this change:"
  if [ -z "$checked_base" ]; then
    echo "(the checked base is unknown, so the other commits cannot be listed)"
    return 0
  fi
  if [ "$METHOD" = "rebase" ]; then
    # The PR's own commits are replayed with new ids; drop the ones whose patch
    # matches a commit of the audited head.
    others="$(git log --cherry-pick --right-only --format='%H %s' "${AUDITED_HEAD}...${landed}" 2>/dev/null)"
  else
    others="$(git log --format='%H %s' "${checked_base}..${landed}^1" 2>/dev/null)"
  fi
  if [ -z "$others" ]; then
    echo "(no other commit was found, but the landed tree differs from the audited head's)"
    return 0
  fi
  count="$(printf '%s\n' "$others" | wc -l | tr -d ' ')"
  shown="$(printf '%s\n' "$others" | head -n 10)"
  printf '%s\n' "$shown"
  [ "$count" -gt 10 ] && echo "... and $((count - 10)) more"
  return 0
}

# The ONLY way this script reports a merge and the ONLY `exit 0` below. It takes
# gh's answer for the PR (state, mergeCommit, headRefOid) and first checks that
# what merged is the audited head: a different or missing head is exit 1 with
# no MERGED or RACED line, whatever path got here.
finish_merged() { # <gh answer JSON> <checked base sha or empty>
  local raw="$1" checked_base="$2" head landed
  head="$(printf '%s' "$raw" | jq -r '.headRefOid // ""' 2>/dev/null)"
  if [ -z "$head" ] || [ "$head" != "$AUDITED_HEAD" ]; then
    die "the pull request is already merged at ${head:-an unknown head}, not at the audited head ${AUDITED_HEAD}"
  fi
  landed="$(printf '%s' "$raw" | jq -r '.mergeCommit.oid // ""' 2>/dev/null)"
  report_merged "$landed" "$checked_base"
  exit 0
}

case "$PR_STATE" in
  MERGED)
    # A second call after the merge went through: report it, run nothing.
    finish_merged "$PR_RAW" ""
    ;;
  OPEN) ;;
  *) die "the pull request is ${PR_STATE:-in an unknown state}, not open" ;;
esac
[ "$PR_FORK" != "true" ] || die "the pull request comes from another repository; not merging it"
[ "$PR_FORK" = "false" ] || die "isCrossRepository is missing from gh's answer; not merging a pull request whose origin is unknown"
[ "$PR_DRAFT" != "true" ] || die "the pull request is a draft"
[ "$PR_DRAFT" = "false" ] || die "isDraft is missing from gh's answer; not merging a pull request whose draft state is unknown"

# --- 4: every readiness condition ----------------------------------------------
# Its lines and its exit code pass through unchanged.
"${SCRIPT_DIR}/check-merge-readiness.sh" "$WORKTREE" "$BRANCH" "$TICKET_ID" "$ARCHIVE_PREFIX"
READY_RC=$?
if [ "$READY_RC" -ne 0 ]; then
  exit "$READY_RC"
fi

# --- 5: the head is the one that was audited -----------------------------------
LOCAL_HEAD="$(git rev-parse HEAD 2>/dev/null)" || die "could not read HEAD"
if [ "$LOCAL_HEAD" != "$AUDITED_HEAD" ]; then
  die "the branch head moved since the audit: HEAD is ${LOCAL_HEAD}, the audited head is ${AUDITED_HEAD}"
fi

# --- 6: the last check: fetch, and the head must contain the base ---------------
# The readiness wait can take many minutes, and the PR may have been pointed at
# another base meanwhile. Read the base name again; a change or a failed read
# refuses (the name is never guessed).
BASE_RAW="$(pr_json "$PR_NUMBER" baseRefName)" \
  || die "could not query the pull request's base branch via gh again before the last check: $(printf '%s' "$BASE_RAW" | cut -c1-200)"
BASE_NOW="$(printf '%s' "$BASE_RAW" | jq -r '.baseRefName // ""' 2>/dev/null)"
[ -n "$BASE_NOW" ] || die "no base branch name in gh's answer when read again before the last check; not guessing one"
if [ "$BASE_NOW" != "$PR_BASE" ]; then
  die "the pull request's base branch changed from ${PR_BASE} to ${BASE_NOW} during the checks; run the audit again"
fi
pr_base_contained "$WORKTREE" "$PR_BASE" "$AUDITED_HEAD"
CONTAIN_RC=$?
if [ "$CONTAIN_RC" -eq 6 ]; then
  # The missing commits may be this PR's own landing (someone else merged it
  # while the checks ran): read the state once more before refusing.
  LAST_RAW="$(pr_json "$PR_NUMBER" state,mergeCommit,headRefOid)" || LAST_RAW=""
  LAST_STATE="$(printf '%s' "$LAST_RAW" | jq -r '.state // ""' 2>/dev/null)"
  if [ "$LAST_STATE" = "MERGED" ]; then
    finish_merged "$LAST_RAW" ""
  fi
  printf '%s\n' "$PR_BASE_MESSAGE" >&2
  exit 6
elif [ "$CONTAIN_RC" -ne 0 ]; then
  die "$PR_BASE_MESSAGE"
fi

# --- 7: merge, pinned to the audited head. Nothing sits between 6 and here ------
MERGE_OUT="$(gh pr merge "$PR_NUMBER" "--${METHOD}" --match-head-commit "$AUDITED_HEAD" 2>&1)"
MERGE_RC=$?
CHECKED_BASE="$PR_BASE_SHA"

# --- what happened: GitHub's state decides, not the command's exit code ----------
RETRIES="${CONCERTINO_MERGE_STATE_RETRIES:-4}"
WAIT="${CONCERTINO_MERGE_STATE_WAIT_SEC:-3}"
STATE=""
i=0
while [ "$i" -lt "$RETRIES" ]; do
  i=$((i + 1))
  # Only the last read counts: a failed read must not leave an older answer.
  STATE=""
  AFTER_RAW="$(pr_json "$PR_NUMBER" state,mergeCommit,headRefOid)" || AFTER_RAW=""
  if [ -n "$AFTER_RAW" ]; then
    STATE="$(printf '%s' "$AFTER_RAW" | jq -r '.state // ""' 2>/dev/null)"
    case "$STATE" in MERGED|CLOSED) break ;; esac
  fi
  [ "$i" -lt "$RETRIES" ] && sleep "$WAIT"
done

case "$STATE" in
  MERGED)
    finish_merged "$AFTER_RAW" "$CHECKED_BASE"
    ;;
  CLOSED)
    die "the pull request is CLOSED after the merge command (gh exit ${MERGE_RC}): $(printf '%s' "$MERGE_OUT" | tr '\n' ' ' | cut -c1-200)"
    ;;
  OPEN)
    if [ "$MERGE_RC" -eq 0 ]; then
      die "gh pr merge returned success but the pull request is still OPEN, so it is not merged now. It may sit in a merge queue and can still merge later; check by hand"
    fi
    pr_base_contained "$WORKTREE" "$PR_BASE" "$AUDITED_HEAD"
    CONTAIN_RC=$?
    if [ "$CONTAIN_RC" -eq 6 ]; then
      # The base commits that are missing may be this PR's own landing (the
      # command can fail after the merge went through). Read the state once
      # more, AFTER the fetch above, and only call it BASE-MOVED when the PR is
      # confirmed open and no missing commit has the audited head's tree.
      AGAIN_RAW="$(pr_json "$PR_NUMBER" state,mergeCommit,headRefOid)" || AGAIN_RAW=""
      AGAIN_STATE="$(printf '%s' "$AGAIN_RAW" | jq -r '.state // ""' 2>/dev/null)"
      case "$AGAIN_STATE" in
        MERGED)
          finish_merged "$AGAIN_RAW" "$CHECKED_BASE"
          ;;
        OPEN) ;;
        *) die "gh pr merge failed and the pull request's state could not be confirmed afterwards; it may have merged, check by hand" ;;
      esac
      HEAD_TREE="$(git rev-parse "${AUDITED_HEAD}^{tree}" 2>/dev/null)"
      for c in $(git rev-list --max-count=50 "${AUDITED_HEAD}..refs/remotes/origin/${PR_BASE}" 2>/dev/null); do
        if [ -n "$HEAD_TREE" ] && [ "$(git rev-parse "${c}^{tree}" 2>/dev/null)" = "$HEAD_TREE" ]; then
          die "gh pr merge failed, and a commit on ${PR_BASE} has exactly the audited head's content, so the pull request may have merged; check by hand"
        fi
      done
      printf '%s\n' "$PR_BASE_MESSAGE" >&2
      echo "gh pr merge was run and failed; check that none of these commits is this pull request's own" >&2
      exit 6
    fi
    die "gh pr merge failed and the pull request is still open: $(printf '%s' "$MERGE_OUT" | tr '\n' ' ' | cut -c1-200)"
    ;;
  *)
    die "could not query PR state via gh after the merge command; it may have merged, check by hand"
    ;;
esac
