#!/usr/bin/env bash
# CON-323: the security review of the PR-stack path, part 2: shared guards, gate reuse and races with a merge.
# The stack path must never ask less than the single-ticket path; design.md's
# table "Every condition of the single path, and the stack's" names the cases
# of the stack-review-*.test.sh files. See lib/stack-world.sh for the scratch
# world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-review.sh"

echo "7: guards shared with the single path, seen on the stack path"
fresh
cp "$RUNS/CON-1/events.jsonl" "$W/con1"; cp "$RUNS/STACK-1/events.jsonl" "$W/stack1"
C1H="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
echo x > "$W/outside.md"
verdict CON-1 evaluator "" PASS "$C1H" "$W/outside.md"
merge STACK-1
refused "X1 a member report outside its run's record" 1 "outside this run's record"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
emit CON-1 "\"kind\":\"run.start\",\"branch\":\"$(branch_of CON-1)\",\"worktree\":\"$(wt_of CON-1)\",\"harness\":\"claude-code\""
merge STACK-1
refused "X2 a member's verdicts from before its last run.start" 1 "before this run started"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
verdict CON-1 skeptic design REFUTE "$C1H" "$RUNS/CON-1/evidence/skeptic-design-1.md"
merge STACK-1
refused "X3 a member's refuted design gate" 1 "member CON-1: skeptic gate not confirmed"
owner CON-1 proceed-to-execution
ready STACK-1
check "X3.1 the owner's answer clears it, as for one ticket" "$RC" "0"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
verdict CON-1 evaluator "" FAIL "$C1H" "$RUNS/CON-1/evidence/evaluation-1.md"
owner CON-1 proceed-to-delivery
merge STACK-1
refused "X4 another gate's answer does not clear a member's evaluator FAIL" 1 "evaluator gate not passed"
owner CON-1 proceed-past-evaluation
merge STACK-1
refused "X4.1 the owner's evaluator override does not travel into a stack" 1 "member CON-1: evaluator gate not passed"
has "X4.2 and says to deliver it alone" "deliver it as a single ticket" "$ERR"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
TOPH="$(sha_of 1)"
verdict STACK-1 skeptic final REFUTE "$TOPH" "$RUNS/STACK-1/review/skeptic-final-1.md"
merge STACK-1
refused "X5 a refuted final gate of the stack" 1 "gate=final verdict: REFUTE"
emit STACK-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
ready STACK-1
check "X5.0 an answer line in the log does not clear it" "$RC" "1"
owner STACK-1 proceed-to-delivery
ready STACK-1
check "X5.1 the owner's answer clears it" "$RC" "0"
cp "$W/stack1" "$RUNS/STACK-1/events.jsonl"
verdict STACK-1 evaluator "" PASS 1111111111111111111111111111111111111111 "$RUNS/STACK-1/review/evaluation-1.md"
merge STACK-1
refused "X6 a reviewed SHA that does not resolve" 4 "unresolvable"
offer CON-2 false
merge STACK-1
refused "X7 reserved and stale: a human merges (5 over 4)" 5 "RESERVED CON-2"
gh_state '.prs["1"].isDraft = true'
merge STACK-1
refused "X8 a failed condition and reserved: 1 over 5" 1 "is a draft"
offer CON-2 released; cp "$W/stack1" "$RUNS/STACK-1/events.jsonl"; restore
T="$(sha_of 1)"
cp "$GHD/state.json" "$W/state.ok"
gh_state --arg h "$T" '.checks[$h][-1].conclusion = "CANCELLED"'
merge STACK-1
refused "X9 a cancelled check on the newest run" 1 "cancelled"
restore; gh_state --arg h "$T" 'del(.checks[$h]) | del(.runs[$h])'
merge STACK-1
refused "X10 a PR with no checks" 1 "no CI checks are registered"
restore; gh_state --arg h "$T" '.checks[$h][-1].conclusion = "FAILURE"'
merge STACK-1
refused "X11 a failed check" 1 "CI failed"
restore; gh_state 'del(.stacks["3"])'
merge STACK-1
refused "X12 a stack GitHub cannot show" 1 "could not query the stack"
restore
merges "X1-12"
done_world

