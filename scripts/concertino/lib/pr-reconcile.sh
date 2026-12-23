#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/pr-reconcile.sh (the next sync overwrites local edits)
# lib/pr-reconcile.sh — shared helpers for the base branch of a PR.
#
# Containment (CON-236): pr_base_name, pr_base_contained and
# pr_update_base_once are used by check-merge-readiness.sh (condition 0, which
# only checks), merge-pr.sh (the last check before the merge) and
# check-pr-mergeable.sh --update-base (the one repair). Only the last of them
# merges the base into the branch or pushes.
#
# pr_reconcile_behind_once (CON-122) is the older repair, kept for
# check-pr-mergeable.sh when it runs WITHOUT --update-base: it is used by
# nothing else. check-merge-readiness.sh no longer calls it.
#
# pr_reconcile_behind_once <WORKTREE_PATH> <BRANCH>
#
# If GitHub says the PR is BEHIND its base, merges the base into BRANCH once
# (never a rebase/force-push, so current work is never rewritten or lost)
# and pushes. On success (including the no-op case where the PR isn't
# BEHIND at all), prints nothing and returns 0. On failure, prints exactly
# one reason line to stdout (the caller prints it as its own FAIL line) and
# returns 1. Never touches caller-scoped state directly.
# gh_json <gh args...> (CON-321)
#
# Runs gh and prints only its stdout when it succeeds. On failure it prints
# stdout then stderr, so callers can still quote gh's error, and returns gh's
# exit code. stderr is never mixed into a successful answer: since gh 2.108,
# `gh pr view` writes a "hint: ... gh event listen" note to stderr even on
# success, and capturing that with 2>&1 corrupted the JSON every caller
# parses (all merges failed closed). Same pattern as lib/ci-gate.sh.
gh_json() {
  local errfile out rc
  errfile="$(mktemp)" || return 1
  out="$(gh "$@" 2>"$errfile")"
  rc=$?
  if [ $rc -eq 0 ]; then
    printf '%s' "$out"
  else
    printf '%s %s' "$out" "$(cat "$errfile")"
  fi
  rm -f "$errfile"
  return $rc
}

pr_reconcile_behind_once() {
  local worktree="$1" branch="$2"
  local pre_raw pre_status base_ref fetch_out merge_out push_out

  pre_raw="$(cd "$worktree" && gh_json pr view "$branch" --json mergeStateStatus,baseRefName)"
  if [ $? -ne 0 ]; then
    return 0 # let the caller's own subsequent query surface the gh failure
  fi
  pre_status="$(printf '%s' "$pre_raw" | jq -r '.mergeStateStatus // ""' 2>/dev/null)"
  base_ref="$(printf '%s' "$pre_raw" | jq -r '.baseRefName // ""' 2>/dev/null)"
  [ -z "$base_ref" ] && base_ref="${CONCERTINO_BASE_BRANCH:-main}"

  if [ "$pre_status" != "BEHIND" ]; then
    return 0
  fi

  fetch_out="$(cd "$worktree" && git fetch origin "$base_ref" 2>&1)"
  if [ $? -ne 0 ]; then
    echo "not mergeable: BEHIND (auto-reconcile: could not fetch origin/${base_ref}: $(printf '%s' "$fetch_out" | tr '\n' ' ' | cut -c1-200))"
    return 1
  fi

  merge_out="$(cd "$worktree" && git merge --no-edit "origin/${base_ref}" 2>&1)"
  if [ $? -ne 0 ]; then
    (cd "$worktree" && git merge --abort) >/dev/null 2>&1 || true
    echo "not mergeable: BEHIND (auto-reconcile with origin/${base_ref} hit conflicts — needs human resolution; current work left untouched)"
    return 1
  fi

  push_out="$(cd "$worktree" && git push origin "HEAD:${branch}" 2>&1)"
  if [ $? -ne 0 ]; then
    echo "not mergeable: BEHIND (auto-reconcile merged origin/${base_ref} locally but push to origin/${branch} failed: $(printf '%s' "$push_out" | tr '\n' ' ' | cut -c1-200))"
    return 1
  fi

  return 0
}

