#!/usr/bin/env bash
# Shell tests for the gate-verdict assertion (CON-185, CON-281): which recorded
# verdicts a run needs before a PR and before a merge, through the one script
# check-gate-verdicts.sh and through its three callers.
#
# `gh` is a stub on PATH, so no test touches a real PR. Git is real, in scratch
# repos made by lib/gate-run.sh.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/gate-run.sh"

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# CONCERTINO_TEST_SCRIPTS_DIR points at another copy of core/scripts (mutation runs).
SCRIPTS_DIR="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
# has <name> <text> <needle>: the needle is in the text.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_str_has "$1" "$3" "$2"; }
lacks(){ assert_str_lacks "$1" "$3" "$2"; }

echo "gate verdict assertion (CON-185, CON-281)"

export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0
export CONCERTINO_CI_POLL_INTERVAL_SEC=1
export CONCERTINO_CI_REGISTER_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_INTERVAL_SEC=1

# A `gh` that answers every `pr view` with one superset document: a clean,
# green PR whose head is the calling worktree's HEAD. Every call is logged.
MOCKBIN="$(mktemp -d)"
GH_MOCK_DIR="$(mktemp -d)"; export GH_MOCK_DIR
cat > "$MOCKBIN/gh" <<'GHEOF'
#!/usr/bin/env bash
echo "$*" >> "$GH_MOCK_DIR/calls.log"
if [ "${1:-}" = "pr" ] && [ "${2:-}" = "view" ]; then
  jq -nc --arg h "$(git rev-parse HEAD 2>/dev/null)" \
    '{mergeable:"MERGEABLE",mergeStateStatus:"CLEAN",reviewDecision:null,headRefOid:$h,
      baseRefName:"main",state:"OPEN",statusCheckRollup:[{name:"build",conclusion:"SUCCESS"}]}'
  exit 0
fi
echo '{}'
GHEOF
chmod +x "$MOCKBIN/gh"
export PATH="$MOCKBIN:$PATH"

T_N=0
# fresh_run <full|start|none>: sets REPO, WT, BRANCH, TICKET, HEAD for a new run.
fresh_run() {
  T_N=$((T_N + 1))
  TICKET="GV-$T_N"; BRANCH="feature/x/GV-$T_N"
  REPO="$(gv_repo)"
  WT="$(gv_worktree "$REPO" "$BRANCH")"
  HEAD="$(git -C "$WT" rev-parse HEAD)"
  case "${1:-full}" in
    full)  gv_full_run "$REPO" "$TICKET" "$BRANCH" "$WT" ;;
    start) gv_start "$REPO" "$TICKET" "$BRANCH" "$WT" ;;
  esac
}

run_phase()    { ERR="$( (cd "$WT" && "$SCRIPTS_DIR/assert-phase.sh" delivery "$WT" "$BRANCH" "$TICKET") 2>&1 >/dev/null)"; RC=$?; }
run_mergeable(){ ERR="$( (cd "$WT" && "$SCRIPTS_DIR/check-pr-mergeable.sh" "$WT" "$BRANCH") 2>&1 >/dev/null)"; RC=$?; }
run_ready()    { ERR="$( (cd "$WT" && "$SCRIPTS_DIR/check-merge-readiness.sh" "$WT" "$BRANCH" "$TICKET" openspec) 2>&1 >/dev/null)"; RC=$?; }

# refused <name> : the caller exited non-zero.
refused() { if [ "$RC" -ne 0 ]; then ok "$1 refuses (exit $RC)"; else bad "$1 refuses" "exited 0: $ERR"; fi; }

echo "callers: a run with every verdict passes (control)"
fresh_run full
run_phase;     check "C0.1 assert-phase delivery passes" "$RC" "0"
run_mergeable; check "C0.2 check-pr-mergeable passes" "$RC" "0"
run_ready;     check "C0.3 check-merge-readiness passes" "$RC" "0"

echo "callers: HEL-1099, a log with only run.start"
fresh_run start
for caller in phase mergeable ready; do
  "run_$caller"
  refused "C1 $caller"
  has "C1 $caller names the design gate" "$ERR" "gate=design"
  has "C1 $caller names the evaluator" "$ERR" "evaluator gate not passed"
  has "C1 $caller names the final gate" "$ERR" "gate=final"
done

echo "readiness: HEL-1139, no design verdict"
fresh_run start
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_ready
refused "C2"
has "C2.1 names the design gate" "$ERR" "gate=design"
lacks "C2.2 does not name the final gate" "$ERR" "gate=final"

echo "readiness: a design CONFIRM is not a final CONFIRM"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
run_ready
refused "C3"
has "C3.1 names the final gate" "$ERR" "gate=final"
lacks "C3.2 does not name the design gate" "$ERR" "gate=design"

echo "readiness: verdicts from before the last run.start"
fresh_run full
gv_start "$REPO" "$TICKET" "$BRANCH" "$WT"
run_ready
refused "C4"
has "C4.1 says they were recorded before this run started" "$ERR" "recorded before this run started"

echo "readiness: a verdict whose report is missing"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$REPO/.concertino/runs/$TICKET/evidence/openspec/changes/x/gone.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_ready
refused "C5"
has "C5.1 names the design gate" "$ERR" "gate=design"
has "C5.2 says the report is missing" "$ERR" "report missing"

echo "readiness: proceed-to-delivery with no final verdict"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_answer "$REPO" "$TICKET" proceed-to-delivery
run_ready
refused "C6"
has "C6.1 names the final gate" "$ERR" "gate=final"


