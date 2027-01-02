#!/usr/bin/env bash
# Shell tests for scripts/concertino/check-pr-mergeable.sh (CON-122):
# the orchestrator's Delivery-phase pre-present mergeable check for the
# human-merge (AGENT_MERGE=false) path.
#
# `gh` is stubbed with a minimal fake on PATH so these tests never touch the
# network or a real PR. All git state is a throwaway scratch repo, cleaned
# up unconditionally via a trap (cycle 2 finding 7 — leaked GH_MOCK_DIR/repo
# temp dirs from a first cut of this test file contributed to a /tmp inode
# exhaustion incident on this machine).
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh. This
# file already installs its own EXIT trap below, so cleanup() calls
# con181_cleanup_scratch instead of a second `trap ... EXIT`.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# CONCERTINO_TEST_SCRIPTS_DIR points at another copy of core/scripts (mutation runs).
SCRIPTS_DIR="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
SCRIPT="$SCRIPTS_DIR/check-pr-mergeable.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_str_has "$1" "$3" "$2"; }

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/gate-run.sh"

echo "check-pr-mergeable.sh (CON-122)"

export CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_INTERVAL_SEC=1
export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0
export CONCERTINO_CI_POLL_INTERVAL_SEC=1
export CONCERTINO_CI_REGISTER_TIMEOUT_SEC=0

CLEANUP_DIRS=()
cleanup() {
  con181_cleanup_scratch
  local d
  for d in "${CLEANUP_DIRS[@]:-}"; do
    [ -n "$d" ] && rm -rf "$d"
  done
}
trap cleanup EXIT

new_repo() {
  local d o
  d="$(mktemp -d)"
  CLEANUP_DIRS+=("$d")
  o="$d/.origin-bare"
  git init -q --bare -b main "$o"
  git init -q -b main "$d"
  git -C "$d" -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init
  git -C "$d" remote add origin "$o"
  git -C "$d" push -q origin main
  printf '%s' "$d"
}

# $1=mergeable $2=mergeStateStatus $3=reviewDecision("null" or a string)
# `headRefOid` is deliberately NOT baked in here — the mock's `gh` stub
# overlays the WORKTREE's actual live HEAD onto every mergeable-query
# response by default (see below), since a real `gh pr view` always
# reflects the PR's true current head. A test that specifically wants a
# STALE/mismatched headRefOid (case 11) writes $GH_MOCK_DIR/head-override
# instead of relying on this default.
merge_json() {
  local rd="$3"
  if [ "$rd" != "null" ]; then rd="\"$rd\""; fi
  printf '{"mergeable":"%s","mergeStateStatus":"%s","reviewDecision":%s,"baseRefName":"main"}' "$1" "$2" "$rd"
}

# $1=array of {name,conclusion} pairs as a JSON array literal for statusCheckRollup
rollup_json() {
  printf '{"statusCheckRollup":%s}' "$1"
}

MOCKBIN="$(mktemp -d)"
CLEANUP_DIRS+=("$MOCKBIN")
cat > "$MOCKBIN/gh" <<'EOF'
#!/usr/bin/env bash
# CON-321: real gh 2.108+ writes this note to stderr on every `pr view`, even
# on success. Mirror it, so every case below proves stderr never reaches the
# JSON the scripts parse.
if [ "$1" = "pr" ] && [ "$2" = "view" ]; then
  echo "hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:" >&2
  echo "    gh event listen --resource https://github.com/o/r/pull/1 --event com.github.pull_request.state.changed.v1" >&2
fi
if [ -n "${GH_MOCK_FAIL:-}" ]; then
  echo "gh: authentication failed" >&2
  exit 1
fi
if [ "$1" = "pr" ] && [ "$2" = "view" ]; then
  # Distinguish the rollup query (statusCheckRollup) from the mergeable
  # query (mergeable,mergeStateStatus,reviewDecision) by which fields were
  # requested, same convention check-merge-readiness.test.sh's mock uses.
  args="$*"
  case "$args" in
    *statusCheckRollup*)
      n_file="$GH_MOCK_DIR/rollupcalls"
      n=0
      [ -f "$n_file" ] && n="$(cat "$n_file")"
      n=$((n+1))
      echo "$n" > "$n_file"
      if [ -f "$GH_MOCK_DIR/rollup-$n.json" ]; then
        RFILE="$GH_MOCK_DIR/rollup-$n.json"
      else
        RFILE="$GH_MOCK_DIR/rollup.json"
      fi
      # Like a real `gh pr view --json statusCheckRollup,headRefOid`, the
      # response carries the PR head: a file that names its own headRefOid
      # keeps it (stale-commit cases), else the override, else live HEAD.
      if [ -f "$GH_MOCK_DIR/head-override" ]; then
        HEAD_VAL="$(cat "$GH_MOCK_DIR/head-override")"
      else
        HEAD_VAL="$(git rev-parse HEAD 2>/dev/null)"
      fi
      if jq -e . "$RFILE" >/dev/null 2>&1; then
        jq --arg h "$HEAD_VAL" '.headRefOid //= $h' "$RFILE"
      else
        cat "$RFILE"
      fi
      exit 0
      ;;
    *mergeable*)
      n_file="$GH_MOCK_DIR/mergecalls"
      n=0
      [ -f "$n_file" ] && n="$(cat "$n_file")"
      n=$((n+1))
      echo "$n" > "$n_file"
      if [ -f "$GH_MOCK_DIR/merge-$n.json" ]; then
        FILE="$GH_MOCK_DIR/merge-$n.json"
      else
        FILE="$GH_MOCK_DIR/merge.json"
      fi
      # Overlay a headRefOid: an explicit override file wins (case 11's
      # stale-head test); otherwise reflect the worktree's ACTUAL live HEAD,
      # exactly like a real `gh pr view` would after this script's own
      # reconcile push (cases 1/9/10 all rely on this default so CLEAN
      # keeps passing without each test having to predict a commit SHA).
      if [ -f "$GH_MOCK_DIR/head-override" ]; then
        HEAD_VAL="$(cat "$GH_MOCK_DIR/head-override")"
      else
        HEAD_VAL="$(git rev-parse HEAD 2>/dev/null)"
      fi
      jq --arg h "$HEAD_VAL" '.headRefOid = $h' "$FILE"
      exit 0
      ;;
    *headRefOid*)
      # pr_verify_head's own re-query (--json headRefOid only)
      if [ -f "$GH_MOCK_DIR/head-override" ]; then
        HEAD_VAL="$(cat "$GH_MOCK_DIR/head-override")"
      else
        HEAD_VAL="$(git rev-parse HEAD 2>/dev/null)"
      fi
      printf '{"headRefOid":"%s"}' "$HEAD_VAL"
      exit 0
      ;;
    *baseRefName,state*)
      # (CON-236) the base-name query also asks for `state`: $GH_MOCK_DIR/state
      # (default OPEN); a file named state-missing drops it.
      if [ -f "$GH_MOCK_DIR/state-missing" ]; then jq 'del(.state)' "$GH_MOCK_DIR/pre.json"
      else jq --arg s "$(cat "$GH_MOCK_DIR/state" 2>/dev/null || echo OPEN)" '.state = $s' "$GH_MOCK_DIR/pre.json"; fi
      exit 0
      ;;
    *mergeStateStatus*baseRefName*|*baseRefName*)
      # condition-0 pre-reconcile query, and (CON-236) the base-name query
      cat "$GH_MOCK_DIR/pre.json"
      exit 0
      ;;
  esac