# pr_verify_head <WORKTREE_PATH> <BRANCH> <HEAD_REF_OID_FROM_CALLER_QUERY>
#
# Verifies local HEAD is actually the commit GitHub would merge (`gh pr
# merge` merges the PR's `headRefOid`, not local HEAD) — CON-122 cycle 3,
# finding 4: without this, a caller that just pushed (an update of the branch
# from its base) can query mergeability again immediately and get back a
# ROLLUP/mergeable state that GitHub computed for the PRE-push head, before
# GitHub has caught up to the new push — a stale-but-CLEAN read that would
# otherwise be trusted as "this exact commit is safe to merge" when it
# never actually went through CI. Extracted from check-merge-readiness.sh's
# own condition 2b (design.md Decision 5) so check-pr-mergeable.sh shares
# the identical guard rather than reimplementing it.
#
# GitHub's read-after-push lag gets exactly one re-query before refusing.
# On success, prints the verified head SHA to stdout and returns 0. On
# failure (a surviving mismatch, or a failed re-query), prints nothing and
# returns 1 — the caller decides how to report that (a `fail`/`BLOCKER`
# line naming both SHAs), since the two callers word it slightly
# differently.
pr_verify_head() {
  local worktree="$1" branch="$2" head_ref_oid="$3"
  local local_head recheck_raw

  local_head="$(cd "$worktree" && git rev-parse HEAD 2>/dev/null)"
  if [ -z "$head_ref_oid" ] || [ "$local_head" != "$head_ref_oid" ]; then
    recheck_raw="$(cd "$worktree" && gh_json pr view "$branch" --json headRefOid)"
    if [ $? -eq 0 ]; then
      head_ref_oid="$(printf '%s' "$recheck_raw" | jq -r '.headRefOid // ""' 2>/dev/null)"
    else
      head_ref_oid=""
    fi
  fi

  if [ -z "$head_ref_oid" ] || [ -z "$local_head" ] || [ "$local_head" != "$head_ref_oid" ]; then
    return 1
  fi

  printf '%s' "$local_head"
  return 0
}

# ---------------------------------------------------------------------------
# CON-236 / CON-231: does the head contain the current base?
#
# GitHub's own `mergeStateStatus` says BEHIND only for a repo whose branch
# protection requires up-to-date branches, so it cannot be the test. Git
# ancestry can: after a fresh fetch, the base must be an ancestor of the head.
# ---------------------------------------------------------------------------

# pr_base_name <WORKTREE_PATH> <BRANCH>
#
# Sets PR_BASE_NAME to the pull request's base branch as GitHub reports it, and
# reads the pull request's state in the same call. Returns 0, or 1 with
# PR_BASE_MESSAGE set. There is no fallback to `main`: a guessed base could be
# checked against the wrong branch. A pull request that is not OPEN returns 1
# ("already MERGED"/"already CLOSED"): its base holds its own landing commit,
# which would read as a moved base, so nothing may be fetched, merged or pushed
# on its account. A missing state refuses too.
pr_base_name() {
  local worktree="$1" branch="$2" raw pr_state
  PR_BASE_NAME=""
  PR_BASE_MESSAGE=""
  raw="$(cd "$worktree" && gh_json pr view "$branch" --json baseRefName,state)"
  if [ $? -ne 0 ]; then
    PR_BASE_MESSAGE="could not query PR base via gh: $(printf '%s' "$raw" | tr '\n' ' ' | cut -c1-200)"
    return 1
  fi
  PR_BASE_NAME="$(printf '%s' "$raw" | jq -r '.baseRefName // ""' 2>/dev/null)"
  if [ -z "$PR_BASE_NAME" ]; then
    PR_BASE_MESSAGE="no base branch name for the pull request (gh returned none); not guessing one"
    return 1
  fi
  pr_state="$(printf '%s' "$raw" | jq -r '.state // ""' 2>/dev/null)"
  case "$pr_state" in
    OPEN) ;;
    MERGED|CLOSED)
      PR_BASE_MESSAGE="the pull request is already ${pr_state}, so its base is not checked and nothing was fetched, merged or pushed; tell the human it is ${pr_state}"
      return 1
      ;;
    *)
      PR_BASE_MESSAGE="the pull request's state is missing from gh's answer; not checking or changing anything"
      return 1
      ;;
  esac
  return 0
}