# ---------------------------------------------------------------------------
# The script itself, called directly.
# ---------------------------------------------------------------------------
GV="$SCRIPTS_DIR/check-gate-verdicts.sh"
# run_gv [head] [base]: head defaults to the worktree's HEAD, base to origin/main.
run_gv() {
  local head="${1:-$(git -C "$WT" rev-parse HEAD)}" base="${2:-origin/main}"
  OUT="$("$GV" "$WT" "$TICKET" openspec "$head" "$base" 2>"$TMPDIR/gv.err")"
  RC=$?
  ERR="$(cat "$TMPDIR/gv.err")"
}
count_lines() { al_grep_count_str "$1" -e "$2"; }
RUNDIR() { printf '%s/.concertino/runs/%s' "$REPO" "$TICKET"; }

echo "script: what counts as a verdict"
fresh_run full
run_gv
check "G1 a complete run passes, exit" "$RC" "0"
check "G1.1 prints exactly PASS" "$OUT" "PASS"
check "G1.2 and nothing on stderr" "$ERR" ""

fresh_run start
run_gv
check "G2 only run.start: exit 1" "$RC" "1"
check "G2.1 names all three gates in one run" "$(count_lines "$ERR" '^FAIL ')" "3"
has "G2.2 design" "$ERR" "gate=design verdict: MISSING"
has "G2.3 evaluator" "$ERR" "evaluator gate not passed"
has "G2.4 final" "$ERR" "gate=final verdict: MISSING"

fresh_run none
run_gv
check "G3 no event log: exit 1" "$RC" "1"
check "G3.1 names all three gates" "$(count_lines "$ERR" 'no event log at')" "3"

fresh_run none
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
run_gv
check "G4 verdicts and no run.start: exit 1" "$RC" "1"
has "G4.1 says there is no run.start" "$ERR" "no run.start in the event log"

fresh_run full
gv_verdict "$REPO" "$TICKET" skeptic design REFUTE "$HEAD"
run_gv
check "G5 a CONFIRM followed by a REFUTE of the same gate: exit 1" "$RC" "1"
has "G5.1 names the design gate and the verdict" "$ERR" "gate=design verdict: REFUTE"
check "G5.2 only that gate" "$(count_lines "$ERR" '^FAIL ')" "1"

fresh_run full
for v in BLOCKER ESCALATION; do
  gv_verdict "$REPO" "$TICKET" skeptic final "$v" "$HEAD"
  run_gv
  check "G6 a latest $v verdict refuses: exit 1" "$RC" "1"
  has "G6.1 $v is named" "$ERR" "gate=final verdict: $v"
done

fresh_run full
gv_start "$REPO" "$TICKET" "$BRANCH" "$WT"
run_gv
check "G7 verdicts of an earlier run: exit 1" "$RC" "1"
check "G7.1 all three say so" "$(count_lines "$ERR" 'recorded before this run started')" "3"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" orchestrator final CONFIRM "$HEAD"
run_gv
check "G8 a verdict emitted as orchestrator counts for nothing: exit 1" "$RC" "1"
has "G8.1 the final gate is missing" "$ERR" "gate=final verdict: MISSING"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic "" CONFIRM "$HEAD"
run_gv
check "G9 a skeptic verdict with no gate belongs to neither gate: exit 1" "$RC" "1"
has "G9.1 the final gate is missing" "$ERR" "gate=final verdict: MISSING"

fresh_run full
gv_append "$REPO" "$TICKET" 'this line is not json'
run_gv
check "G10 a torn line elsewhere does not blind the check" "$RC" "0"

echo "script: a verdict needs a report"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" none
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R1 no ref: exit 1" "$RC" "1"
has "R1.1 says no report was recorded" "$ERR" "no report recorded"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD" "$(RUNDIR)/evidence/gone.md"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R2 the report is gone: exit 1" "$RC" "1"
has "R2.1 says it is missing" "$ERR" "report missing: $(RUNDIR)/evidence/gone.md"

fresh_run start
OUTSIDE="$(mktemp -d)/report.md"; echo x > "$OUTSIDE"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$OUTSIDE"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R3 a report outside the run's record: exit 1" "$RC" "1"
has "R3.1 says so" "$ERR" "outside this run's record"

fresh_run start
mkdir -p "$(RUNDIR)/evidence"; ln -s "$OUTSIDE" "$(RUNDIR)/evidence/link.md"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$(RUNDIR)/evidence/link.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R4 a symlink out of the record: exit 1" "$RC" "1"
has "R4.1 says so" "$ERR" "outside this run's record"

fresh_run start
mkdir -p "$(RUNDIR)/evidence"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$(RUNDIR)/evidence/../../../../../../../../../../../../../../../..$OUTSIDE"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R5 a path that climbs out with ..: exit 1" "$RC" "1"
has "R5.1 says so" "$ERR" "outside this run's record"

fresh_run start
mkdir -p "$(RUNDIR)/evidence"; : > "$(RUNDIR)/evidence/empty.md"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$(RUNDIR)/evidence/empty.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R6 an empty report: exit 1" "$RC" "1"
has "R6.1 says so" "$ERR" "report is empty"

fresh_run start
mkdir -p "$(RUNDIR)/evidence/adir"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$(RUNDIR)/evidence/adir"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R7 a directory is not a report: exit 1" "$RC" "1"

