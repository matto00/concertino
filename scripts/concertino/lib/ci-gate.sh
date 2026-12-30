#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ci-gate.sh (the next sync overwrites local edits)
# lib/ci-gate.sh: the CI wait shared by check-pr-mergeable.sh and
# check-merge-readiness.sh (condition 1). Source it; it defines functions only.
#
# ci_gate_wait <WORKTREE_PATH> <BRANCH>
#
# Reads the PR's checks and head with one `gh pr view` call per poll, hands the
# response to ci-rollup.cjs (the only judge), and polls until there is a
# verdict. It never passes without a successful check, unless the main
# checkout's concertino.config.json says `ci.hasChecks` is false.
#
# For a stack PR (CON-323) four more arguments, all of them or none:
#   ci_gate_wait <WORKTREE_PATH> <PR> <head> <top|lower> <deadline epoch s> superseded
# <head> replaces local HEAD (a lower PR's head is not checked out), <lower>
# judges agentMerge.stackLowerChecks, the wait ends at the shared deadline, and
# the workflow runs of the head are read: a newer run replaces an older run's
# checks only as far as it ran them again, and a run that ended badly counts even
# when its checks do not show it (see dropSuperseded in ci-rollup.cjs).
#
# Returns, with the text in CI_GATE_MESSAGE:
#   0  PASS    (NOTE lines, if any, are already on stderr)
#   1  FAIL    CI_GATE_MESSAGE is the reason, without the "FAIL " prefix
#   3  PENDING CI_GATE_MESSAGE is the text after "PENDING "; come back later
# Any error in gh, node or jq is a FAIL, never a pass.
#
# Settings (env, whole seconds; anything else falls back with a NOTE):
#   CONCERTINO_CI_WAIT_TIMEOUT_SEC      overall wait (default 540)
#   CONCERTINO_CI_REGISTER_TIMEOUT_SEC  wait while nothing is running but there
#                                       is no verdict yet, e.g. no checks have
#                                       registered (default 180)
#   CONCERTINO_CI_POLL_INTERVAL_SEC     seconds between polls, at least 1 (default 20)

CI_GATE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CI_GATE_MESSAGE=""