fresh
touch "$GHD/no-merge-commit"
merge STACK-1
check "X13 no merge commit from GitHub: not reported as merged, nothing recorded" "$RC:$(events_of CON-1 stack.landed)" "1:0"
has "X13.1 says what to run" "stack.sh landed STACK-1" "$ERR"
lacks "X13.2 and never says MERGED" "MERGED stack=" "$OUT"
done_world

mk_world
mk_member CON-1 one.txt one
git -C "$(wt_of CON-1)" checkout -q -b elsewhere
offer CON-1
check "X14 a worktree on another branch is not offered" "$RC:$(events_of CON-1 stack.offer)" "1:0"
done_world

echo "gate reuse (CON-264) on a stack run"
mk_world
export CTL="$(mktemp -d)"
printf '{"gates":[{"id":"unit","name":"unit","when":"always","command":"echo ran >> \\"$CTL/ran\\"; cat one.txt two.txt"}],"reuse":{"enabled":true,"ignorePaths":["openspec/changes"],"env":[],"maxAgeHours":24}}\n' \
  > "$S/gates.json"
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build CON-1 CON-2
SW="$(swt STACK-1)"
# as a role calls it: from the stack's worktree, under the stack's run id
gate() { run "$SW" "$S/run-gate.sh" "$@"; }
runs() { al_grep_count "$CTL/ran" -e ran; }
gate STACK-1 unit
check "G1 the evaluator's call runs the gate" "$RC:$(runs)" "0:1"
has "G1.1 and records it as reusable" "(reusable on this code)" "$ERR"
check "G1.2 its log is in the stack run's record" "$(ls "$RUNS/STACK-1/gate-logs" | grep -c '^unit-.*\.log$')" "1"
reviews STACK-1
gate STACK-1 unit
has "G2 after the reports in the review directory, the skeptic's call reuses it" "REUSED unit:" "$OUT"
check "G2.1 without running" "$(runs)" "1"
gate --spot-check STACK-1
has "G3 the spot check runs it again" "SPOT-CHECK PASS unit" "$OUT"
# the same content, built again
stack rebuild STACK-1
gate STACK-1 unit
has "G4 a rebuild with the same tree may reuse" "REUSED unit:" "$OUT"
N="$(runs)"
fix_member CON-1 one.txt "one, fixed"
offer CON-1
stack rebuild STACK-1
gate STACK-1 unit
check "G5 a rebuild with other content runs again" "$RC:$(runs)" "0:$((N + 1))"
lacks "G5.1 no reused answer" "REUSED" "$OUT"
has "G5.2 on the new content" "one, fixed" "$OUT"
done_world

echo "final review 1: a merge while rebuild or close runs is never lost"
# <label> <command: rebuild|close> <hook on> <nth> <merge command> <tickets that land>
merge_during() {
  ready_world
  hook_script "$W/merge.sh" "$5"
  hook_next "$3" "$4" "$W/merge.sh"
  local top; top="$(git -C "$(swt STACK-1)" rev-parse HEAD)"
  stack "$2" STACK-1
  check "$1: $2 ends non-zero" "$RC" "1"
  has "$1: names stack.sh landed" "stack.sh landed STACK-1" "$ERR"
  has "$1: and then close" "stack.sh close STACK-1" "$ERR"
  check "$1: the record and worktree are still attempt 1" "$(rec STACK-1 .attempt):$(git -C "$(swt STACK-1)" rev-parse HEAD)" "1:$top"
  rm -f "$GHD/hooks.txt"
  stack landed STACK-1
  local t
  for t in $6; do check "$1: $t has its landing record" "$(events_of "$t" stack.landed)" "1"; done
  stack close STACK-1
  check "$1: close then works" "$RC" "0"
  done_world
}
merge_during "F1 the lowest merged during rebuild" rebuild "$STACK_GET" 1 'web_merge 1' "CON-1"
merge_during "F2 all merged during rebuild" rebuild "$STACK_GET" 1 'web_merge 2' "CON-1 CON-2"
merge_during "F3 merged during close" close "$STACK_GET" 1 'web_merge 1' "CON-1"
merge_during "F4 merged after the unstack, before the close" rebuild "$UNSTACK" 1 'plain_merge 1' "CON-1"
merge_during "F5 the same during close" close "$UNSTACK" 1 'plain_merge 1' "CON-1"