# emit-event.sh upper-cases the ticket id and persist-evidence.sh does not, so
# the report may sit in a differently-cased folder of the same ticket.
fresh_run start
LOWER="$REPO/.concertino/runs/$(printf '%s' "$TICKET" | tr 'A-Z' 'a-z')/evidence/openspec/x"
mkdir -p "$LOWER"; echo r > "$LOWER/design.md"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$LOWER/design.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R8 a report in the lower-case folder of the same ticket counts" "$RC" "0"

fresh_run start
OTHER="$REPO/.concertino/runs/OTHER-9/evidence"; mkdir -p "$OTHER"; echo r > "$OTHER/design.md"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD" "$OTHER/design.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "R9 a report in another ticket's record: exit 1" "$RC" "1"
has "R9.1 says so" "$ERR" "outside this run's record"

echo "script: owner overrides"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design REFUTE "$HEAD"
gv_answer "$REPO" "$TICKET" proceed-to-execution
run_gv
has "O0 an answer line in the log clears nothing" "$ERR" "gate=design verdict: REFUTE"
gv_verified "$REPO" "$TICKET" proceed-to-execution
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "O1 design REFUTE then proceed-to-execution: exit 0" "$RC" "0"
check "O1.1 stdout is PASS" "$OUT" "PASS"
has "O1.2 reported as an owner override" "$ERR" "cleared by owner override"
has "O1.3 names the gate" "$ERR" "skeptic design gate cleared by owner override"

gv_verdict "$REPO" "$TICKET" skeptic design REFUTE "$HEAD"
run_gv
check "O2 a design verdict after the answer ends the override: exit 1" "$RC" "1"
has "O2.1 names the design gate" "$ERR" "gate=design verdict: REFUTE"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verified "$REPO" "$TICKET" proceed-to-delivery
run_gv
check "O3 proceed-to-delivery with no final verdict clears nothing: exit 1" "$RC" "1"
has "O3.1 names the final gate" "$ERR" "gate=final verdict: MISSING"

fresh_run start
gv_verified "$REPO" "$TICKET" proceed-to-execution
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "O4 proceed-to-execution with no design verdict clears nothing: exit 1" "$RC" "1"
has "O4.1 names the design gate" "$ERR" "gate=design verdict: MISSING"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final REFUTE "$HEAD"
gv_verified "$REPO" "$TICKET" proceed-to-execution
run_gv
check "O5 the design answer does not clear the final gate: exit 1" "$RC" "1"
has "O5.1 names the final gate" "$ERR" "gate=final verdict: REFUTE"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" FAIL "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
gv_verified "$REPO" "$TICKET" proceed-to-delivery
gv_verified "$REPO" "$TICKET" proceed-to-execution
run_gv
check "O6 the other gates' answers do not clear the evaluator: exit 1" "$RC" "1"
has "O6.1 names the evaluator" "$ERR" "evaluator gate not passed (latest role=evaluator verdict: FAIL)"
gv_verified "$REPO" "$TICKET" proceed-past-evaluation
run_gv
check "O6.2 proceed-past-evaluation clears it: exit 0" "$RC" "0"
has "O6.3 reported as an owner override" "$ERR" "evaluator gate cleared by owner override"

fresh_run start
gv_verified "$REPO" "$TICKET" proceed-to-delivery
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final REFUTE "$HEAD"
run_gv
check "O7 an answer from before the verdict clears nothing: exit 1" "$RC" "1"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD" none
gv_verified "$REPO" "$TICKET" proceed-to-delivery
run_gv
check "O8 a final CONFIRM with no report can be overridden: exit 0" "$RC" "0"
has "O8.1 reported as an owner override" "$ERR" "cleared by owner override (proceed-to-delivery answered after the latest role=skeptic verdict: CONFIRM)"
echo changed > "$WT/src/a.txt"
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "after the answer"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$(git -C "$WT" rev-parse HEAD)"
run_gv
check "O8.2 code added after the answer is not covered by it: exit 4" "$RC" "4"
has "O8.3 the final gate is stale" "$ERR" "STALE skeptic reviewed=${HEAD}"

echo "script: the code being shipped"
# stale_case: a run reviewed at the worktree's HEAD, then one more commit that
# changes $1 (a path in the worktree) with $2 as its content.
stale_case() {
  fresh_run full
  REVIEWED="$HEAD"
  mkdir -p "$(dirname "$WT/$1")"
  printf '%s\n' "$2" > "$WT/$1"
  git -C "$WT" add "$1"
  git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "after the review"
}

stale_case src/a.txt changed
run_gv
check "S1 code changed after the evaluator PASS: exit 4" "$RC" "4"
has "S1.1 names the evaluator and the file" "$ERR" "STALE evaluator reviewed=${REVIEWED} head=$(git -C "$WT" rev-parse HEAD) changed=src/a.txt"
has "S1.2 names the final-gate skeptic and the file" "$ERR" "STALE skeptic reviewed=${REVIEWED} head=$(git -C "$WT" rev-parse HEAD) changed=src/a.txt"
lacks "S1.3 no FAIL line" "$ERR" "FAIL "

stale_case src/a.txt changed
gv_verdict "$REPO" "$TICKET" evaluator "" FAIL "$REVIEWED"
run_gv
check "S1.4 a failing gate and moved code: exit 1, not 4" "$RC" "1"
lacks "S1.5 a gate that already fails gets no stale comparison" "$ERR" "STALE"

gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$(git -C "$WT" rev-parse HEAD)"
run_gv
check "S1.4 a new evaluator verdict clears only the evaluator: still 4" "$RC" "4"
lacks "S1.5 the evaluator is no longer named" "$ERR" "STALE evaluator"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$(git -C "$WT" rev-parse HEAD)"
run_gv
check "S1.6 a new final verdict clears it: exit 0" "$RC" "0"

stale_case openspec/changes/x/evaluation-2.md "a report written after the review"
run_gv
check "S2 a report under the planning prefix after the review passes" "$RC" "0"

stale_case src/new-file.txt "new file after the review"
run_gv
check "S3 a new file after the review: exit 4" "$RC" "4"

stale_case src/a.txt changed
git -C "$WT" -c user.email=t@t.test -c user.name=t revert --no-edit HEAD >/dev/null
run_gv
check "S4 a change and its revert: the content is the reviewed one, passes" "$RC" "0"

fresh_run full
git -C "$WT" -c user.email=t@t.test -c user.name=t reset -q --soft main
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "squashed"
run_gv
check "S5 a squash with the same content passes" "$RC" "0"

# A base merge that touches no file of this branch passes; one that changes a
# file this branch also changed is stale.
fresh_run full
echo other > "$REPO/other.txt"; git -C "$REPO" add other.txt
git -C "$REPO" -c user.email=t@t.test -c user.name=t commit -q -m "other file lands on main"
git -C "$REPO" push -q origin main
git -C "$WT" fetch -q origin main
git -C "$WT" -c user.email=t@t.test -c user.name=t merge -q --no-edit origin/main >/dev/null
run_gv
check "S6 a base merge that touches no file of this branch passes" "$RC" "0"

# The branch edits shared.txt, is reviewed there, then main edits the same file
# elsewhere and is merged in: the file this branch changed has moved.
fresh_run none
printf 'l1\nl2\nl3\nl4\nl5\n' > "$REPO/shared.txt"; git -C "$REPO" add shared.txt
git -C "$REPO" -c user.email=t@t.test -c user.name=t commit -q -m "main: shared.txt"
git -C "$REPO" push -q origin main
git -C "$WT" fetch -q origin main
git -C "$WT" -c user.email=t@t.test -c user.name=t merge -q --no-edit origin/main >/dev/null
sed -i 's/^l1/branch/' "$WT/shared.txt"
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "branch edits shared.txt"
git -C "$WT" push -q origin "$BRANCH"
gv_full_run "$REPO" "$TICKET" "$BRANCH" "$WT"
sed -i 's/^l5/main/' "$REPO/shared.txt"
git -C "$REPO" -c user.email=t@t.test -c user.name=t commit -q -am "main edits shared.txt"
git -C "$REPO" push -q origin main
git -C "$WT" fetch -q origin main
git -C "$WT" -c user.email=t@t.test -c user.name=t merge -q --no-edit origin/main >/dev/null
run_gv
check "S7 a base merge that changes a file this branch changed: exit 4" "$RC" "4"
has "S7.1 names the file" "$ERR" "changed=shared.txt"

fresh_run full
run_gv "$HEAD" "-"
check "S8 base not fetched, reviewed is the head: passes (nothing can have moved)" "$RC" "0"
stale_case src/a.txt changed
run_gv "" "-"
check "S8.1 base not fetched, reviewed is not the head: exit 4" "$RC" "4"
has "S8.2 says so" "$ERR" "could not fetch the base branch"

fresh_run full
run_gv "$(git -C "$WT" rev-parse HEAD)" "origin/no-such-branch"
check "S9 a base that does not resolve: exit 4 even when reviewed is the head" "$RC" "4"
stale_case src/a.txt changed
run_gv "" "origin/no-such-branch"
check "S9.1 a base that does not resolve, reviewed is not the head: exit 4" "$RC" "4"
has "S9.2 says so" "$ERR" "could not resolve a common ancestor"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "S10 an unknown reviewed SHA: exit 4" "$RC" "4"
has "S10.1 names it" "$ERR" "STALE evaluator reviewed SHA is unresolvable: deadbeef"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS ""
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "S11 an evaluator verdict with no head_sha: exit 4" "$RC" "4"
has "S11.1 names it" "$ERR" "STALE evaluator verdict has no recorded head_sha"

stale_case src/a.txt changed
rm "$(RUNDIR)/events.jsonl"; gv_start "$REPO" "$TICKET" "$BRANCH" "$WT"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$REVIEWED"
run_gv
check "S12 a missing gate and a stale one: exit 1, FAIL wins" "$RC" "1"
lacks "S12.1 no STALE line is printed under a FAIL" "$ERR" "STALE"

echo "script: arguments"
fresh_run full
OUT="$("$GV" "$WT" "not a ticket" openspec "$HEAD" origin/main 2>&1)"; RC=$?
check "A1 an invalid ticket id: exit 1" "$RC" "1"
OUT="$("$GV" "$WT/missing" "$TICKET" openspec "$HEAD" origin/main 2>&1)"; RC=$?
check "A2 a missing worktree: exit 1" "$RC" "1"
OUT="$("$GV" "$WT" "$TICKET" 2>&1)"; RC=$?
check "A3 too few arguments: non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
# an inherited GIT_DIR pointing elsewhere must not redirect it
OUT="$(GIT_DIR=/nonexistent "$GV" "$WT" "$TICKET" openspec "$HEAD" origin/main 2>&1)"; RC=$?
check "A4 an inherited GIT_DIR does not change the answer" "$RC" "0"