fi
echo "unhandled gh invocation: $*" >&2
exit 1
EOF
chmod +x "$MOCKBIN/gh"
export PATH="$MOCKBIN:$PATH"

empty_rollup() { rollup_json '[]'; }
green_rollup() { rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"},{"name":"test (22)","conclusion":"SUCCESS"}]'; }

# --- Case 1: CI green, CLEAN -> PASS ----------------------------------------
REPO="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT="$("$SCRIPT" "$REPO" "some-branch" 2>&1)"; RC=$?
check "CLEAN exits 0" "$RC" "0"
has "CLEAN prints PASS" "$OUT" "PASS"

# --- Case 2: DIRTY (a real conflict — the HEL-412/HEL-703 incident shape) ---
REPO2="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"DIRTY","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "DIRTY" "null" > "$GH_MOCK_DIR/merge.json"
OUT2="$("$SCRIPT" "$REPO2" "some-branch" 2>&1)"; RC2=$?
check "DIRTY exits 1 (never claims clean)" "$RC2" "1"
has "DIRTY names the actual status" "$OUT2" "FAIL not mergeable: DIRTY"

# --- Case 3: CONFLICTING (mergeable field itself, not mergeStateStatus) -----
REPO3="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"UNKNOWN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "CONFLICTING" "UNKNOWN" "null" > "$GH_MOCK_DIR/merge.json"
OUT3="$("$SCRIPT" "$REPO3" "some-branch" 2>&1)"; RC3=$?
check "CONFLICTING exits 1" "$RC3" "1"
has "CONFLICTING names the mergeable field, not just mergeStateStatus" "$OUT3" "FAIL not mergeable: CONFLICTING"

# --- Case 4: BLOCKED with review required -----------------------------------
REPO4="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"BLOCKED","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "BLOCKED" "REVIEW_REQUIRED" > "$GH_MOCK_DIR/merge.json"
OUT4="$("$SCRIPT" "$REPO4" "some-branch" 2>&1)"; RC4=$?
check "BLOCKED+REVIEW_REQUIRED exits 1" "$RC4" "1"
has "BLOCKED+REVIEW_REQUIRED names branch protection" "$OUT4" "branch protection requires human review"

# --- Case 5: UNKNOWN mergeability forever -> fails closed, not a pass ------
REPO5="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"UNKNOWN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "UNKNOWN" "UNKNOWN" "null" > "$GH_MOCK_DIR/merge.json"
OUT5="$("$SCRIPT" "$REPO5" "some-branch" 2>&1)"; RC5=$?
check "UNKNOWN timeout exits 1 (never silently passes)" "$RC5" "1"
has "UNKNOWN timeout names the state" "$OUT5" "mergeability not yet determined"

# --- Case 6: gh unauthenticated/unreachable -> distinct environmental wording
REPO6="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
export GH_MOCK_FAIL=1
OUT6="$("$SCRIPT" "$REPO6" "some-branch" 2>&1)"; RC6=$?
unset GH_MOCK_FAIL
check "gh failure exits 1" "$RC6" "1"
has "gh failure worded distinctly from a real conflict" "$OUT6" "could not query"

# --- Case 7: CI still pending after the wait window -> PENDING, exit 3 -----
# (never a silent pass, and distinct from a hard FAIL — CON-159 shape).
REPO7="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"UNKNOWN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
rollup_json '[{"name":"backend","conclusion":""}]' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT7="$("$SCRIPT" "$REPO7" "some-branch" 2>&1)"; RC7=$?
check "pending CI exits 3 (re-invoke, not a failure)" "$RC7" "3"
has "pending CI reports PENDING" "$OUT7" "PENDING"

# --- Case 8: a real required CI job fails -> FAIL, not a mergeable-only view
REPO8="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"UNKNOWN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
rollup_json '[{"name":"backend","conclusion":"FAILURE"}]' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT8="$("$SCRIPT" "$REPO8" "some-branch" 2>&1)"; RC8=$?
check "failed required CI job exits 1" "$RC8" "1"
has "failed CI names the job" "$OUT8" "CI failed: backend"

# --- Case 9: CI eventually resolves across polls (exercises the poll loop,
# not a timeout=0 single-shot) — rollup-1 pending, rollup-2 green.
REPO9="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
rollup_json '[{"name":"backend","conclusion":""}]' > "$GH_MOCK_DIR/rollup-1.json"
rollup_json '[{"name":"backend","conclusion":"SUCCESS"}]' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT9="$(CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 CONCERTINO_CI_POLL_INTERVAL_SEC=1 "$SCRIPT" "$REPO9" "some-branch" 2>&1)"; RC9=$?
check "CI resolves across a real poll -> exits 0" "$RC9" "0"
has "CI resolves across a real poll -> PASS" "$OUT9" "PASS"

# --- Case 10: BEHIND is actually reconciled (real fetch+merge+push), then
# passes on the reconciled HEAD — exercises lib/pr-reconcile.sh for real,
# not just the failure branches.
REPO10="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
git -C "$REPO10" checkout -q -b bug/some-ticket/CON-999
echo "ticket" > "$REPO10/ticket.txt"
git -C "$REPO10" add -A
git -C "$REPO10" -c user.email=t@t.test -c user.name=t commit -q -m "ticket commit"
# Base advances on the real origin remote after the branch diverged.
SIBLING="$(mktemp -d)"; CLEANUP_DIRS+=("$SIBLING")
git clone -q "$(git -C "$REPO10" remote get-url origin)" "$SIBLING"
echo "sibling" > "$SIBLING/sibling.txt"
git -C "$SIBLING" add -A
git -C "$SIBLING" -c user.email=t@t.test -c user.name=t commit -q -m "sibling merge"
git -C "$SIBLING" push -q origin main
printf '{"mergeStateStatus":"BEHIND","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
# The real reconcile does `git push origin HEAD:some-branch` — origin needs
# that ref to exist for a real push to be meaningful; git allows creating it.
OUT10="$("$SCRIPT" "$REPO10" "some-branch" 2>&1)"; RC10=$?
check "BEHIND is actually reconciled then passes" "$RC10" "0"
has "reconcile result prints PASS" "$OUT10" "PASS"
MERGED_LOG="$(git -C "$REPO10" log --oneline -3)"
has "the branch actually contains the sibling's merge after reconcile" "$MERGED_LOG" "sibling merge"

# --- Case 11 (CON-122 cycle 3, MEDIUM finding 4): a CLEAN mergeable read for
# a head that ISN'T actually local HEAD (e.g. GitHub's read-after-push lag
# right after this script's own reconcile push in condition 0, still
# reflecting the PRE-push head) must NOT be trusted — this is exactly the
# gap check-merge-readiness.sh's condition 2b already closes for the
# agent-merge path via lib/pr-reconcile.sh's pr_verify_head.
REPO11="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
# Force every headRefOid query (both the mergeable query and pr_verify_head's
# own re-query) to report a SHA that is NOT this worktree's real HEAD —
# simulating GitHub still reporting the pre-push head.
echo "0000000000000000000000000000000000000000" > "$GH_MOCK_DIR/head-override"
OUT11="$("$SCRIPT" "$REPO11" "some-branch" 2>&1)"; RC11=$?
check "stale headRefOid (never matches local HEAD) exits 1, never a false PASS" "$RC11" "1"
has "stale headRefOid names the mismatch" "$OUT11" "does not match the pull request's head"

# --- Case 12 (CON-122 cycle 3, LOW finding 5): UNKNOWN mergeability
# resolves to CLEAN across a REAL poll (a nonzero recheck timeout/interval,
# using the mock's merge-N.json per-call sequencing) — case "UNKNOWN
# timeout" above only proves the timeout path with
# CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0 (a single shot), which cannot
# distinguish "polls and recovers" from "never actually polls at all".
REPO12="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
green_rollup > "$GH_MOCK_DIR/rollup.json"
merge_json "UNKNOWN" "UNKNOWN" "null" > "$GH_MOCK_DIR/merge-1.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT12="$(CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=30 CONCERTINO_MERGE_RECHECK_INTERVAL_SEC=1 "$SCRIPT" "$REPO12" "some-branch" 2>&1)"; RC12=$?
check "UNKNOWN resolves to CLEAN across a real poll -> exits 0" "$RC12" "0"
has "UNKNOWN resolves to CLEAN across a real poll -> PASS" "$OUT12" "PASS"

# ===========================================================================
# CON-207: a CI pass needs positive evidence. Cases below judge the check
# list itself; the mergeable half is always CLEAN so only the CI gate decides.
# ===========================================================================

lacks() { assert_str_lacks "$1" "$3" "$2"; }

# ci_case <rollup-json> : fresh repo + mock dir, CLEAN mergeability.
ci_case() {
  CREPO="$(new_repo)"
  GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
  printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
  printf '%s' "$1" > "$GH_MOCK_DIR/rollup.json"
  merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
}
run_ci() { OUT="$("$SCRIPT" "$CREPO" "some-branch" 2>&1)"; RC=$?; }
write_ci_config() { printf '%s' "$1" > "$CREPO/concertino.config.json"; }

# --- CON-207 case A: an empty rollup is not green ---------------------------
ci_case "$(empty_rollup)"
run_ci
check "A.1 empty rollup exits 1" "$RC" "1"
has "A.2 empty rollup says no checks are registered" "$OUT" "no CI checks are registered"
has "A.3 empty rollup says it is not a check failure" "$OUT" "not a check failure"
has "A.4 empty rollup names the config setting" "$OUT" "hasChecks"
lacks "A.5 empty rollup is not reported as a failed check" "$OUT" "CI failed"
lacks "A.6 empty rollup does not print PASS" "$OUT" "PASS"

# null rollup counts as empty
ci_case '{"statusCheckRollup":null}'
run_ci
check "A.7 null rollup exits 1" "$RC" "1"
has "A.8 null rollup says no checks are registered" "$OUT" "no CI checks are registered"

# --- case B: unparseable output and a missing key ---------------------------
ci_case 'this is not json'
run_ci
check "B.1 unparseable response exits 1" "$RC" "1"
has "B.2 unparseable response is the gh-query failure" "$OUT" "could not query PR status via gh"
ci_case '{"somethingElse":[]}'
run_ci
check "B.3 response without the key exits 1" "$RC" "1"
has "B.4 response without the key is the gh-query failure" "$OUT" "could not query PR status via gh"

# --- case C: only SKIPPED/NEUTRAL checks ------------------------------------
ci_case "$(rollup_json '[{"name":"label-update-type","conclusion":"SKIPPED"},{"name":"advisory","conclusion":"NEUTRAL"}]')"
run_ci
check "C.1 only skipped/neutral checks exits 1" "$RC" "1"
has "C.2 names the skipped check" "$OUT" "label-update-type (SKIPPED)"
has "C.3 names the neutral check" "$OUT" "advisory (NEUTRAL)"

# --- case D: cancelled legs ---------------------------------------------------
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"CANCELLED"}]')"
run_ci
check "D.1 cancelled alone exits 1" "$RC" "1"
has "D.2 cancelled alone names the leg" "$OUT" "cancelled before a result: test (16)"
has "D.3 cancelled alone says it is not a test failure" "$OUT" "not a test failure"
lacks "D.4 cancelled alone is not listed as failed" "$OUT" "CI failed"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"FAILURE"},{"name":"test (22)","conclusion":"CANCELLED"}]')"
run_ci
check "D.5 failed plus cancelled exits 1" "$RC" "1"
has "D.6 the failed leg is listed with its conclusion" "$OUT" "CI failed: test (16) (FAILURE)"
has "D.7 the cancelled leg is listed separately" "$OUT" "cancelled, no result: test (22)"
lacks "D.8 the cancelled leg is not in the failed list" "$OUT" "CI failed: test (16) (FAILURE), test (22)"