ready_world
web_merge 1
stack landed STACK-1
stack close STACK-1
check "F6 control: a part that is already recorded does not stop close" "$RC" "0"
done_world

# a PR that an interrupted open never noted in the record
ready_world
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
web_merge 1
stack close STACK-1
check "F7 a merged PR missing from the record stops close" "$RC" "1"
stack landed STACK-1
check "F7.1 and landed finds and records it" "$(events_of CON-1 stack.landed)" "1"
done_world

echo "final review 2: a ticket's own refused final gate"
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
H1="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
echo refuted > "$RUNS/CON-1/evidence/skeptic-final-1.md"
verdict CON-1 skeptic final REFUTE "$H1" "$RUNS/CON-1/evidence/skeptic-final-1.md"
offer CON-1
check "Q1 a final REFUTE on the same code refuses the offer" "$RC:$(events_of CON-1 stack.offer)" "1:0"
has "Q1.1 naming the verdict" "REFUTE" "$ERR"
cp "$RUNS/CON-1/events.jsonl" "$W/con1"
verdict CON-1 skeptic final REFUTE 1111111111111111111111111111111111111111 "$RUNS/CON-1/evidence/skeptic-final-1.md"
offer CON-1
check "Q2 a refusal whose commit cannot be read refuses too" "$RC" "1"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
owner CON-1 proceed-to-delivery
offer CON-1
check "Q3 the owner's answer clears it" "$RC" "0"
offer CON-2
stack build CON-1 CON-2
check "Q3.1 and it builds" "$RC" "0"
MD="$(cat "$RUNS/STACK-1/review/stack.md")"
has "Q3.2 stack.md shows the verdict" "Its own final gate: REFUTE" "$MD"
has "Q3.3 and its report" "$RUNS/CON-1/evidence/skeptic-final-1.md" "$MD"
check "Q3.4 only for that ticket" "$(al_grep_count_str "$MD" -e 'Its own final gate')" "1"
stack close STACK-1
done_world
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
echo refuted > "$RUNS/CON-1/evidence/skeptic-final-1.md"
verdict CON-1 skeptic final REFUTE "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/skeptic-final-1.md"
stack build CON-1 CON-2
check "Q4 build checks again: refused after the offer" "$RC" "1"
has "Q4.1 naming the ticket" "CON-1" "$ERR"
fix_member CON-1 one.txt "answered" pass
offer CON-1
check "Q5 changed code is offered" "$RC" "0"
stack build CON-1 CON-2
check "Q5.1 and builds" "$RC" "0"
has "Q5.2 with the refusal shown" "Its own final gate: REFUTE" "$(cat "$RUNS/STACK-1/review/stack.md")"
done_world

echo "final review 3: reserved in the last seconds"
fresh
hook_script "$W/reserve.sh" "$(printf 'printf %q >> %q' '{"t":9,"kind":"stack.offer","agent_merge":false,"head":"'"$(git -C "$(wt_of CON-2)" rev-parse HEAD)"'"}\n' "$RUNS/CON-2/events.jsonl")"
hook_next 'api repos/{owner}/{repo}/stacks/3' 2 "$W/reserve.sh"
merge STACK-1
refused "K1 reserved after readiness, before the request" 5 "RESERVED CON-2"
done_world
fresh
hook_script "$W/reoffer.sh" "$(printf 'printf %q >> %q' '{"t":9,"kind":"stack.offer","agent_merge":true,"head":"0000000000000000000000000000000000000000"}\n' "$RUNS/CON-2/events.jsonl")"
hook_next 'api repos/{owner}/{repo}/stacks/3' 2 "$W/reoffer.sh"
merge STACK-1
refused "K2 offered again at another head in those seconds" 1 "CON-2 was offered again"
done_world

