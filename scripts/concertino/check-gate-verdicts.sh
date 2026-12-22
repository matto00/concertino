#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/check-gate-verdicts.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# check-gate-verdicts.sh — the one assertion that a run's gates ran (CON-185,
# CON-281). Read only: it never fetches, never calls gh and writes nothing.
#
# Usage:
#   check-gate-verdicts.sh <WORKTREE_PATH> <TICKET_ID> <ARCHIVE_PREFIX> <HEAD> <BASE>
#
#   HEAD            the commit being shipped
#   BASE            a commit-ish the caller has just fetched (origin/main), or
#                   `-` when the fetch failed
#   ARCHIVE_PREFIX  the planning-artifact root (openspec); changes under it
#                   never make a review stale
#
# Called by assert-phase.sh delivery (before the PR), check-pr-mergeable.sh
# (after it, also on the human-merge path) and check-merge-readiness.sh
# (before every agent merge). No caller holds a copy of these rules.
#
# The run's log is <main checkout>/.concertino/runs/<TICKET_ID>/events.jsonl.
# From its last run.start on, the latest verdict of each gate must be:
#   design gate    role=skeptic gate=design   CONFIRM
#   evaluator      role=evaluator             PASS
#   final gate     role=skeptic gate=final    CONFIRM
# each with a `ref` naming a non-empty file inside the run's own record
# (lib/gate-verdicts.cjs). A verdict without one counts as none. A human's
# recorded answer after the latest verdict of the design gate
# (`proceed-to-execution`) or the final gate (`proceed-to-delivery`) clears
# that gate, never a gate with no verdict, and the evaluator has no override.
#
# The evaluator and final verdicts must also cover the code being shipped: the
# paths this branch touched are compared at the reviewed SHA and at HEAD,
# ignoring ARCHIVE_PREFIX. The design verdict is not compared (it is given
# before the code exists), so a change to design.md after the design CONFIRM
# is not detected.
#
# Output: `PASS` on stdout, exit 0. Otherwise one stderr line per problem:
#   FAIL ...   exit 1 (a gate is missing or refused; every such gate is named)
#   STALE ...  exit 4 (the reviewed code moved; run that gate again)
# Exit 1 wins over 4. NOTE lines say when a human cleared a gate.
#
# There is no setting that turns a gate off. A later one is reported here.
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/git-child-env.sh"

USAGE="usage: check-gate-verdicts.sh <WORKTREE_PATH> <TICKET_ID> <ARCHIVE_PREFIX> <HEAD> <BASE>"
WORKTREE_PATH="${1:?$USAGE}"
TICKET_ID="${2:?$USAGE}"
ARCHIVE_PREFIX="${3:?$USAGE}"
HEAD_SHA="${4:?$USAGE}"
BASE="${5:?$USAGE}"

