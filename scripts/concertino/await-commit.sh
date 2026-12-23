#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/await-commit.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# await-commit.sh (CON-225) — bounded wait for a commit command whose hook may
# outlive the tool call, succeeding only if the command ended with status 0
# AND HEAD moved.
#
# The incident this fixes: a Delivery commit with a slow pre-commit chain was
# backgrounded by the harness, the orchestrator ended its turn "waiting for the
# hook", and nothing woke it. A file's existence (a sentinel, COMMIT_EDITMSG)
# says nothing about whether the commit landed; HEAD movement does.
#
# Usage:
#   await-commit.sh start <WORKTREE_PATH>
#       Records HEAD and the start time in a fresh state directory and prints
#       "READY state=<dir>". Run it once per commit, before the commit command.
#
#   Then launch the commit, in one call, keeping the command itself visible:
#       <commit command> > <dir>/log 2>&1; echo $? > <dir>/status
#
#   await-commit.sh wait <dir> <TIMEOUT_SEC>
#       Waits at most TIMEOUT_SEC (through the sibling await-sentinel.sh) for
#       <dir>/status, then judges.
#
# Exit codes of `wait`:
#   0  READY    status 0 and HEAD differs from the recorded sha.
#   1  FAIL     non-zero status, or status 0 with HEAD unmoved, or the total
#               bound passed with no status.
#   2  usage error, unreadable state or HEAD, or a status that is not a number.
#   3  PENDING  no status yet; call `wait` again.
# `start` exits 0 (READY) or 2.
#
# HEAD is judged only after the status exists: squash-branch.sh resets HEAD to
# the merge-base before it commits, so HEAD has "moved" mid-chain while nothing
# is committed.
#
# The total bound is wall clock from `start`, 1800s by default
# (AWAIT_COMMIT_MAX_TOTAL_SEC overrides it). A status that exists is judged
# even after the bound.
#
# This script never runs, re-runs or kills the commit.
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/git-child-env.sh
source "${SCRIPT_DIR}/lib/git-child-env.sh"

USAGE="usage: await-commit.sh start <WORKTREE_PATH> | wait <STATE_DIR> <TIMEOUT_SEC>"
LOG_TAIL_LINES=40

die() {
  echo "FAIL $1" >&2
  exit 2
}

is_number() {
  case "$1" in
    ''|*[!0-9]*) return 1 ;;
  esac
}

head_of() {
  git_child -C "$1" rev-parse --verify -q HEAD
}

cmd_start() {
  [ "$#" -eq 1 ] || die "$USAGE"
  local worktree head state now
  worktree="$(cd "$1" 2>/dev/null && pwd -P)" || die "not a directory: $1"
  head="$(head_of "$worktree")" || die "cannot read HEAD in $worktree"
  now="$(date +%s)" || die "cannot read the clock"
  state="$(mktemp -d "${TMPDIR:-/tmp}/await-commit.XXXXXX")" || die "cannot create a state directory"
  printf '%s\n' "$worktree" > "$state/worktree" || die "cannot write $state/worktree"
  printf '%s\n' "$head" > "$state/head" || die "cannot write $state/head"
  printf '%s\n' "$now" > "$state/start" || die "cannot write $state/start"
  echo "READY state=$state"
}

show_log() {
  local log="$1/log"
  if [ -f "$log" ]; then
    echo "log: $log (last $LOG_TAIL_LINES lines)"
    tail -n "$LOG_TAIL_LINES" "$log"
  else
    echo "log: $log (absent)"
  fi
}

fail() {
  echo "FAIL $2"
  show_log "$1"
  echo "Do not run the commit again as a recovery: report this as a BLOCKER."
  exit 1
}

cmd_wait() {
  [ "$#" -eq 2 ] || die "$USAGE"
  local state="$1" timeout_sec="$2"
  local max_total="${AWAIT_COMMIT_MAX_TOTAL_SEC:-1800}"
  is_number "$timeout_sec" || die "TIMEOUT_SEC must be a non-negative integer, got: $timeout_sec"
  is_number "$max_total" || die "AWAIT_COMMIT_MAX_TOTAL_SEC must be a non-negative integer, got: $max_total"

  local worktree recorded start
  { read -r worktree < "$state/worktree" \
      && read -r recorded < "$state/head" \
      && read -r start < "$state/start"; } 2>/dev/null \
    || die "unreadable state directory: $state"
  is_number "$start" || die "unreadable start time in $state"

  # One call never outlasts what is left of the total bound.
  local left=$((10#$max_total - ($(date +%s) - 10#$start)))
  [ "$left" -gt 0 ] || left=0
  [ "$((10#$timeout_sec))" -le "$left" ] || timeout_sec="$left"

  local rc=0
  "${SCRIPT_DIR}/await-sentinel.sh" "$state/status" "$timeout_sec" 1 >/dev/null 2>&1 || rc=$?
  [ "$rc" -le 1 ] || die "await-sentinel.sh failed with status $rc (TIMEOUT_SEC=$timeout_sec)"

  local status=""
  if [ -f "$state/status" ]; then
    # `read` returns non-zero on a line still being written; keep what it got.
    read -r status < "$state/status" 2>/dev/null || true
  fi

  if [ -z "$status" ]; then
    local elapsed=$(($(date +%s) - 10#$start))
    if [ "$elapsed" -ge "$((10#$max_total))" ]; then
      fail "$state" "blocked: no exit status after ${elapsed}s (total bound ${max_total}s)"
    fi
    echo "PENDING no exit status after ${elapsed}s (total bound ${max_total}s); call wait again. log: $state/log"
    exit 3
  fi

  is_number "$status" || die "status is not a number in $state/status: $status"
  [ "$status" = 0 ] || fail "$state" "the commit command exited with status $status"

  local head
  head="$(head_of "$worktree")" || die "cannot read HEAD in $worktree"
  [ "$head" != "$recorded" ] || fail "$state" "the commit command exited 0 but HEAD did not move from $recorded"

  echo "READY HEAD moved ${recorded} -> ${head}"
  show_log "$state"
}

case "${1:-}" in
  start) shift; cmd_start "$@" ;;
  wait) shift; cmd_wait "$@" ;;
  *) die "$USAGE" ;;
esac
