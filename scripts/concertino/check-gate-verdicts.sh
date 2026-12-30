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
#                   never make a review stale, except to specs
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
# ignoring ARCHIVE_PREFIX. Under it, spec deltas and binding specs are judged
# by lib/spec-review.cjs (CON-329): a delta may only move into the archive, and
# a binding spec must be the reviewed change over the current base. The design
# verdict is not compared (it is given before the code exists), so a change to
# design.md after the design CONFIRM is not detected.
#
# Output: `PASS` on stdout, exit 0. Otherwise one stderr line per problem:
#   FAIL ...   exit 1 (a gate is missing or refused; every such gate is named)
#   STALE ...  exit 4 (the reviewed code moved; run that gate again)
# Exit 1 wins over 4. NOTE lines say when a human cleared a gate.
#
# There is no setting that turns a gate off. A later one is reported here.
#
# Stack runs (CON-323): a run STACK-<n> whose last run.start names members
# needs, from each member's own log, a design CONFIRM (or its override) and an
# evaluator PASS (checked for existence only: the stack's evaluator has
# reviewed the whole top since), and from its own log an evaluator PASS and a
# final CONFIRM, each with a `### Ticket <ID>` line per member. Its stale check
# covers the union of the paths of every commit.
#
# A 6th argument, used when a ticket is offered to a stack, judges the design
# and evaluator gates only: `offer` (the evaluator PASS must cover HEAD) or
# `offer-in-stack` (it need only exist: the stack reviews the fix).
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
MODE="${6:-}"
case "$MODE" in
  ""|offer|offer-in-stack) ;;
  *) echo "FAIL unknown mode: ${MODE} (${USAGE})" >&2; exit 1 ;;
esac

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
LIST_FILE=""
trap '[ -z "$LIST_FILE" ] || rm -f "$LIST_FILE"' EXIT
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
EXPECTED=3
IS_STACK=no
MEMBERS_SEEN=0
EVAL_SHA=""; EVAL_OK=no
FINAL_SHA=""; FINAL_OK=no; FINAL_OVERRIDE=no
OWN_VERDICT=""; OWN_SHA=""
while IFS='|' read -r tag rest; do
  case "$tag" in
    STACK)
      IS_STACK=yes
      EXPECTED=2
      MEMBER_COUNT="$(printf '%s' "$rest" | tr ',' '\n' | grep -c .)"
      continue
      ;;
    MEMBER)
      # MEMBER|<ticket>|<gate>|... from the member's own log. Existence only.
      IFS='|' read -r member gate status verdict sha text <<< "$rest"
      MEMBERS_SEEN=$((MEMBERS_SEEN + 1))
      case "${gate}:${status}" in
        design:fail)
          fail "member ${member}: skeptic gate not confirmed (latest role=skeptic gate=design verdict: ${verdict}): ${text}" ;;
        design:override)
          echo "NOTE member ${member}: skeptic design gate cleared by owner override (${text} answered after the latest role=skeptic gate=design verdict: ${verdict}) — not a skeptic CONFIRM" >&2 ;;
        evaluator:fail)
          fail "member ${member}: evaluator gate not passed (latest role=evaluator verdict: ${verdict}): ${text}" ;;
      esac
      continue
      ;;
    GATE) IFS='|' read -r gate status verdict sha text <<< "$rest" ;;
    *) continue ;;
  esac
  SEEN=$((SEEN + 1))
  if [ -n "$MODE" ] && [ "$gate" = final ]; then
    # An offer needs no final gate, but a ticket's own refusal is not dropped:
    # see after the stale checks.
    if [ "$status" = fail ] && [ "$verdict" = CONFIRM ]; then
      # A CONFIRM that fails has no valid report. It answers nothing, so it must
      # not hide a refusal before it.
      fail "the ticket's latest final-gate verdict is a CONFIRM without a valid report: ${text}"
    elif [ "$status" = fail ] && [ "$verdict" != MISSING ]; then
      OWN_VERDICT="$verdict"; OWN_SHA="$sha"
    fi
    continue
  fi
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
[ "$SEEN" -eq "$EXPECTED" ] || fail "could not judge the event log ${LOG}: $(printf '%s' "$JUDGED" | tr '\n' ' ' | cut -c1-200)"
if [ "$IS_STACK" = yes ]; then
  [ "$MEMBER_COUNT" -ge 1 ] && [ "$MEMBERS_SEEN" -eq $((MEMBER_COUNT * 2)) ] \
    || fail "could not judge every member of the stack ${TICKET_ID}"
  [ -z "$MODE" ] || fail "a stack run is not offered to a stack: ${TICKET_ID}"