# --- case E: a running leg is named with its state ---------------------------
ci_case "$(rollup_json '[{"name":"test (16)","status":"IN_PROGRESS","conclusion":""},{"name":"test (22)","conclusion":"SUCCESS"}]')"
run_ci
check "E.1 a running leg exits 3" "$RC" "3"
has "E.2 the running leg is named with its state" "$OUT" "PENDING test (16) (IN_PROGRESS)"
ci_case "$(rollup_json '[{"context":"ci/external","state":"PENDING"}]')"
run_ci
check "E.3 a pending commit status exits 3" "$RC" "3"
has "E.4 a pending commit status is named with its state" "$OUT" "PENDING ci/external (PENDING)"
ci_case "$(rollup_json '[{"context":"ci/external","state":"SUCCESS"}]')"
run_ci
check "E.5 a successful commit status passes" "$RC" "0"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"STARTUP_FAILURE"}]')"
run_ci
check "E.6 an unknown conclusion fails closed" "$RC" "1"
has "E.7 an unknown conclusion is named as failed" "$OUT" "CI failed: test (16) (STARTUP_FAILURE)"

# --- case F: required checks --------------------------------------------------
REQ='{"ci":{"requiredChecks":["test (16)","test (22)"]}}'
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"}]')"
write_ci_config "$REQ"
run_ci
check "F.1 a required check that never appears exits 1" "$RC" "1"
has "F.2 the absent check is named" "$OUT" "required CI check not reported: test (22)"
has "F.3 the message names the config key" "$OUT" "ci.requiredChecks"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"},{"name":"test (22)","conclusion":"SKIPPED"}]')"
write_ci_config "$REQ"
run_ci
check "F.4 a required check that was skipped exits 1" "$RC" "1"
has "F.5 the skipped required check is named with its conclusion" "$OUT" "test (22) (SKIPPED)"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"},{"name":"test (22)","conclusion":"SUCCESS"},{"name":"labeler","conclusion":"SKIPPED"}]')"
write_ci_config "$REQ"
# CON-185: the branch has a recorded run, so the gate verdicts are checked and
# stderr carries no "no run recorded" note. Removed again below.
gv_start "$CREPO" GV-1 some-branch "$CREPO"
gv_verdict "$CREPO" GV-1 skeptic design CONFIRM "$(git -C "$CREPO" rev-parse HEAD)"
gv_verdict "$CREPO" GV-1 evaluator "" PASS "$(git -C "$CREPO" rev-parse HEAD)"
gv_verdict "$CREPO" GV-1 skeptic final CONFIRM "$(git -C "$CREPO" rev-parse HEAD)"
run_ci
check "F.6 every required check successful passes" "$RC" "0"
check "F.7 prints exactly PASS" "$OUT" "PASS"
rm -rf "$CREPO/.concertino"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"},{"name":"test (16)","conclusion":"SKIPPED"},{"name":"test (22)","conclusion":"SUCCESS"}]')"
write_ci_config "$REQ"
run_ci
check "F.8 a required name reported twice needs every entry successful" "$RC" "1"
has "F.9 the non-successful entry is named" "$OUT" "test (16) (SKIPPED)"
# without requiredChecks, a pass says only reported checks were seen
ci_case "$(green_rollup)"
OUT="$("$SCRIPT" "$CREPO" "some-branch" 2>"$GH_MOCK_DIR/stderr")"; RC=$?
check "F.10 green without requiredChecks passes" "$RC" "0"
check "F.11 stdout is exactly PASS" "$OUT" "PASS"
has "F.12 stderr notes that only reported checks were seen" "$(cat "$GH_MOCK_DIR/stderr")" "only the checks reported"