# pr_base_contained <WORKTREE_PATH> <BASE_BRANCH> <HEAD_SHA>
#
# Fetches origin/<BASE_BRANCH> afresh and checks that its commit is an
# ancestor of HEAD_SHA. Call it directly, never inside $(...): it sets
# PR_BASE_SHA and PR_BASE_MESSAGE for the caller.
#   0  contained
#   6  not contained; PR_BASE_MESSAGE is the BASE-MOVED report
#   1  error (no base name, fetch failed, SHA not found, git failed);
#      PR_BASE_MESSAGE says why. An error is never a pass.
# The fetch gets one retry, because lanes share one .git and two fetches of
# the same ref can collide on its lock.
pr_base_contained() {
  local worktree="$1" base_ref="$2" head_sha="$3"
  local out rc shown total

  PR_BASE_SHA=""
  PR_BASE_MESSAGE=""

  if [ -z "$base_ref" ]; then
    PR_BASE_MESSAGE="no base branch name for the pull request; not guessing one"
    return 1
  fi
  if ! git check-ref-format "refs/heads/${base_ref}" 2>/dev/null; then
    PR_BASE_MESSAGE="the pull request's base branch name is not a valid branch name: ${base_ref}"
    return 1
  fi
  if ! git -C "$worktree" cat-file -e "${head_sha}^{commit}" 2>/dev/null; then
    PR_BASE_MESSAGE="head commit ${head_sha:-<empty>} is not in this repository"
    return 1
  fi

  out="$(git -C "$worktree" fetch --no-tags origin "+refs/heads/${base_ref}:refs/remotes/origin/${base_ref}" 2>&1)"
  rc=$?
  if [ $rc -ne 0 ]; then
    sleep "${CONCERTINO_FETCH_RETRY_SEC:-2}"
    out="$(git -C "$worktree" fetch --no-tags origin "+refs/heads/${base_ref}:refs/remotes/origin/${base_ref}" 2>&1)"
    rc=$?
  fi
  if [ $rc -ne 0 ]; then
    PR_BASE_MESSAGE="could not fetch origin/${base_ref}: $(printf '%s' "$out" | tr '\n' ' ' | cut -c1-200)"
    return 1
  fi

  PR_BASE_SHA="$(git -C "$worktree" rev-parse --verify --quiet "refs/remotes/origin/${base_ref}^{commit}" 2>/dev/null)"
  if [ -z "$PR_BASE_SHA" ]; then
    PR_BASE_MESSAGE="could not resolve origin/${base_ref} after the fetch"
    return 1
  fi

  git -C "$worktree" merge-base --is-ancestor "$PR_BASE_SHA" "$head_sha" 2>/dev/null
  rc=$?
  if [ $rc -eq 0 ]; then
    return 0
  fi
  if [ $rc -ne 1 ]; then
    PR_BASE_MESSAGE="could not compare origin/${base_ref} (${PR_BASE_SHA}) with ${head_sha}: git failed"
    return 1
  fi

  total="$(git -C "$worktree" rev-list --count "${head_sha}..${PR_BASE_SHA}" 2>/dev/null)"
  shown="$(git -C "$worktree" log -n 10 --format='%H %s' "${head_sha}..${PR_BASE_SHA}" 2>/dev/null)"
  PR_BASE_MESSAGE="BASE-MOVED base=${PR_BASE_SHA} head=${head_sha} missing=${total:-unknown}"
  [ -n "$shown" ] && PR_BASE_MESSAGE="${PR_BASE_MESSAGE}"$'\n'"${shown}"
  if [ -n "$total" ] && [ "$total" -gt 10 ] 2>/dev/null; then
    PR_BASE_MESSAGE="${PR_BASE_MESSAGE}"$'\n'"... and $((total - 10)) more"
  fi
  PR_BASE_MESSAGE="${PR_BASE_MESSAGE}"$'\n'"rebase needed: merge origin/${base_ref} into the branch (never git rebase), let CI run, then audit again"
  return 6
}

# pr_update_base_once <WORKTREE_PATH> <BRANCH>
#
# The orchestrator's update step. If the head lacks the current base, merges
# the base into BRANCH once (never a rebase or force-push) and pushes. A
# conflict aborts the merge and is a failure for a human. Prints nothing and
# returns 0 when the head already contains the base or the update worked;
# otherwise prints one reason line and returns 1.
pr_update_base_once() {
  local worktree="$1" branch="$2"
  local head rc merge_out push_out

  if ! pr_base_name "$worktree" "$branch"; then
    echo "$PR_BASE_MESSAGE"
    return 1
  fi
  head="$(git -C "$worktree" rev-parse HEAD 2>/dev/null)"
  pr_base_contained "$worktree" "$PR_BASE_NAME" "$head"
  rc=$?
  if [ $rc -eq 0 ]; then
    # A merge made by an earlier call may not have reached origin (its push
    # failed). Push it now when that is a plain fast-forward of the branch.
    # It runs only when HEAD is a merge commit; any unpushed commits below that
    # merge go with it. When HEAD is an ordinary unpushed commit, nothing is pushed.
    if [ "$(git -C "$worktree" rev-list --parents -n 1 HEAD 2>/dev/null | wc -w | tr -d ' ')" -ge 3 ] \
      && git -C "$worktree" fetch --no-tags origin "+refs/heads/${branch}:refs/remotes/origin/${branch}" >/dev/null 2>&1 \
      && [ "$(git -C "$worktree" rev-parse "refs/remotes/origin/${branch}" 2>/dev/null)" != "$head" ] \
      && git -C "$worktree" merge-base --is-ancestor "refs/remotes/origin/${branch}" "$head" 2>/dev/null; then
      push_out="$(git -C "$worktree" push origin "HEAD:${branch}" 2>&1)"
      if [ $? -ne 0 ]; then
        echo "update base: the merge of origin/${PR_BASE_NAME} is local only and the push to origin/${branch} failed: $(printf '%s' "$push_out" | tr '\n' ' ' | cut -c1-200)"
        return 1
      fi
    fi
    return 0
  fi
  if [ $rc -ne 6 ]; then
    echo "update base: ${PR_BASE_MESSAGE}"
    return 1
  fi

  merge_out="$(git -C "$worktree" merge --no-edit "origin/${PR_BASE_NAME}" 2>&1)"
  if [ $? -ne 0 ]; then
    git -C "$worktree" merge --abort >/dev/null 2>&1 || true
    echo "update base: merging origin/${PR_BASE_NAME} hit conflicts, needs human resolution; nothing pushed, current work left untouched"
    return 1
  fi
  push_out="$(git -C "$worktree" push origin "HEAD:${branch}" 2>&1)"
  if [ $? -ne 0 ]; then
    echo "update base: merged origin/${PR_BASE_NAME} locally but the push to origin/${branch} failed: $(printf '%s' "$push_out" | tr '\n' ' ' | cut -c1-200)"
    return 1
  fi
  return 0
}