fi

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
    # needs none: nothing can have moved. A stack run needs the base anyway, to
    # look at its commits.
    [ "$IS_STACK" != yes ] && [ "$(git_child -C "$WORKTREE_PATH" rev-parse "${reviewed}^{commit}" 2>/dev/null)" = "$HEAD_SHA" ] && return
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
  # A stack is by construction one commit per ticket, each with one parent
  # (CON-323). A merge commit is not: listing a commit's paths shows nothing for
  # it, so content that only a merge carries would never be compared. Refuse.
  local range merges commits c
  local -a ranges=("${mb_r}..${reviewed}" "${mb_h}..${HEAD_SHA}")
  if [ "$IS_STACK" = yes ]; then
    for range in "${ranges[@]}"; do
      if ! merges="$(git_child -C "$WORKTREE_PATH" rev-list --min-parents=2 "$range" 2>/dev/null)"; then
        STALE=1
        echo "STALE ${role} could not list the commits of ${range} (git error)" >&2
        return
      fi
      if [ -n "$merges" ]; then
        fail "${role}: the stack holds a commit with more than one parent: $(printf '%s' "$merges" | tr '\n' ' '); a stack is one commit per ticket, rebuild it"
        return
      fi
    done
  fi

  # The paths the branch touched at review time and now, with no exclusion yet.
  # NUL separated, because git quotes a name with special characters and the
  # quoted text matches nothing as a pathspec; --no-renames keeps the old name
  # of a renamed file. A stack run takes every commit's paths: a path that a
  # lower member changes and an upper one changes back is still one of its own.
  if ! LIST_FILE="${LIST_FILE:-$(mktemp)}" || [ -z "$LIST_FILE" ] || ! : > "$LIST_FILE"; then
    STALE=1
    echo "STALE ${role} could not create a temporary file" >&2
    return
  fi
  local rc_r=0 rc_h=0 rc
  if [ "$IS_STACK" = yes ]; then
    commits="$(git_child -C "$WORKTREE_PATH" rev-list "${ranges[0]}" 2>/dev/null)" || rc_r=1
    for c in $commits; do
      git_child -C "$WORKTREE_PATH" diff-tree -r -z --no-renames --no-commit-id --name-only --ignore-submodules=none "$c" >> "$LIST_FILE" 2>/dev/null || rc_r=1
    done
    commits="$(git_child -C "$WORKTREE_PATH" rev-list "${ranges[1]}" 2>/dev/null)" || rc_h=1
    for c in $commits; do
      git_child -C "$WORKTREE_PATH" diff-tree -r -z --no-renames --no-commit-id --name-only --ignore-submodules=none "$c" >> "$LIST_FILE" 2>/dev/null || rc_h=1
    done
  else
    git_child -C "$WORKTREE_PATH" diff -z --no-renames --name-only --ignore-submodules=none "$mb_r" "$reviewed" >> "$LIST_FILE" 2>/dev/null || rc_r=1
    git_child -C "$WORKTREE_PATH" diff -z --no-renames --name-only --ignore-submodules=none "$mb_h" "$HEAD_SHA" >> "$LIST_FILE" 2>/dev/null || rc_h=1
  fi
  if [ "$rc_r" -ne 0 ]; then
    STALE=1
    echo "STALE ${role} could not diff reviewed source (git error)" >&2
    return
  fi
  if [ "$rc_h" -ne 0 ] || ! LC_ALL=C sort -z -u -o "$LIST_FILE" "$LIST_FILE"; then
    STALE=1
    echo "STALE ${role} could not diff head source (git error)" >&2
    return
  fi
  # Each name is passed literally: it may hold glob characters or begin with ':'.
  local -a patharr=()
  local p
  while IFS= read -r -d '' p; do
    patharr+=(":(literal)${p}")
  done < "$LIST_FILE"
  # An empty list passes explicitly: a pathspec of only the exclusion term
  # means "everything except the prefix" to git, the whole-commit comparison
  # this check exists to reject.
  [ "${#patharr[@]}" -eq 0 ] && return
  # A list too long for one command makes it fail, which refuses.
  local diff_out
  diff_out="$(git_child -C "$WORKTREE_PATH" diff --name-only --no-renames --ignore-submodules=none "$reviewed" "$HEAD_SHA" -- "${patharr[@]}" ":(exclude)${ARCHIVE_PREFIX}/*" 2>&1)"; rc=$?
  if [ $rc -ne 0 ]; then
    STALE=1
    echo "STALE ${role} could not diff reviewed against head over the branch's own paths (git error)" >&2
    return
  fi
  # CON-329: the specs under the planning root are reviewed source too. The
  # helper judges them; a comparison it cannot make refuses.
  local spec_out
  if ! spec_out="$(node "${SCRIPT_DIR}/lib/spec-review.cjs" "$WORKTREE_PATH" "$ARCHIVE_PREFIX" "$reviewed" "$HEAD_SHA" \
      "$mb_r" "$mb_h" "$LIST_FILE" "${ROOT}/concertino.config.json" 2>/dev/null)"; then
    STALE=1
    echo "STALE ${role} could not compare the spec material: $(printf '%s' "$spec_out" | tr '\n' ' ')" >&2
    spec_out=""
  fi
  if [ -n "$spec_out" ]; then
    diff_out="${diff_out:+${diff_out}$'\n'}${spec_out}"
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
  [ "$EVAL_OK" = yes ] && [ "$MODE" != offer-in-stack ] && stale_check evaluator "$EVAL_SHA"
  if [ "$FINAL_OK" = yes ]; then
    stale_check skeptic "$FINAL_SHA"
  elif [ "$FINAL_OVERRIDE" = yes ]; then
    echo "NOTE skeptic content check not performed — skeptic gate cleared by owner override" >&2
  fi
fi

# CON-323, offers only: a final gate that refused exactly this code (no owner
# answer since, or it would not be a failure) refuses the offer. Once the code
# has changed, the stack's skeptic answers it instead (stack.md shows it).
if [ -n "$OWN_VERDICT" ]; then
  LIST_FILE="${LIST_FILE:-$(mktemp)}"
  own="$(stale_check skeptic "$OWN_SHA" 2>&1)"
  case "$own" in
    "") fail "the ticket's own final gate refused this code (latest role=skeptic gate=final verdict: ${OWN_VERDICT}): change the code, or have the owner clear it" ;;
    *" changed="*) echo "NOTE the ticket's own final gate said ${OWN_VERDICT} on older code: the stack's skeptic answers it" >&2 ;;
    *) fail "cannot tell whether the code changed since the ticket's own final gate said ${OWN_VERDICT}: ${own}" ;;
  esac
fi

[ "$FAILED" -ne 0 ] && exit 1
[ "$STALE" -ne 0 ] && exit 4
echo "PASS"