# --- case G: ci.hasChecks false -----------------------------------------------
NOCI='{"ci":{"hasChecks":false}}'
ci_case "$(empty_rollup)"
write_ci_config "$NOCI"
OUT="$("$SCRIPT" "$CREPO" "some-branch" 2>"$GH_MOCK_DIR/stderr")"; RC=$?
check "G.1 declared no CI: empty list passes" "$RC" "0"
check "G.2 declared no CI: stdout is exactly PASS" "$OUT" "PASS"
has "G.3 declared no CI: stderr says no CI was checked" "$(cat "$GH_MOCK_DIR/stderr")" "no CI was checked"
ci_case "$(rollup_json '[{"name":"build","conclusion":"FAILURE"}]')"
write_ci_config "$NOCI"
run_ci
check "G.4 declared no CI: a failed check still fails" "$RC" "1"
has "G.5 declared no CI: the failed check is named" "$OUT" "CI failed: build"
ci_case "$(rollup_json '[{"name":"build","status":"IN_PROGRESS","conclusion":""}]')"
write_ci_config "$NOCI"
run_ci
check "G.6 declared no CI: a running check is still pending" "$RC" "3"
ci_case "$(rollup_json '[{"name":"build","conclusion":"CANCELLED"}]')"
write_ci_config "$NOCI"
run_ci
check "G.7 declared no CI: a cancelled check still fails" "$RC" "1"
ci_case "$(rollup_json '[{"name":"label-update-type","conclusion":"SKIPPED"}]')"
write_ci_config "$NOCI"
run_ci
check "G.8 declared no CI: only a skipped bot job passes" "$RC" "0"
has "G.9 declared no CI: the note is printed" "$OUT" "no CI was checked"
# a worktree cannot opt out: only the main checkout's config counts
ci_case "$(empty_rollup)"
git -C "$CREPO" worktree add -q -b wt-branch "$CREPO/.wt" >/dev/null 2>&1
printf '%s' "$NOCI" > "$CREPO/.wt/concertino.config.json"
OUT="$("$SCRIPT" "$CREPO/.wt" "some-branch" 2>&1)"; RC=$?
check "G.10 a worktree's own config cannot declare no CI" "$RC" "1"
has "G.11 the repo is treated as having CI" "$OUT" "no CI checks are registered"
ci_case "$(empty_rollup)"
git -C "$CREPO" worktree add -q -b wt-branch "$CREPO/.wt" >/dev/null 2>&1
write_ci_config "$NOCI"
OUT="$("$SCRIPT" "$CREPO/.wt" "some-branch" 2>&1)"; RC=$?
check "G.12 the main checkout's config applies from a worktree" "$RC" "0"