echo "final review 4: a landed ticket needs a new offer"
ready_world
web_merge 2
stack landed STACK-1
# the owner reverts it, and the branch is still there
git -C "$SEED" pull -q origin main
git -C "$SEED" rm -q one.txt; git -C "$SEED" commit -q -m "revert CON-1"; git -C "$SEED" push -q origin main
mk_member CON-3 three.txt three; offer CON-3
stack build CON-1 CON-3
check "K3 a landed ticket is not built in again" "$RC" "1"
has "K3.1 says to offer it again" "offer it again" "$ERR"
offer CON-1
stack build CON-1 CON-3
check "K4 control: with a new offer it is" "$RC" "0"
done_world

echo "final review 5: after a rebuild that was killed"
ready_world
SW="$(swt STACK-1)"; TOP="$(git -C "$SW" rev-parse HEAD)"
git -C "$SW" reset -q --hard "$(sha_of 0)"
stack rebuild STACK-1
check "K5 rebuild refuses a worktree off the recorded top" "$RC" "1"
has "K5.1 and names the command that helps" "git -C $SW reset --hard $TOP" "$ERR"
git -C "$SW" reset -q --hard "$TOP"
stack rebuild STACK-1
check "K5.2 which does" "$RC" "0"
done_world

echo "9: a final CONFIRM without a valid report answers nothing"
refuted_then_confirm() { # <report path for the CONFIRM>
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
  H1="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
  echo refuted > "$RUNS/CON-1/evidence/skeptic-final-1.md"
  verdict CON-1 skeptic final REFUTE "$H1" "$RUNS/CON-1/evidence/skeptic-final-1.md"
}
for kind in missing empty outside; do
  refuted_then_confirm
  case "$kind" in
    missing) ref="$RUNS/CON-1/evidence/gone.md" ;;
    empty) ref="$RUNS/CON-1/evidence/empty.md"; : > "$ref" ;;
    outside) ref="$W/outside.md"; echo x > "$ref" ;;
  esac
  offer CON-2
  # offered before the verdicts, so that build is what checks
  cp "$RUNS/CON-1/events.jsonl" "$W/con1"; sed -i.bak '/"gate":"final"/d' "$RUNS/CON-1/events.jsonl"
  offer CON-1
  check "R0 [$kind] control: with no final verdict at all the offer passes" "$RC" "0"
  verdict CON-1 skeptic final REFUTE "$H1" "$RUNS/CON-1/evidence/skeptic-final-1.md"
  verdict CON-1 skeptic final CONFIRM "$H1" "$ref"
  offer CON-1
  check "R1 [$kind] REFUTE then such a CONFIRM refuses the offer" "$RC" "1"
  has "R1.1 [$kind] naming the report" "report" "$ERR"
  stack build CON-1 CON-2
  check "R2 [$kind] and the build" "$RC" "1"
  has "R2.1 [$kind] for that ticket" "CON-1" "$ERR"
  check "R3 [$kind] the verdict is not shown as a clean CONFIRM" \
    "$(node "$S/lib/stack.cjs" final "$MAIN" CON-1 | cut -d' ' -f1)" "CONFIRM_without_a_valid_report"
  done_world
done
refuted_then_confirm
echo confirmed > "$RUNS/CON-1/evidence/skeptic-final-2.md"
verdict CON-1 skeptic final CONFIRM "$H1" "$RUNS/CON-1/evidence/skeptic-final-2.md"
offer CON-1; offer CON-2
check "R4 control: a CONFIRM with its report passes" "$RC" "0"
stack build CON-1 CON-2
check "R4.1 and builds" "$RC" "0"
lacks "R4.2 with nothing to answer" "Its own final gate" "$(cat "$RUNS/STACK-1/review/stack.md")"
done_world