# ---------------------------------------------------------------------------
# The callers, beyond the cases above.
# ---------------------------------------------------------------------------
# A multi-part escalation records its answers in sub_answers, not answer. No
# answer line clears anything (CON-339); test/answer-gates.test.js has the
# verified multi-part answers and the order of raise and verdict (CON-216).
echo "script: a multi-part answer line in the log"
for how in string array; do
  fresh_run start
  gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
  gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
  gv_verdict "$REPO" "$TICKET" skeptic final REFUTE "$HEAD"
  gv_answer_sub "$REPO" "$TICKET" '["merge-now","proceed-to-delivery"]' "$how"
  run_gv
  check "O9 [$how] a sub answer line with the gate's option clears nothing: exit 1" "$RC" "1"
  has "O9.1 [$how] the refusal says how to clear it" "$ERR" "concertino ask"
done

echo "callers: check-pr-mergeable.sh finds the run by its branch"
fresh_run none
run_mergeable
check "B1 no run recorded for the branch: passes" "$RC" "0"
has "B1.1 says the verdicts were not checked" "$ERR" "no run is recorded for branch ${BRANCH}, so gate verdicts were not checked"

fresh_run start
LINK="$(mktemp -d)/link"; ln -s "$WT" "$LINK"
ERR="$( (cd "$WT" && "$SCRIPTS_DIR/check-pr-mergeable.sh" "$LINK" "$BRANCH") 2>&1 >/dev/null)"; RC=$?
check "B2 the worktree path written as a symlink: gates are checked" "$RC" "1"
has "B2.1 names the design gate" "$ERR" "gate=design"

fresh_run start
OTHER_WT="$(mktemp -d)/elsewhere"; mkdir -p "$OTHER_WT"
rm "$(RUNDIR)/events.jsonl"; gv_start "$REPO" "$TICKET" "$BRANCH" "$OTHER_WT"
run_mergeable
check "B3 the run names another worktree path: gates are still checked" "$RC" "1"
has "B3.1 names the design gate" "$ERR" "gate=design"

# Two runs for one branch: this worktree's run is used, not the newest.
fresh_run full
GOOD="$TICKET"
TICKET="${GOOD}9"
gv_append "$REPO" "$TICKET" '{"t":99999999999999,"kind":"run.start","ticket":"'"$TICKET"'","branch":"'"$BRANCH"'","worktree":"'"$OTHER_WT"'"}'
run_mergeable
check "B4 two runs for the branch: this worktree's complete run is the one used" "$RC" "0"

fresh_run start
BAD="$TICKET"; TICKET="${BAD}7"
gv_append "$REPO" "$TICKET" '{"t":99999999999999,"kind":"run.start","ticket":"'"$TICKET"'","branch":"'"$BRANCH"'","worktree":"'"$OTHER_WT"'"}'
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_mergeable
check "B5 this worktree's run is the incomplete one: exit 1 though a newer complete run exists" "$RC" "1"
has "B5.1 names the design gate" "$ERR" "gate=design"

# A log line that is valid JSON but no object must not hide the run.
for junk in '42' '"abc"' '[1]' 'null'; do
  fresh_run start
  printf '%s\n' "$junk" >> "$(RUNDIR)/events.jsonl"
  run_mergeable
  check "J1 a log line ${junk}: the run is still found and refused: exit 1" "$RC" "1"
  has "J1.1 names the design gate (${junk})" "$ERR" "gate=design"
done

fresh_run start
printf '%s' '{"t":9,"kind":"verd' >> "$(RUNDIR)/events.jsonl"
run_mergeable
check "J2 a torn last line: the run is still found and refused: exit 1" "$RC" "1"
has "J2.1 names the design gate" "$ERR" "gate=design"

# jq failing on a log that names the branch refuses; on another ticket's log it does not.
REALJQ="$(command -v jq)"
FAKEBIN="$(mktemp -d)"
printf '#!/usr/bin/env bash\nfor a in "$@"; do case "$a" in *BROKEN*) echo "jq: error: cannot read" >&2; exit 2;; esac; done\nexec %s "$@"\n' "$REALJQ" > "$FAKEBIN/jq"
chmod +x "$FAKEBIN/jq"
fresh_run start
BROKEN_DIR="$REPO/.concertino/runs/BROKEN-1"; mkdir -p "$BROKEN_DIR"
cp "$(RUNDIR)/events.jsonl" "$BROKEN_DIR/events.jsonl"
rm -rf "$(RUNDIR)"
PATH="$FAKEBIN:$PATH" run_mergeable
check "J3 jq fails on the log that names the branch: exit 1, not a pass" "$RC" "1"
has "J3.1 says the log could not be read" "$ERR" "could not read the event log"
has "J3.2 names the folder" "$ERR" "BROKEN-1"

fresh_run full
mkdir -p "$REPO/.concertino/runs/BROKEN-2"
printf '%s\n' '{"t":1,"kind":"run.start","ticket":"BROKEN-2","branch":"feature/other/BROKEN-2"}' > "$REPO/.concertino/runs/BROKEN-2/events.jsonl"
PATH="$FAKEBIN:$PATH" run_mergeable
check "J4 jq fails on another ticket's log: this branch is still checked and passes" "$RC" "0"