# --- case H: invalid or unreadable config -------------------------------------
ci_case "$(green_rollup)"
write_ci_config '{ not json'
run_ci
check "H.1 malformed config exits 1" "$RC" "1"
has "H.2 malformed config names the file" "$OUT" "concertino.config.json"
ci_case "$(green_rollup)"
write_ci_config '{"ci":{"hasChecks":false,"requiredChecks":["test (16)"]}}'
run_ci
check "H.3 hasChecks false with required checks exits 1" "$RC" "1"
has "H.4 the conflict is named" "$OUT" "hasChecks"
ci_case "$(green_rollup)"
write_ci_config '{"ci":{"requiredChecks":["test (16)"],"extra":1}}'
run_ci
check "H.5 an unknown ci key exits 1" "$RC" "1"
ci_case "$(green_rollup)"
write_ci_config '{"ci":{"requiredChecks":[" test (16)"]}}'
run_ci
check "H.6 a required name with leading whitespace exits 1" "$RC" "1"
has "H.6b the whitespace rule is what refused it" "$OUT" "must not start or end with whitespace"
ci_case "$(green_rollup)"
write_ci_config '{"ci":{"hasChecks":"no"}}'
run_ci
check "H.7 a non-boolean hasChecks exits 1" "$RC" "1"

# --- case I: checks register during the wait ----------------------------------
ci_case "$(empty_rollup)"
green_rollup > "$GH_MOCK_DIR/rollup-2.json"
CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=30 run_ci
check "I.1 checks that register during the wait pass" "$RC" "0"
check "I.2 the list was read again after the empty one" "$(cat "$GH_MOCK_DIR/rollupcalls")" "2"

# --- case J: the wait always ends ---------------------------------------------
ci_case "$(empty_rollup)"
START=$SECONDS
CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=2 run_ci
TOOK=$((SECONDS - START))
check "J.1 nothing registered ends in exit 1" "$RC" "1"
has "J.2 the message states the wait" "$OUT" "after 2s"
if [ "$TOOK" -le 6 ]; then ok "J.3 it ended within the register limit"; else bad "J.3 it ended within the register limit" "took ${TOOK}s"; fi
ci_case "$(rollup_json '[{"name":"test (16)","status":"IN_PROGRESS","conclusion":""}]')"
START=$SECONDS
CONCERTINO_CI_WAIT_TIMEOUT_SEC=2 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=30 run_ci
TOOK=$((SECONDS - START))
check "J.4 checks running past the overall limit exit 3" "$RC" "3"
has "J.5 the running check is named" "$OUT" "PENDING test (16) (IN_PROGRESS)"
if [ "$TOOK" -ge 2 ] && [ "$TOOK" -le 8 ]; then ok "J.6 it waited for the overall limit"; else bad "J.6 it waited for the overall limit" "took ${TOOK}s"; fi
# a check ran, then nothing is left to judge: the overall limit ends the wait
# before the register limit does, so this is "come back", not a failure
ci_case "$(empty_rollup)"
rollup_json '[{"name":"test (16)","status":"IN_PROGRESS","conclusion":""}]' > "$GH_MOCK_DIR/rollup-1.json"
CONCERTINO_CI_WAIT_TIMEOUT_SEC=2 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=30 run_ci
check "J.10 overall limit reached while unsettled exits 3" "$RC" "3"
has "J.11 the unsettled reason is printed after PENDING" "$OUT" "PENDING no CI checks registered yet"
has "J.12 it says nothing is running" "$OUT" "nothing is running yet"
# the unsettled time starts over when a check runs: empty, running, empty,
# then green must pass with a 2 s register limit (without the reset the second
# empty read would already be past it)
ci_case "$(empty_rollup)"
rollup_json '[]' > "$GH_MOCK_DIR/rollup-1.json"
rollup_json '[{"name":"test (16)","status":"IN_PROGRESS","conclusion":""}]' > "$GH_MOCK_DIR/rollup-2.json"
rollup_json '[]' > "$GH_MOCK_DIR/rollup-3.json"
rollup_json '[]' > "$GH_MOCK_DIR/rollup-4.json"
green_rollup > "$GH_MOCK_DIR/rollup-5.json"
CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=2 run_ci
check "J.13 unsettled time restarts after a running check" "$RC" "0"
check "J.14 all five reads were needed" "$(cat "$GH_MOCK_DIR/rollupcalls")" "5"
# an unusable setting falls back to the default and says so
ci_case "$(green_rollup)"
write_ci_config '{"ci":{}}'
CONCERTINO_CI_WAIT_TIMEOUT_SEC=abc run_ci
check "J.7 a non-numeric wait setting still ends" "$RC" "0"
has "J.8 the fallback is noted" "$OUT" "CONCERTINO_CI_WAIT_TIMEOUT_SEC"
ci_case "$(green_rollup)"
CONCERTINO_CI_POLL_INTERVAL_SEC=0 run_ci
has "J.9 a zero poll interval is noted" "$OUT" "CONCERTINO_CI_POLL_INTERVAL_SEC"