# The main checkout of the repo that WORKTREE_PATH belongs to. Config is read
# from there so a worktree cannot change its own gate.
ci_gate_main_checkout() {
  local worktree="$1" common
  common="$(cd "$worktree" 2>/dev/null && git rev-parse --git-common-dir 2>/dev/null)" || return 1
  [ -z "$common" ] && return 1
  case "$common" in
    /*) ;;
     *) common="$(cd "$worktree" 2>/dev/null && cd "$common" 2>/dev/null && pwd)" || return 1 ;;
  esac
  ( cd "$(dirname "$common")" 2>/dev/null && pwd ) || return 1
}

# ci_gate_seconds <ENV_NAME> <default> <minimum>: prints a usable number of
# seconds. A bad value prints the default and a NOTE on stderr.
ci_gate_seconds() {
  local name="$1" default="$2" min="$3" raw
  raw="${!name:-}"
  if [ -z "$raw" ]; then
    printf '%s' "$default"
    return 0
  fi
  if [[ "$raw" =~ ^[0-9]{1,6}$ ]] && [ "$((10#$raw))" -ge "$min" ]; then
    printf '%s' "$((10#$raw))"
    return 0
  fi
  echo "NOTE ${name}=\"${raw}\" is not a whole number of seconds of at least ${min}; using ${default}" >&2
  printf '%s' "$default"
}

ci_gate_wait() {
  local worktree="$1" branch="$2"
  local wait_t reg_t interval root elapsed=0 unsettled=0
  local raw rc errfile local_head out verdict msg failmsg limit notes

  CI_GATE_MESSAGE=""
  wait_t="$(ci_gate_seconds CONCERTINO_CI_WAIT_TIMEOUT_SEC 540 0)"
  reg_t="$(ci_gate_seconds CONCERTINO_CI_REGISTER_TIMEOUT_SEC 180 0)"
  interval="$(ci_gate_seconds CONCERTINO_CI_POLL_INTERVAL_SEC 20 1)"
  root="$(ci_gate_main_checkout "$worktree")" || root=""

  local head="${3:-}" list="${4:-}" deadline="${5:-}" superseded="${6:-}" runs_file="" remaining
  local -a extra=()
  remaining="$wait_t"
  if [ -n "$deadline" ]; then
    remaining=$((deadline - $(date +%s)))
    [ "$remaining" -lt 0 ] && remaining=0
  fi

  while :; do
    errfile="$(mktemp)"
    raw="$(cd "$worktree" && gh pr view "$branch" --json statusCheckRollup,headRefOid 2>"$errfile")"
    rc=$?
    if [ $rc -ne 0 ]; then
      CI_GATE_MESSAGE="could not query PR status via gh: $(printf '%s %s' "$raw" "$(cat "$errfile")" | tr '\n' ' ' | cut -c1-200)"
      rm -f "$errfile"
      return 1
    fi
    rm -f "$errfile"

    local_head="$head"
    [ -n "$local_head" ] || local_head="$(cd "$worktree" && git rev-parse HEAD 2>/dev/null)"
    if [ -n "$superseded" ]; then
      runs_file="$(mktemp)"
      errfile="$(mktemp)"
      if ! (cd "$worktree" && gh api "repos/{owner}/{repo}/actions/runs?head_sha=${local_head}&per_page=100") >"$runs_file" 2>"$errfile"; then
        CI_GATE_MESSAGE="could not query the workflow runs via gh: $(tr '\n' ' ' < "$errfile" | cut -c1-200)"
        rm -f "$runs_file" "$errfile"
        return 1
      fi
      rm -f "$errfile"
      extra=(--list "$list" --runs "$runs_file")
    fi
    out="$(printf '%s' "$raw" | node "${CI_GATE_DIR}/ci-rollup.cjs" judge --head "$local_head" --root "$root" --secs "$unsettled" ${extra+"${extra[@]}"} 2>/dev/null)"
    rc=$?
    [ -n "$runs_file" ] && rm -f "$runs_file"
    if [ $rc -ne 0 ] || [ -z "$out" ]; then
      CI_GATE_MESSAGE="could not judge the CI checks: ci-rollup.cjs failed"
      return 1
    fi
    verdict="$(printf '%s' "$out" | jq -r '.verdict // empty' 2>/dev/null)"
    msg="$(printf '%s' "$out" | jq -r '.message // empty' 2>/dev/null)"
    failmsg="$(printf '%s' "$out" | jq -r '.failMessage // empty' 2>/dev/null)"

    case "$verdict" in
      PASS)
        notes="$(printf '%s' "$out" | jq -r '.notes[]? | "NOTE " + .' 2>/dev/null)"
        [ -n "$notes" ] && printf '%s\n' "$notes" >&2
        return 0
        ;;
      FAIL)
        CI_GATE_MESSAGE="${msg:-CI check could not be judged}"
        return 1
        ;;
      PENDING)
        unsettled=0
        if [ "$elapsed" -ge "$remaining" ]; then
          CI_GATE_MESSAGE="${msg} (still running after ${wait_t}s — not a failure; re-invoke)"
          return 3
        fi
        ;;
      UNSETTLED)
        limit="$reg_t"
        [ "$wait_t" -lt "$limit" ] && limit="$wait_t"
        if [ "$unsettled" -ge "$limit" ]; then
          CI_GATE_MESSAGE="${failmsg:-${msg}}"
          return 1
        fi
        if [ "$elapsed" -ge "$remaining" ]; then
          CI_GATE_MESSAGE="${msg} (nothing is running yet, after ${elapsed}s — not a failure; re-invoke)"
          return 3
        fi
        unsettled=$((unsettled + interval))
        ;;
      *)
        CI_GATE_MESSAGE="could not judge the CI checks: unexpected verdict '${verdict}'"
        return 1
        ;;
    esac
    sleep "$interval"
    elapsed=$((elapsed + interval))
  done
}