echo "callers: a stale review, with and without --update-base"
stale_case src/a.txt changed
git -C "$WT" push -q origin "$BRANCH"
run_mergeable
check "B6 stale review at check-pr-mergeable: exit 4" "$RC" "4"
has "B6.1 names the evaluator" "$ERR" "STALE evaluator"
ERR="$( (cd "$WT" && "$SCRIPTS_DIR/check-pr-mergeable.sh" "$WT" "$BRANCH" --update-base) 2>&1 >/dev/null)"; RC=$?
check "B7 with --update-base a stale review is only a note: exit 0" "$RC" "0"
has "B7.1 prints a note" "$ERR" "NOTE stale review"

stale_case src/a.txt changed
git -C "$WT" push -q origin "$BRANCH"
run_phase
check "B8 assert-phase delivery refuses a stale review" "$RC" "1"
has "B8.1 names the evaluator and the file" "$ERR" "STALE evaluator"
run_ready
check "B9 readiness: stale review exits 4" "$RC" "4"

echo "callers: a gate run again after the archive"
fresh_run full
OLD="$HEAD"
echo "second change" > "$WT/src/a.txt"
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "fix after the review"
git -C "$WT" push -q origin "$BRANCH"
NEWHEAD="$(git -C "$WT" rev-parse HEAD)"
run_phase
check "X1 code changed after the PASS: assert-phase delivery refuses" "$RC" "1"
# The reviewers run again on the archived directory; their reports are committed
# under the archive and pushed, then the same call is repeated.
ARCH="$WT/openspec/changes/archive/2026-01-01-x"; mkdir -p "$ARCH"
EVAL_REPORT="$(gv_report "$REPO" "$TICKET" evaluation-2.md)"; SK_REPORT="$(gv_report "$REPO" "$TICKET" skeptic-final-2.md)"
cp "$EVAL_REPORT" "$ARCH/evaluation-2.md"; cp "$SK_REPORT" "$ARCH/skeptic-final-2.md"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$NEWHEAD" "$EVAL_REPORT"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$NEWHEAD" "$SK_REPORT"
git -C "$WT" add openspec
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "reports under the archive"
git -C "$WT" push -q origin "$BRANCH"
run_phase
check "X2 new verdicts, reports committed under the archive: the repeated call passes" "$RC" "0"
run_ready
check "X3 and the merge readiness check passes too" "$RC" "0"

echo "structure: one rule, three callers"
for f in assert-phase.sh check-pr-mergeable.sh check-merge-readiness.sh; do
  if grep -q 'check-gate-verdicts.sh' "$SCRIPTS_DIR/$f"; then ok "T1 $f calls check-gate-verdicts.sh"; else bad "T1 $f calls check-gate-verdicts.sh" "no call"; fi
done
READERS="$(cd "$SCRIPTS_DIR" && grep -rlE "kind *===? *[\"']verdict[\"']" . | sort | tr '\n' ' ')"
check "T2 only lib/gate-verdicts.cjs reads verdict events to judge a gate" "$READERS" "./lib/gate-verdicts.cjs "
if grep -q 'stale_check' "$SCRIPTS_DIR/check-merge-readiness.sh"; then bad "T3 readiness holds no copy of the stale comparison" "stale_check found"; else ok "T3 readiness holds no copy of the stale comparison"; fi

echo "text: the limits and the reviewers' duty are written down"
README="$ROOT/core/scripts/README.md"
has "D1 the README says a commit made with -n cannot be detected" "$(cat "$README")" "Commits made with \`-n\` (\`--no-verify\`) cannot be detected"
has "D2 the README says what covers the gap" "$(cat "$README")" "run the gates themselves on the shipped"
has "D3 the README says what clears a refused gate" "$(cat "$README")" "cleared only by the owner's verified form answer"
has "D4 the README says the design verdict is not compared with the code" "$(cat "$README")" "the design verdict is not compared"
for r in skeptic evaluator; do
  has "D5 $r role: the report and the verdict are part of the job" "$(cat "$ROOT/core/roles/$r.md")" "The report file and the verdict event are part of the job"
  has "D6 $r role: a verdict in text only is no verdict" "$(cat "$ROOT/core/roles/$r.md")" "counts as no verdict"