# --- case K: the stale-commit route -------------------------------------------
# The branch is BEHIND, so the script merges the base and pushes. The first
# list read afterwards still describes the previous commit, all green. It must
# not count; the next read names the new commit.
KREPO="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
git -C "$KREPO" checkout -q -b bug/some-ticket/CON-998
echo "ticket" > "$KREPO/ticket.txt"
git -C "$KREPO" add ticket.txt
git -C "$KREPO" -c user.email=t@t.test -c user.name=t commit -q -m "ticket commit"
OLD_HEAD="$(git -C "$KREPO" rev-parse HEAD)"
KSIB="$(mktemp -d)"; CLEANUP_DIRS+=("$KSIB")
git clone -q "$(git -C "$KREPO" remote get-url origin)" "$KSIB"
echo "sibling" > "$KSIB/sibling.txt"
git -C "$KSIB" add sibling.txt
git -C "$KSIB" -c user.email=t@t.test -c user.name=t commit -q -m "sibling merge"
git -C "$KSIB" push -q origin main
printf '{"mergeStateStatus":"BEHIND","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
printf '{"statusCheckRollup":[{"name":"test (16)","conclusion":"SUCCESS"}],"headRefOid":"%s"}' "$OLD_HEAD" > "$GH_MOCK_DIR/rollup-1.json"
rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"}]' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT="$(CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 CONCERTINO_CI_REGISTER_TIMEOUT_SEC=30 "$SCRIPT" "$KREPO" "some-branch" 2>&1)"; RC=$?
check "K.1 after the gate's own push the run passes on the new commit" "$RC" "0"
check "K.2 the old commit's list was not accepted (a second read was needed)" "$(cat "$GH_MOCK_DIR/rollupcalls")" "2"
# the old list never goes away: the gate refuses and names both commits
KREPO2="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
printf '{"statusCheckRollup":[{"name":"test (16)","conclusion":"SUCCESS"}],"headRefOid":"1111111111111111111111111111111111111111"}' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT="$("$SCRIPT" "$KREPO2" "some-branch" 2>&1)"; RC=$?
check "K.3 a list for another commit never passes" "$RC" "1"
has "K.4 the refusal names the mismatch" "$OUT" "does not match the pull request's head"
has "K.5 the refusal names the other commit" "$OUT" "1111111111111111111111111111111111111111"
# a missing head in the response is a mismatch, not a match
KREPO3="$(new_repo)"
GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
printf '{"statusCheckRollup":[{"name":"test (16)","conclusion":"SUCCESS"}],"headRefOid":""}' > "$GH_MOCK_DIR/rollup.json"
merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
OUT="$("$SCRIPT" "$KREPO3" "some-branch" 2>&1)"; RC=$?
check "K.6 an empty head in the response never passes" "$RC" "1"

# --- case L: consuming-repo layout ---------------------------------------------
# A consuming repo gets only scripts/concertino/: no lib/config.js anywhere
# above the script. The gate must still judge, and still read the ci block.
DEPLOY="$(mktemp -d)"; CLEANUP_DIRS+=("$DEPLOY")
mkdir -p "$DEPLOY/scripts/concertino/lib"
cp "$SCRIPT" "$DEPLOY/scripts/concertino/check-pr-mergeable.sh"
cp "$SCRIPTS_DIR/lib/pr-reconcile.sh" "$SCRIPTS_DIR/lib/ci-gate.sh" "$SCRIPTS_DIR/lib/ci-rollup.cjs" "$DEPLOY/scripts/concertino/lib/"
# CON-185: the gate verdict check and what it needs (the full list).
cp "$SCRIPTS_DIR/check-gate-verdicts.sh" "$DEPLOY/scripts/concertino/"
cp "$SCRIPTS_DIR/lib/find-run.sh" "$SCRIPTS_DIR/lib/gate-verdicts.cjs" "$SCRIPTS_DIR/lib/verdict-repeats.cjs" "$SCRIPTS_DIR/lib/plan-fixes.cjs" "$SCRIPTS_DIR/lib/answer-verify.cjs" "$SCRIPTS_DIR/lib/answer-policy.json""$SCRIPTS_DIR/lib/git-child-env.sh" "$SCRIPTS_DIR/lib/stack-run.sh" "$SCRIPTS_DIR"/lib/ticket-id.{sh,cjs} "$DEPLOY/scripts/concertino/lib/"
chmod +x "$DEPLOY/scripts/concertino/check-pr-mergeable.sh" "$DEPLOY/scripts/concertino/check-gate-verdicts.sh"
ci_case "$(empty_rollup)"
OUT="$("$DEPLOY/scripts/concertino/check-pr-mergeable.sh" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "L.1 consuming-repo layout: an empty list is refused" "$RC" "1"
has "L.2 consuming-repo layout: says no checks are registered" "$OUT" "no CI checks are registered"
ci_case "$(empty_rollup)"
write_ci_config '{"ci":{"hasChecks":false}}'
OUT="$("$DEPLOY/scripts/concertino/check-pr-mergeable.sh" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "L.3 consuming-repo layout: the ci block is read" "$RC" "0"
ci_case "$(rollup_json '[{"name":"test (16)","conclusion":"SUCCESS"}]')"
write_ci_config "$REQ"
OUT="$("$DEPLOY/scripts/concertino/check-pr-mergeable.sh" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "L.4 consuming-repo layout: requiredChecks is enforced" "$RC" "1"
has "L.5 consuming-repo layout: names the absent check" "$OUT" "required CI check not reported: test (22)"