if ! [[ "$TICKET_ID" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; then
  echo "FAIL invalid TICKET_ID: ${TICKET_ID}" >&2
  exit 1
fi
if [ ! -d "$WORKTREE_PATH" ]; then
  echo "FAIL worktree dir missing: ${WORKTREE_PATH}" >&2
  exit 1
fi

FAILED=0
STALE=0
fail() { echo "FAIL $*" >&2; FAILED=1; }

common="$(git_child -C "$WORKTREE_PATH" rev-parse --git-common-dir 2>/dev/null)"
case "$common" in
  "") ROOT="" ;;
  /*) ROOT="$(cd "$(dirname "$common")" 2>/dev/null && pwd)" ;;
  *)  ROOT="$(cd "$WORKTREE_PATH" && cd "$common" 2>/dev/null && cd .. && pwd)" ;;
esac
if [ -z "$ROOT" ]; then
  echo "FAIL could not resolve main checkout (not inside a git repo?)" >&2
  exit 1
fi

RUNS="${ROOT}/.concertino/runs"
LOG="${RUNS}/$(printf '%s' "$TICKET_ID" | tr '[:lower:]' '[:upper:]')/events.jsonl"

# One line per gate: GATE|<gate>|<ok|override|fail>|<verdict>|<head_sha>|<text>
if [ -f "$LOG" ]; then
  JUDGED="$(node "${SCRIPT_DIR}/lib/gate-verdicts.cjs" "$LOG" "$RUNS" "$TICKET_ID" 2>&1)" || JUDGED=""
else
  JUDGED=""
  for g in design evaluator final; do
    JUDGED+="GATE|${g}|fail|MISSING||no event log at ${LOG}"$'\n'
  done
fi

SEEN=0
EVAL_SHA=""; EVAL_OK=no
FINAL_SHA=""; FINAL_OK=no; FINAL_OVERRIDE=no
while IFS='|' read -r tag gate status verdict sha text; do
  [ "$tag" = GATE ] || continue
  SEEN=$((SEEN + 1))
  case "${gate}:${status}" in
    design:fail)
      fail "skeptic gate not confirmed (latest role=skeptic gate=design verdict: ${verdict}): ${text}" ;;
    design:override)
      echo "NOTE skeptic design gate cleared by owner override (${text} answered after the latest role=skeptic gate=design verdict: ${verdict}) — not a skeptic CONFIRM" >&2 ;;
    evaluator:fail)
      fail "evaluator gate not passed (latest role=evaluator verdict: ${verdict}): ${text}" ;;
    evaluator:ok)
      EVAL_OK=yes; EVAL_SHA="$sha" ;;
    final:fail)
      fail "skeptic gate not confirmed (latest role=skeptic gate=final verdict: ${verdict}): ${text}" ;;
    final:override)
      FINAL_OVERRIDE=yes
      echo "NOTE skeptic gate cleared by owner override (${text} answered after the latest role=skeptic verdict: ${verdict}) — not a skeptic CONFIRM" >&2 ;;
    final:ok)
      FINAL_OK=yes; FINAL_SHA="$sha" ;;
  esac
done <<< "$JUDGED"
[ "$SEEN" -eq 3 ] || fail "could not judge the event log ${LOG}: $(printf '%s' "$JUDGED" | tr '\n' ' ' | cut -c1-200)"

# stale_check <role> <reviewed_sha>
#
# Sets STALE=1 and prints one STALE line on any uncertainty or detected drift
# (every uncertainty refuses). Prints nothing when the verdict covers the code.
stale_check() {
  local role="$1" reviewed="$2"
  if [ -z "$reviewed" ]; then
    STALE=1
    echo "STALE ${role} verdict has no recorded head_sha — cannot verify reviewed source" >&2
    return
  fi
  if ! git_child -C "$WORKTREE_PATH" cat-file -e "${reviewed}^{commit}" 2>/dev/null; then
    STALE=1
    echo "STALE ${role} reviewed SHA is unresolvable: ${reviewed}" >&2
    return
  fi
  if [ "$BASE" = "-" ]; then
    # No base to scope the comparison. A verdict that reviewed this very commit
    # needs none: nothing can have moved.
    [ "$(git_child -C "$WORKTREE_PATH" rev-parse "${reviewed}^{commit}" 2>/dev/null)" = "$HEAD_SHA" ] && return
    STALE=1
    echo "STALE ${role} could not fetch the base branch to scope the comparison" >&2
    return
  fi
  local mb_r mb_h
  mb_r="$(git_child -C "$WORKTREE_PATH" merge-base "$BASE" "$reviewed" 2>/dev/null)"
  mb_h="$(git_child -C "$WORKTREE_PATH" merge-base "$BASE" "$HEAD_SHA" 2>/dev/null)"
  if [ -z "$mb_r" ] || [ -z "$mb_h" ]; then
    STALE=1
    echo "STALE ${role} could not resolve a common ancestor with ${BASE} for reviewed=${reviewed} head=${HEAD_SHA}" >&2
    return
  fi
  local paths_r paths_h rc
  paths_r="$(git_child -C "$WORKTREE_PATH" diff --name-only "$mb_r" "$reviewed" 2>&1)"; rc=$?
  if [ $rc -ne 0 ]; then
    STALE=1
    echo "STALE ${role} could not diff reviewed source (git error)" >&2
    return
  fi
  paths_h="$(git_child -C "$WORKTREE_PATH" diff --name-only "$mb_h" "$HEAD_SHA" 2>&1)"; rc=$?
  if [ $rc -ne 0 ]; then
    STALE=1
    echo "STALE ${role} could not diff head source (git error)" >&2
    return
  fi
  # The union of the paths the branch touched at review time and now, with no
  # exclusion yet.
  local paths
  paths="$(printf '%s\n%s\n' "$paths_r" "$paths_h" | sed '/^$/d' | sort -u)"
  # An empty list passes explicitly: a pathspec of only the exclusion term
  # means "everything except the prefix" to git, the whole-commit comparison
  # this check exists to reject.
  [ -z "$paths" ] && return
  local -a patharr=()
  while IFS= read -r p; do
    [ -n "$p" ] && patharr+=("$p")
  done <<< "$paths"
  local diff_out
  diff_out="$(git_child -C "$WORKTREE_PATH" diff --name-only "$reviewed" "$HEAD_SHA" -- "${patharr[@]}" ":(exclude)${ARCHIVE_PREFIX}/*" 2>&1)"; rc=$?
  if [ $rc -ne 0 ]; then
    STALE=1
    echo "STALE ${role} could not diff reviewed against head over the branch's own paths (git error)" >&2
    return
  fi
  if [ -n "$diff_out" ]; then
    STALE=1
    local changed
    changed="$(printf '%s' "$diff_out" | tr '\n' ',' | sed 's/,$//')"
    echo "STALE ${role} reviewed=${reviewed} head=${HEAD_SHA} changed=${changed}" >&2
  fi
}

# Only when every gate is otherwise good: exit 1 wins over 4, and a verdict
# that already fails has no reviewed SHA worth comparing.
if [ "$FAILED" -eq 0 ]; then
  [ "$EVAL_OK" = yes ] && stale_check evaluator "$EVAL_SHA"
  if [ "$FINAL_OK" = yes ]; then
    stale_check skeptic "$FINAL_SHA"
  elif [ "$FINAL_OVERRIDE" = yes ]; then
    echo "NOTE skeptic content check not performed — skeptic gate cleared by owner override" >&2
  fi
fi

[ "$FAILED" -ne 0 ] && exit 1
[ "$STALE" -ne 0 ] && exit 4
echo "PASS"