done
ORCH="$(cat "$ROOT/core/roles/orchestrator.md")"
has "D7 orchestrator: a verdict with no record is no verdict" "$ORCH" "A verdict counts only with its record"
# CON-352: at the design gate nothing else sends an unclean CONFIRM back.
has "D7 orchestrator: a pass also needs a clean worktree" "$ORCH" "also has \`clean: true\`"
has "D8 orchestrator: never emits the verdict itself" "$ORCH" "Never emit the \`verdict\`"
has "D9 orchestrator: the design gate's three options" "$ORCH" "options=proceed-to-execution,extend-design-gate,halt"
has "D10 orchestrator: the second final skeptic split names its own options" "$ORCH" "options=proceed-to-delivery,rework-after-split,halt\`** (CON-340)"
# CON-341: the order of the reviews is `concertino next`'s (test/next-*.test.js).
has "D11 orchestrator: building and review take each step from next" "$ORCH" 'concertino next "$TICKET_ID" --json'
has "D17 orchestrator: a next that cannot be followed passes no gate" "$ORCH" "Never start a reviewer, clear a gate or go on to
delivery on your own judgement"
lacks "D18 orchestrator: the budget check over the state file is gone" "$ORCH" "check-cycle-budget"
# next and done need each agent's return, and the hook is not wired everywhere.
has "D22 orchestrator: a return the hook did not write is recorded" "$ORCH" "record its return yourself"
has "D23 orchestrator: for every child, spawned or resumed" "$ORCH" "executor, evaluator, skeptic, auditor or a stack fix's executor, spawned or resumed"
has "D24 orchestrator: where the agent id comes from then" "$ORCH" "the id the \`Agent\` call's result names"
lacks "D25 orchestrator: waiting records a return for a child of this session too" "$ORCH" "For one it did not start, check"
has "D26 orchestrator: a constraint review follows a skeptic verdict only" "$ORCH" "After each skeptic verdict"
# CON-238's list check resumes the executor on top of a next answer, which moves HEAD.
has "D27 orchestrator: the list check comes before an evaluator step of next" "$ORCH" "**List check (CON-238).** Before you carry out an evaluator"
has "D28 orchestrator: after a list fix next is asked again" "$ORCH" "then ask \`next\` again and do what it says"
has "D19 orchestrator: the guardrail names the owner's verified answer" "$ORCH" "cleared by the owner's verified form answer"
has "D20 orchestrator: step 0a uses the recorded base, not placeholders" "$ORCH" 'BASE="$REVIEW_BASE_REMOTE/$REVIEW_BASE_BRANCH"'
has "D21 README: an answer among several counts for its own question" "$(cat "$README")" "several questions counts for its own question only"
lacks "D12 orchestrator: the old no-evaluator-re-check text is gone" "$ORCH" "no evaluator re-check needed"
has "D13 orchestrator: the assertion runs before the squash" "$ORCH" "check-gate-verdicts.sh \"\$WORKTREE_PATH\" \"\$TICKET_ID\" \"<change-dir-root>\""
has "D14 orchestrator: a gate run again after the archive uses the archived directory" "$ORCH" "reviewer the **archived** change directory"
has "D15 executor: a skipped hook is disclosed" "$(cat "$ROOT/core/roles/executor.md")" "say so and"
has "D16 auditor: condition 3 is the shared assertion" "$(cat "$ROOT/core/roles/auditor.md")" "check-gate-verdicts.sh"

echo "CON-323: stack runs and offers (the stack cases against a built stack are in merge-stack.test.sh)"
# A ticket run whose run.start claims members is judged as a ticket run.
fresh_run start
sed -i 's/"kind":"run.start",/"kind":"run.start","stack":"GV-900,GV-901",/' "$REPO/.concertino/runs/$TICKET/events.jsonl"
run_gv "$WT" "$TICKET" openspec "$HEAD" origin/main
check "K1 a ticket id with a stack field: its own gates are required" "$RC" "1"
has "K1.1 the design gate" "$ERR" "gate=design verdict: MISSING"
has "K1.2 the final gate" "$ERR" "gate=final verdict: MISSING"
lacks "K1.3 no member is judged" "$ERR" "member GV-900"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
offer_gv() { ERR="$("$SCRIPTS_DIR/check-gate-verdicts.sh" "$WT" "$TICKET" openspec "$1" origin/main "$2" 2>&1 >/dev/null)"; RC=$?; }
offer_gv "$HEAD" offer
check "K2 offer mode wants no final gate" "$RC" "0"
run_gv "$WT" "$TICKET" openspec "$HEAD" origin/main
check "K2.1 control: without the mode the final gate is missing" "$RC" "1"
echo more > "$WT/later.txt"; git -C "$WT" add later.txt
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "after the evaluator"
offer_gv "$(git -C "$WT" rev-parse HEAD)" offer
check "K3 offer mode: the evaluator PASS must cover HEAD" "$RC" "4"
offer_gv "$(git -C "$WT" rev-parse HEAD)" offer-in-stack
check "K4 offer-in-stack: it need only exist" "$RC" "0"
offer_gv "$HEAD" nonsense
check "K5 an unknown mode refuses" "$RC" "1"
fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
offer_gv "$HEAD" offer-in-stack
check "K6 offer-in-stack still wants an evaluator PASS" "$RC" "1"

echo "CON-323 review, item 4: a file git would quote is still compared (single-ticket run)"
for name in 'é.txt' 'q"uote.txt' $'new\nline.txt' 'br[1].txt' ':colon.txt' 'back\slash.txt'; do
  shown="${name//$'\n'/\\n}"
  fresh_run start
  echo one > "$WT/$name"
  git -C "$WT" --literal-pathspecs add -- "$name"
  git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "add it"
  HEAD="$(git -C "$WT" rev-parse HEAD)"
  gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
  gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
  gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
  run_gv
  check "Q0 [$shown] control: the reviewed commit passes" "$RC" "0"
  echo two > "$WT/$name"
  git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "change it after the review"
  run_gv
  check "Q1 [$shown] the change is stale" "$RC" "4"
done

echo "CON-329: spec material under the planning root is reviewed source"
fresh_run start
mkdir -p "$WT/openspec/changes/x/specs/cap"
printf '## ADDED Requirements\n\n### Requirement: A\nThe tool SHALL a.\n' > "$WT/openspec/changes/x/specs/cap/spec.md"
git -C "$WT" add openspec
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -m "plan"
HEAD="$(git -C "$WT" rev-parse HEAD)"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
run_gv
check "P0 control: the reviewed commit passes" "$RC" "0"
printf 'The tool SHALL also b.\n' >> "$WT/openspec/changes/x/specs/cap/spec.md"
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "edit the delta after the review"
run_gv
check "P1 a delta edited after the final review: exit 4" "$RC" "4"
has "P1.1 names the file" "$ERR" "changed=openspec/changes/x/specs/cap/spec.md"