# --- case M: a broken judge is a FAIL, never a pass ------------------------------
FAKEBIN="$(mktemp -d)"; CLEANUP_DIRS+=("$FAKEBIN")
# CON-368: each fake reads its input, as the real judge does. One that exits
# without reading can give the gate's writer a broken pipe, and the gate then
# reports a failed judge.
printf '#!/usr/bin/env bash\ncat >/dev/null\necho garbage\n' > "$FAKEBIN/node"; chmod +x "$FAKEBIN/node"
ci_case "$(green_rollup)"
OUT="$(PATH="$FAKEBIN:$PATH" "$SCRIPT" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "M.1 an unexpected verdict from the judge exits 1" "$RC" "1"
has "M.2 the unexpected verdict is named" "$OUT" "unexpected verdict"
printf '#!/usr/bin/env bash\ncat >/dev/null\nexit 1\n' > "$FAKEBIN/node"
ci_case "$(green_rollup)"
OUT="$(PATH="$FAKEBIN:$PATH" "$SCRIPT" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "M.3 a judge that crashes exits 1" "$RC" "1"
has "M.4 the crash is named" "$OUT" "ci-rollup.cjs failed"
printf '#!/usr/bin/env bash\ncat >/dev/null\ntrue\n' > "$FAKEBIN/node"
ci_case "$(green_rollup)"
OUT="$(PATH="$FAKEBIN:$PATH" "$SCRIPT" "$CREPO" "some-branch" 2>&1)"; RC=$?
check "M.5 a judge with empty output exits 1" "$RC" "1"

# --- case U: --update-base (CON-236) --------------------------------------------
# upd_case <variant>: a ticket branch on a real origin; the base advances after
# the branch was cut. GitHub says CLEAN throughout, so only git ancestry shows
# that the base is missing. Sets UREPO, UORIGIN, UTIP.
upd_case() {
  UREPO="$(new_repo)"
  GH_MOCK_DIR="$(mktemp -d)"; CLEANUP_DIRS+=("$GH_MOCK_DIR"); export GH_MOCK_DIR
  UORIGIN="$(git -C "$UREPO" remote get-url origin)"
  echo "base" > "$UREPO/shared.txt"; git -C "$UREPO" add shared.txt
  git -C "$UREPO" -c user.email=t@t.test -c user.name=t commit -q -m "main: shared"
  git -C "$UREPO" push -q origin main
  git -C "$UREPO" checkout -q -b bug/some-ticket/CON-997
  if [ "$1" = "conflict" ]; then echo "ticket version" > "$UREPO/shared.txt"; git -C "$UREPO" add shared.txt
  else echo "ticket" > "$UREPO/ticket.txt"; git -C "$UREPO" add ticket.txt; fi
  git -C "$UREPO" -c user.email=t@t.test -c user.name=t commit -q -m "ticket commit"
  git -C "$UREPO" push -q origin HEAD:some-branch
  UTIP="$(git -C "$UREPO" rev-parse HEAD)"
  if [ "$1" != "contained" ]; then
    USIB="$(mktemp -d)"; CLEANUP_DIRS+=("$USIB")
    git clone -q "$UORIGIN" "$USIB"
    if [ "$1" = "conflict" ]; then echo "main version" > "$USIB/shared.txt"; git -C "$USIB" add shared.txt
    else echo "sibling" > "$USIB/sibling.txt"; git -C "$USIB" add sibling.txt; fi
    git -C "$USIB" -c user.email=t@t.test -c user.name=t commit -q -m "sibling merge"
    git -C "$USIB" push -q origin main
  fi
  printf '{"mergeStateStatus":"CLEAN","baseRefName":"main"}' > "$GH_MOCK_DIR/pre.json"
  green_rollup > "$GH_MOCK_DIR/rollup.json"
  merge_json "MERGEABLE" "CLEAN" "null" > "$GH_MOCK_DIR/merge.json"
}

upd_case moved
OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.1 --update-base merges a missing base, then passes" "$RC" "0"
has "U.2 prints PASS" "$OUT" "PASS"
has "U.3 the branch holds the sibling's merge" "$(git -C "$UREPO" log --oneline -5)" "sibling merge"
has "U.4 the branch still holds the ticket's own commit" "$(git -C "$UREPO" log --oneline -5)" "ticket commit"
check "U.5 the merged head was pushed to origin" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$(git -C "$UREPO" rev-parse HEAD)"
check "U.6 the old tip is an ancestor of the new head (a merge, not a rebase)" "$(git -C "$UREPO" merge-base --is-ancestor "$UTIP" HEAD && echo yes || echo no)" "yes"

# the same fixture without the flag changes nothing: GitHub says CLEAN
upd_case moved
OUT="$("$SCRIPT" "$UREPO" some-branch 2>&1)"; RC=$?
check "U.7 without the flag nothing is merged" "$(git -C "$UREPO" rev-parse HEAD)" "$UTIP"
check "U.8 without the flag nothing is pushed" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"