echo "10: a pull request from a fork is never taken for ours"
# a PR from a stranger's fork with the same branch name as member <i>'s
fork_pr() { # <number> <i> <state> [head]
  gh_state --arg n "$1" --arg ref "$(rec STACK-1 ".members[$2].ref")" --arg st "$3" --arg h "${4:-$(sha_of "$2")}" '
    .prs[$n] = {number: ($n | tonumber), state: $st, headRefName: $ref, baseRefName: "main", headRefOid: $h, title: "x", body: "x",
      isDraft: false, isCrossRepository: true, mergeCommit: (if $st == "MERGED" then {oid: $h} else null end),
      mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: null}'
}
pr_state_of() { jq -r --arg n "$1" '.prs[$n].state' "$GHD/state.json"; }
unopened() {
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
  reviews STACK-1
  echo '{"prs":{},"stacks":{},"runs":{},"checks":{},"next":1,"run":1000,"requests":{}}' > "$GHD/state.json"
}
unopened
fork_pr 900 0 OPEN "$(git -C "$SEED" rev-parse HEAD)"
stack open STACK-1
check "K10 a fork PR open beside ours does not block open" "$RC" "0"
check "K10.1 ours are recorded" "$(rec STACK-1 '[.members[].pr] | map(tostring) | join(",")')" "1,2"
done_world
ready_world
# our PR of CON-1 is not in the record, and 35 fork PRs share its branch name
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
for n in $(seq 901 935); do fork_pr "$n" 0 OPEN; done
stack close STACK-1
check "K11 ours is found among many forks and closed" "$RC:$(pr_state_of 1)" "0:CLOSED"
check "K11.1 and no fork PR is touched" "$(jq -r '[.prs[] | select(.isCrossRepository and .state != "OPEN")] | length' "$GHD/state.json")" "0"
done_world
# a fork PR alone, at our very commit
for st in OPEN MERGED; do
  ready_world
  jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
  gh_state 'del(.prs["1"]) | .stacks["3"].prs = [2] | .stacks["3"].open = false'
  fork_pr 900 0 "$st"
  if [ "$st" = OPEN ]; then
    stack close STACK-1
    check "K12 a fork PR alone is not closed by us" "$RC:$(pr_state_of 900)" "0:OPEN"
    check "K12.1 nor recorded" "$(rec STACK-1 '.members[0].pr')" "null"
  else
    stack landed STACK-1
    check "K13 a merged fork PR is not our landing" "$(events_of CON-1 stack.landed):$(rec STACK-1 '.members[0].pr')" "0:null"
  fi
  done_world
done
ready_world
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
touch "$GHD/list-includes-forks"
gh_state 'del(.prs["1"]) | .stacks["3"].prs = [2] | .stacks["3"].open = false'
fork_pr 900 0 OPEN
stack close STACK-1
check "K14 even if GitHub returned a fork, it is dropped by its repository" "$RC:$(pr_state_of 900)" "0:OPEN"
done_world
refuses_close() { # <label>
  stack close STACK-1
  check "$1: close refuses" "$RC" "1"
  has "$1: says why" "$2" "$ERR"
  check "$1: nothing is closed" "$(jq -r '[.prs[] | select(.state == "CLOSED")] | length' "$GHD/state.json")" "0"
  check "$1: nothing is recorded" "$(rec STACK-1 '.members[0].pr')" "null"
}
ready_world
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
# one PR of that branch, ours by repository, and the branch is at another commit
gh_state '.prs["90"] = (.prs["1"] + {number: 90}) | del(.prs["1"]) | .stacks["3"].prs = [2] | .stacks["3"].open = false'
git --git-dir="$ORIGIN" update-ref "refs/heads/$(rec STACK-1 '.members[0].ref')" "$(origin_main)"
stack close STACK-1
check "K15 our repository's PR at another commit refuses" "$RC:$(pr_state_of 90)" "1:OPEN"
has "K15.1 says why" "another commit" "$ERR"
done_world
ready_world
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
gh_state '.prs["90"] = (.prs["1"] + {number: 90})'
refuses_close "K16 two candidates" "more than one"
done_world
ready_world
jq '.members[0].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
touch "$GHD/list-no-repo"
refuses_close "K17 an answer without the head repository" "lacks"
done_world
mk_world
mk_member CON-1 one.txt one; mk_member '#12' two.txt two
offer CON-1; offer '#12'
stack build CON-1 '#12'
reviews STACK-1
stack open STACK-1
check "K18 a ticket id that needs encoding opens" "$RC" "0"
stack open STACK-1
check "K18.1 and is adopted, not opened twice, on a repeat" "$RC:$(pr_creates)" "0:2"
jq '.members[1].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
stack open STACK-1
check "K18.2 also when the record lost it" "$RC:$(pr_creates):$(rec STACK-1 '.members[1].pr')" "0:2:2"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