echo "CON-352: a passing verdict counts only from a clean worktree"
# one_bad <role> <gate> <verdict> <clean>: the other two verdicts are clean.
one_bad() {
  local role gate verdict
  fresh_run start
  while read -r role gate verdict; do
    local clean=true
    [ "$role:$gate" = "$1:$2" ] && clean="$4"
    gv_verdict "$REPO" "$TICKET" "$role" "${gate#-}" "$verdict" "$HEAD" auto "$clean"
  done <<'EOF'
skeptic design CONFIRM
evaluator - PASS
skeptic final CONFIRM
EOF
}
for spec in "skeptic design CONFIRM design" "evaluator - PASS evaluator" "skeptic final CONFIRM final"; do
  read -r role gate verdict name <<< "$spec"
  one_bad "$role" "$gate" "$verdict" false
  run_gv
  check "W1 [$name] from an unclean worktree: exit 1" "$RC" "1"
  has "W1.1 [$name] names the path" "$ERR" "the review's worktree was not clean (src/a.txt)"
  one_bad "$role" "$gate" "$verdict" none
  run_gv
  check "W2 [$name] with no worktree record: exit 1" "$RC" "1"
  has "W2.1 [$name] says so" "$ERR" "records no worktree state (an old emit-event.sh does not record it)"
  has "W2.2 [$name] says to run it again" "$ERR" "run the gate again"
done

one_bad skeptic final CONFIRM none
gv_verified "$REPO" "$TICKET" proceed-to-delivery
run_gv
check "W3 the owner's verified answer clears an unrecorded verdict" "$RC" "0"
has "W3.1 and is named as an override" "$ERR" "cleared by owner override (proceed-to-delivery answered"

fresh_run start
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD"
printf '%s\n' "$(tail -n 1 "$(gv_log "$REPO" "$TICKET")" | jq -c '.findings=[{class:"record",files:["a.md"]}]')" \
  >> "$(gv_log "$REPO" "$TICKET")"
run_gv
check "W4 a CONFIRM with record findings from a clean worktree passes" "$RC" "0"

# A report used by an unclean verdict stays used after a restart.
fresh_run start
REF="$(gv_report "$REPO" "$TICKET" reused.md)"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD" "$REF" false
gv_start "$REPO" "$TICKET" "$BRANCH" "$WT"
gv_verdict "$REPO" "$TICKET" skeptic design CONFIRM "$HEAD"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$HEAD"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$HEAD" "$REF"
run_gv
check "W4a a report used before a restart does not count: exit 1" "$RC" "1"
has "W4a.1 and says why" "$ERR" "already used"

# An offer: a CONFIRM that does not count answers nothing.
one_bad skeptic final CONFIRM false
OUT="$("$GV" "$WT" "$TICKET" openspec "$HEAD" origin/main offer 2>&1)"; RC=$?
check "W5 an offer over an unclean final CONFIRM: exit 1" "$RC" "1"
has "W5.1 says it does not count, and why" "$OUT" "a CONFIRM that does not count: the review's worktree was not clean"
gv_verified "$REPO" "$TICKET" proceed-to-delivery
echo moved > "$WT/src/a.txt"
git -C "$WT" -c user.email=t@t.test -c user.name=t commit -q -am "change it after the answer"
MOVED="$(git -C "$WT" rev-parse HEAD)"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$MOVED"
OUT="$("$GV" "$WT" "$TICKET" openspec "$MOVED" origin/main offer 2>&1)"; RC=$?
check "W6 the owner's answer does not cover the new code: exit 1" "$RC" "1"
has "W6.1 says it does not count, and why" "$OUT" \
  "a CONFIRM that does not count, and the owner's answer does not cover this code: the review's worktree was not clean (src/a.txt)"

# A stack member without the record.
fresh_run start
M1="$TICKET-1"; M2="$TICKET-2"; STACK="STACK-77"
for m in "$M1" "$M2"; do
  clean=true
  [ "$m" = "$M2" ] && clean=none
  gv_start "$REPO" "$m" "$BRANCH" "$WT"
  gv_verdict "$REPO" "$m" skeptic design CONFIRM "$HEAD" auto "$clean"
  gv_verdict "$REPO" "$m" evaluator "" PASS "$HEAD" auto "$clean"
done
gv_append "$REPO" "$STACK" "$(jq -nc --arg t "$STACK" --arg b "$BRANCH" --arg w "$WT" --arg s "$M1,$M2" \
  '{t:1,kind:"run.start",ticket:$t,role:"script",branch:$b,worktree:$w,stack:$s}')"
REF="$(gv_report "$REPO" "$STACK" review.md)"
printf '### Ticket %s\n### Ticket %s\n' "$M1" "$M2" >> "$REF"
gv_verdict "$REPO" "$STACK" evaluator "" PASS "$HEAD" "$REF"
gv_verdict "$REPO" "$STACK" skeptic final CONFIRM "$HEAD" "$REF"
OUT="$("$GV" "$WT" "$STACK" openspec "$HEAD" origin/main 2>&1)"; RC=$?
check "W7 a stack with an unrecorded member: exit 1" "$RC" "1"
has "W7.1 names the member's design gate" "$OUT" "member $M2: skeptic gate not confirmed"
has "W7.2 names the member's evaluator" "$OUT" "member $M2: evaluator gate not passed"
has "W7.3 for the record it lacks" "$OUT" "records no worktree state"
lacks "W7.4 the recorded member is not named" "$OUT" "member $M1"

echo
echo "passed: $PASS  failed: $FAIL"
[ "$FAIL" -eq 0 ]