# the push is the plain, fast-forward one: a wrapper on PATH records the exact
# arguments of every git push the script makes
PUSHWRAP="$(mktemp -d)"; CLEANUP_DIRS+=("$PUSHWRAP")
REAL_GIT_BIN="$(command -v git)"
cat > "$PUSHWRAP/git" <<WEOF
#!/usr/bin/env bash
case " \$* " in *" push "*) echo "\$*" >> "$PUSHWRAP/pushes.log" ;; esac
exec "$REAL_GIT_BIN" "\$@"
WEOF
chmod +x "$PUSHWRAP/git"
upd_case moved
OUT="$(PATH="$PUSHWRAP:$PATH" "$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.21 the update still passes with the push wrapper in place" "$RC" "0"
check "U.22 exactly one push was made" "$(wc -l < "$PUSHWRAP/pushes.log" | tr -d ' ')" "1"
has "U.23 it pushes HEAD to the branch" "$(cat "$PUSHWRAP/pushes.log")" "push origin HEAD:some-branch"
check "U.24 it is not a force push" "$(grep -cE -- '(^| )(--force|-f|--force-with-lease|\+HEAD)' "$PUSHWRAP/pushes.log")" "0"
check "U.25 and the branch tip is not rewritten: the old tip is an ancestor of the pushed head" "$(git --git-dir="$UORIGIN" merge-base --is-ancestor "$UTIP" some-branch && echo yes || echo no)" "yes"

# contained: the flag does nothing
upd_case contained
OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.9 --update-base on a head that has the base passes" "$RC" "0"
check "U.10 and leaves the head alone" "$(git -C "$UREPO" rev-parse HEAD)" "$UTIP"
check "U.11 and pushes nothing" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"

# conflict: aborted, nothing pushed, a human is needed
upd_case conflict
OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.12 a conflicting base exits 1" "$RC" "1"
has "U.13 says a human must resolve it" "$OUT" "hit conflicts, needs human resolution"
check "U.14 the branch tip is untouched" "$(git -C "$UREPO" rev-parse HEAD)" "$UTIP"
check "U.15 the aborted merge leaves no merge state" "$([ -f "$UREPO/.git/MERGE_HEAD" ] && echo present || echo absent)" "absent"
check "U.16 nothing was pushed" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"

# not OPEN: the base holds the PR's own landing, so ancestry says "moved", but
# nothing may be merged or pushed into a merged or closed PR's branch
for st in MERGED CLOSED; do
  upd_case moved
  echo "$st" > "$GH_MOCK_DIR/state"
  BEFORE_FETCH="$(git -C "$UREPO" rev-parse refs/remotes/origin/main)"
  OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
  check "U.30 ($st) --update-base exits 1" "$RC" "1"
  has "U.31 ($st) says the pull request is already $st" "$OUT" "already $st"
  check "U.32 ($st) nothing was fetched" "$(git -C "$UREPO" rev-parse refs/remotes/origin/main)" "$BEFORE_FETCH"
  check "U.33 ($st) the branch tip is untouched" "$(git -C "$UREPO" rev-parse HEAD)" "$UTIP"
  check "U.34 ($st) origin's branch did not move" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"
done
upd_case moved
touch "$GH_MOCK_DIR/state-missing"
OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.35 a missing state refuses" "$RC" "1"
has "U.36 says the state is missing" "$OUT" "state is missing"
check "U.37 and origin's branch did not move" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"

# the push failed after the local merge: the next call pushes it (fast-forward,
# never forced)
FAILPUSH="$(mktemp -d)"; CLEANUP_DIRS+=("$FAILPUSH")
cat > "$FAILPUSH/git" <<WEOF
#!/usr/bin/env bash
case " \$* " in *" push "*) echo "\$*" >> "$FAILPUSH/pushes.log"; [ -f "$FAILPUSH/allow" ] || { echo "remote: rejected" >&2; exit 1; } ;; esac
exec "$REAL_GIT_BIN" "\$@"
WEOF
chmod +x "$FAILPUSH/git"
upd_case moved
OUT="$(PATH="$FAILPUSH:$PATH" "$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.40 a failed push exits 1" "$RC" "1"
check "U.41 origin's branch is still the old tip" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"
touch "$FAILPUSH/allow"
OUT="$(PATH="$FAILPUSH:$PATH" "$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.42 the next call pushes the merge and passes" "$RC" "0"
check "U.43 origin's branch is the local head" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$(git -C "$UREPO" rev-parse HEAD)"
check "U.44 the push was not forced" "$(grep -cE -- '(^| )(--force|-f|--force-with-lease|\+HEAD)' "$FAILPUSH/pushes.log")" "0"
# a head that has the base and is NOT a merge is never pushed by the repair
upd_case contained
echo more > "$UREPO/more.txt"; git -C "$UREPO" add more.txt; git -C "$UREPO" -c user.email=t@t.test -c user.name=t commit -q -m "unpushed work"
OUT="$("$SCRIPT" "$UREPO" some-branch --update-base 2>&1)"; RC=$?
check "U.45 plain unpushed work is not pushed by --update-base" "$(git --git-dir="$UORIGIN" rev-parse some-branch)" "$UTIP"

# arguments
upd_case contained
OUT="$("$SCRIPT" "$UREPO" some-branch --force 2>&1)"; RC=$?
check "U.17 an unknown flag is refused" "$RC" "1"
has "U.18 names the flag" "$OUT" "unknown argument: --force"
OUT="$("$SCRIPT" "$UREPO" some-branch extra 2>&1)"; RC=$?
check "U.19 a third positional argument is refused" "$RC" "1"
check "U.20 no gh call was made for a refused argument" "$([ -f "$GH_MOCK_DIR/mergecalls" ] || [ -f "$GH_MOCK_DIR/rollupcalls" ] && echo called || echo none)" "none"

echo "check-pr-mergeable.sh: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
