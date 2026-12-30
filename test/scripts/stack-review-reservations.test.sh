#!/usr/bin/env bash
# CON-323: the security review of the PR-stack path, part 4: reservations, a person's no and a refusal passed on.
# The stack path must never ask less than the single-ticket path; design.md's
# table "Every condition of the single path, and the stack's" names the cases
# of the stack-review-*.test.sh files. See lib/stack-world.sh for the scratch
# world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-review.sh"

echo "19: a reservation outlives a fix (fourth final review)"
last_free() { jq -r 'select(.kind == "stack.offer") | .agent_merge' "$RUNS/$1/events.jsonl" | tail -n 1; }
keeps() { # <label> <ticket>: a plain true is refused and records nothing
  local before; before="$(events_of "$2" stack.offer)"
  offer "$2" true
  check "$1: a plain true is refused" "$RC" "1"
  has "$1: names the ticket" "$2 is reserved" "$ERR"
  has "$1: says what lifts it" "released" "$ERR"
  check "$1: no new offer, still reserved" "$(events_of "$2" stack.offer):$(last_free "$2")" "$before:false"
}
fresh
offer CON-2 false
keeps "U1 reserved" CON-2
merge STACK-1
refused "U2 and the merge still refuses" 5 "RESERVED CON-2"
fix_member CON-2 two.txt "two fixed" pass
keeps "U3 reserved, with a fix" CON-2
merge STACK-1
check "U4 the merge still refuses" "$([ "$RC" -ne 0 ] && echo refused):$(merge_calls)" "refused:0"
has "U4.1 naming the reservation" "RESERVED CON-2" "$ERR"
offer CON-2 false
check "U5 false again works and stays reserved" "$RC:$(last_free CON-2)" "0:false"
keeps "U5.1" CON-2
offer CON-2 released
check "U6 released works" "$RC:$(last_free CON-2)" "0:true"
offer CON-2 true
check "U7 and a later plain true works" "$RC:$(last_free CON-2)" "0:true"
done_world
# a stack for a human does not wash the reservation out
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1 false; offer CON-2
stack build --human CON-1 CON-2
reviews STACK-1
fix_member CON-1 one.txt "one fixed" pass
keeps "U8 in a --human stack" CON-1
offer CON-1 false
check "U8.1 false works there" "$RC" "0"
stack close STACK-1
keeps "U9 after close" CON-1
stack build CON-1 CON-2
check "U9.1 and no stack for an agent takes it" "$RC" "1"
has "U9.2 naming it" "an agent may not merge CON-1" "$ERR"
done_world
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1 true
check "U10 a first offer with true" "$RC:$(last_free CON-1)" "0:true"
offer CON-2 released
check "U11 a first offer with released" "$RC:$(last_free CON-2)" "0:true"
offer CON-1 yes
check "U12 another word refuses" "$RC:$(events_of CON-1 stack.offer)" "1:1"
has "U12.1 naming it" "'yes'" "$ERR"
chmod a-r "$RUNS/CON-1/events.jsonl"
offer CON-1 true
check "U13 an unreadable event log refuses" "$RC" "1"
has "U13.1 says so" "could not read the event log of CON-1" "$ERR"
chmod u+r "$RUNS/CON-1/events.jsonl"
check "U13.2 and records nothing" "$(events_of CON-1 stack.offer)" "1"
done_world

echo "20: a reservation outlives a restarted run (sixth evaluation, CR1)"
# a member's run started again, with its gates passed again
restart() { # <ticket>
  local wt h; wt="$(wt_of "$1")"; h="$(git -C "$wt" rev-parse HEAD)"
  emit "$1" "\"kind\":\"run.start\",\"ticket\":\"$1\",\"branch\":\"$(branch_of "$1")\",\"worktree\":\"$wt\",\"harness\":\"claude-code\""
  verdict "$1" skeptic design CONFIRM "$h" "$RUNS/$1/evidence/skeptic-design-1.md"
  verdict "$1" evaluator "" PASS "$h" "$RUNS/$1/evidence/evaluation-1.md"
}
run_end() { emit "$1" "\"kind\":\"run.end\",\"status\":\"$2\""; }
mk_world
mk_member CON-1 one.txt one
offer CON-1 false
restart CON-1
offer CON-1 true
check "A1 after a restart a plain true is refused" "$RC:$(last_free CON-1)" "1:false"
has "A1.1 naming the ticket" "CON-1 is reserved" "$ERR"
offer CON-1 false
check "A2 false works" "$RC" "0"
run_end CON-1 escalated; restart CON-1
offer CON-1 true
check "A3 a run.end that did not deliver ends nothing" "$RC" "1"
run_end CON-1 delivered; restart CON-1
offer CON-1 true
check "A4 after a delivery a plain true works" "$RC:$(last_free CON-1)" "0:true"
offer CON-1 false; offer CON-1 released; restart CON-1
offer CON-1 true
check "A5 released, then a restart, then true works" "$RC:$(last_free CON-1)" "0:true"
done_world

echo "21: a person's no on a PR is kept (sixth evaluation, CR2)"
push_foreign() { # <member index>: a person adds a commit to that stack branch
  local ref c
  ref="$(rec STACK-1 ".members[$1].ref")"
  git -C "$SEED" fetch -q origin
  c="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "origin/$ref^{tree}")" -p "origin/$ref" -m "by a person")"
  git -C "$SEED" push -q origin "$c:refs/heads/$ref"
}
person() { # <draft|changes|closed|commit> <member index>
  local n=$(($2 + 1))
  case "$1" in
    draft) gh_state --arg n "$n" '.prs[$n].isDraft = true' ;;
    changes) gh_state --arg n "$n" '.prs[$n].reviewDecision = "CHANGES_REQUESTED"' ;;
    closed) gh_state --arg n "$n" '.prs[$n].state = "CLOSED"' ;;
    commit) push_foreign "$2" ;;
  esac
}
undo() { # <kind> <member index>
  local n=$(($2 + 1))
  case "$1" in
    draft) gh_state --arg n "$n" '.prs[$n].isDraft = false' ;;
    changes) gh_state --arg n "$n" '.prs[$n].reviewDecision = null' ;;
    closed) gh_state --arg n "$n" '.prs[$n].state = "OPEN"' ;;
    commit) git --git-dir="$ORIGIN" update-ref "refs/heads/$(rec STACK-1 ".members[$2].ref")" "$(sha_of "$2")" ;;
  esac
}
pr_state() { jq -r --arg n "$1" '.prs[$n].state' "$GHD/state.json"; }
free() { echo "$(last_free CON-1):$(last_free CON-2)"; }
for kind in draft changes closed commit; do
  ready_world
  person "$kind" 0
  offers="$(events_of CON-1 stack.offer)"
  stack rebuild STACK-1
  check "H1 [$kind] rebuild refuses and keeps attempt 1" "$RC:$(rec STACK-1 .attempt)" "1:1"
  has "H1 [$kind] names the PR" "PR #1 (CON-1)" "$ERR"
  has "H1 [$kind] says a person did it" "by a person" "$ERR"
  check "H1 [$kind] the other PR is left alone" "$(pr_state 2)" "OPEN"
  check "H1 [$kind] rebuild itself reserves nothing" "$(events_of CON-1 stack.offer)" "$offers"
  undo "$kind" 0
  stack rebuild STACK-1
  check "H2 [$kind] undone on GitHub, rebuild goes on" "$RC:$(rec STACK-1 .attempt)" "0:2"
  done_world
  ready_world
  person "$kind" 0
  stack close STACK-1
  check "H3 [$kind] close works" "$RC" "0"
  has "H3 [$kind] says the ticket is now reserved" "now reserved" "$OUT"
  check "H3 [$kind] that ticket only" "$(free)" "false:true"
  offer CON-1 true
  check "H4 [$kind] a plain true is refused" "$RC" "1"
  stack build CON-1 CON-2
  check "H5 [$kind] no stack for an agent takes it" "$RC" "1"
  has "H5 [$kind] naming it" "an agent may not merge CON-1" "$ERR"
  stack build --human CON-1 CON-2
  check "H6 [$kind] a stack for a human does" "$RC" "0"
  done_world
done
ready_world
stack close STACK-1
check "H7 control: a plain close reserves nothing" "$RC:$(free)" "0:true:true"
done_world
ready_world
move_base
stack rebuild STACK-1
check "H8 control: a rebuild with no hold goes on" "$RC:$(free)" "0:true:true"
done_world

# our own half-finished commands are not a person's
for cmd in close rebuild; do
  ready_world
  echo 2 > "$GHD/close-fails"
  stack "$cmd" STACK-1
  check "H9 [$cmd] control: it stopped after closing the first PR" "$RC:$(pr_state 1):$(pr_state 2)" "1:CLOSED:OPEN"
  rm -f "$GHD/close-fails"
  stack "$cmd" STACK-1
  check "H9.1 [$cmd] run again it goes on" "$RC" "0"
  check "H9.2 [$cmd] and reserves nothing" "$(free)" "true:true"
  done_world
done
ready_world
echo 1 > "$GHD/close-fails"
stack rebuild STACK-1
check "H10 a close that failed leaves the PR open and unmarked" "$RC:$(pr_state 1):$(rec STACK-1 '.members[0].closed')" "1:OPEN:false"
rm -f "$GHD/close-fails"
person closed 0
stack rebuild STACK-1
check "H10.1 so a later close by a person counts" "$RC:$(rec STACK-1 .attempt)" "1:1"
has "H10.2 and is named" "was closed by a person" "$ERR"
done_world

# a part is already merged
for kind in draft changes closed; do
  ready_world
  web_merge 1
  stack landed STACK-1
  person "$kind" 1
  stack close STACK-1
  check "H11 [$kind] close after PARTIAL reserves the held ticket" "$RC:$(last_free CON-2)" "0:false"
  check "H11 [$kind] never the ticket that landed" "$(last_free CON-1)" "true"
  done_world
done
for kind in commit; do
  ready_world
  web_merge 1
  stack landed STACK-1
  person "$kind" 1
  stack close STACK-1
  check "H12 [$kind] after PARTIAL GitHub pushes that itself: nothing reserved" "$RC:$(last_free CON-2)" "0:true"
  done_world
done

# three tickets, the lowest merged by hand, and close stops half way through
for human in "" --human; do
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two; mk_member CON-3 three.txt three
  offer CON-1; offer CON-2; offer CON-3
  stack build $human CON-1 CON-2 CON-3
  reviews STACK-1
  stack open STACK-1
  web_merge 1
  stack landed STACK-1
  echo 3 > "$GHD/close-fails"
  stack close STACK-1
  check "H19 [${human:-agent}] control: close stopped after closing one PR" "$RC:$(pr_state 2):$(pr_state 3)" "1:CLOSED:OPEN"
  rm -f "$GHD/close-fails"
  stack close STACK-1
  check "H19.1 [${human:-agent}] repeated, it goes on" "$RC" "0"
  check "H19.2 [${human:-agent}] and reserves nothing" "$(last_free CON-1):$(last_free CON-2):$(last_free CON-3)" "true:true:true"
  done_world
done

# merge the lower one, close the upper one: "only this ticket"
for human in "" --human; do
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  stack build $human CON-1 CON-2
  reviews STACK-1
  stack open STACK-1
  web_merge 1
  person closed 1
  stack landed STACK-1
  stack close STACK-1
  check "H20 [${human:-agent}] the closed ticket is reserved, the landed one is not" "$RC:$(free)" "0:true:false"
  has "H20.1 [${human:-agent}] and it is said" "PR #2 (CON-2) was closed by a person" "$OUT"
  mk_member CON-3 three.txt three; offer CON-3
  stack build CON-2 CON-3
  check "H20.2 [${human:-agent}] no new stack for an agent takes it" "$RC" "1"
  has "H20.3 [${human:-agent}] naming it" "an agent may not merge CON-2" "$ERR"
  # and on its own: up to date, reviewed, pushed, with a green PR
  WT="$(wt_of CON-2)"
  git -C "$WT" fetch -q origin && git -C "$WT" merge -q --no-edit origin/main
  H="$(git -C "$WT" rev-parse HEAD)"
  echo ok > "$RUNS/CON-2/evidence/skeptic-final-1.md"
  verdict CON-2 evaluator "" PASS "$H" "$RUNS/CON-2/evidence/evaluation-1.md"
  verdict CON-2 skeptic final CONFIRM "$H" "$RUNS/CON-2/evidence/skeptic-final-1.md"
  git -C "$WT" push -q origin "$(branch_of CON-2)"
  (cd "$MAIN" && gh pr create --head "$(branch_of CON-2)" --base main --title t --body-file "$W/body-CON-2.md" >/dev/null)
  gh_state --arg h "$H" '.checks[$h] = [{name: "build", conclusion: "SUCCESS"}]'
  run "$WT" "$S/check-merge-readiness.sh" "$WT" "$(branch_of CON-2)" CON-2 openspec
  check "H21 [${human:-agent}] its normal delivery is refused" "$RC" "5"
  has "H21.1 [${human:-agent}] as reserved" "RESERVED CON-2" "$ERR"
  offer CON-2 released
  run "$WT" "$S/check-merge-readiness.sh" "$WT" "$(branch_of CON-2)" CON-2 openspec
  check "H21.2 [${human:-agent}] control: freed by the owner, it passes" "$RC:$OUT" "0:PASS"
  done_world
done
ready_world
gh_state '.stacks["3"].open = false'
push_foreign 0; push_foreign 1
plain_merge 1
stack close STACK-1
check "H13 after a merge by hand at another head, a commit reserves nothing" "$RC:$(last_free CON-2)" "0:true"
done_world

# a stack that a human merges rebuilds, and the hold is kept for later
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build --human CON-1 CON-2
# fixed inside the stack, so its own evaluator has not seen the new head
fix_member CON-1 one.txt "one fixed"
offer CON-1
stack rebuild STACK-1
reviews STACK-1
stack open STACK-1
person draft 0
stack rebuild STACK-1
check "H14 the rebuild of a --human stack goes on" "$RC" "0"
check "H14.1 and reserves the held ticket" "$(free)" "false:true"
stack rebuild STACK-1
check "H15 a second rebuild works with the ticket fixed inside the stack" "$RC" "0"
stack close STACK-1
stack build CON-1 CON-2
check "H16 a later stack for an agent refuses it" "$RC" "1"
done_world

# an answer that does not say
for field in isDraft reviewDecision headRefOid; do
  ready_world
  echo "$field" > "$GHD/drop-field"
  for cmd in rebuild close; do
    stack "$cmd" STACK-1
    check "H17 [$field, $cmd] a missing field refuses" "$RC" "1"
    has "H17 [$field, $cmd] says so" "not known whether a person holds it" "$ERR"
    check "H17 [$field, $cmd] no PR is closed" "$(pr_state 1):$(pr_state 2)" "OPEN:OPEN"
  done
  rm -f "$GHD/drop-field"
  stack close STACK-1
  check "H18 [$field] control: with the field, close works" "$RC" "0"
  done_world
done

echo "22: a refusal is passed on to the next stack (sixth evaluation, CR3)"
md_of() { cat "$RUNS/$1/review/stack.md"; }
# the stack's own reviewers refuse, then the stack is closed
refuse_stack() { # <stack> <final|evaluator> <verdict> [report]
  local h rep; h="$(git -C "$(swt "$1")" rev-parse HEAD)"
  rep="${4:-$RUNS/$1/review/refusal.md}"; echo no > "$RUNS/$1/review/refusal.md"
  if [ "$2" = final ]; then verdict "$1" skeptic final "$3" "$h" "$rep"; else verdict "$1" evaluator "" "$3" "$h" "$rep"; fi
}
two_offered() {
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
}
again() { stack close "$1"; stack build CON-1 CON-2; }
two_offered; refuse_stack STACK-1 final REFUTE; again STACK-1
has "N1 the final refusal is named" "Refused in an earlier stack: STACK-1 final gate: REFUTE" "$(md_of STACK-2)"
has "N1.1 with its report, to be answered" "$RUNS/STACK-1/review/refusal.md (must be answered)" "$(md_of STACK-2)"
# STACK-2 closed before any review: the one before it is still asked
again STACK-2
has "N2 a stack without a review hides nothing" "STACK-1 final gate: REFUTE" "$(md_of STACK-3)"
reviews STACK-3; again STACK-3
lacks "N3 good reviews since: nothing is shown" "Refused in an earlier stack" "$(md_of STACK-4)"
done_world
two_offered; refuse_stack STACK-1 evaluator FAIL; again STACK-1
has "N4 an evaluator's refusal too" "STACK-1 evaluator gate: FAIL" "$(md_of STACK-2)"
done_world
two_offered; refuse_stack STACK-1 final CONFIRM "$RUNS/STACK-1/review/gone.md"; again STACK-1
has "N5 a CONFIRM without a report is called that" "final gate: CONFIRM without a valid report" "$(md_of STACK-2)"
done_world
two_offered; refuse_stack STACK-1 final REFUTE
emit STACK-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
again STACK-1
lacks "N6 control: cleared by the owner, not shown" "Refused in an earlier stack" "$(md_of STACK-2)"
done_world
two_offered; reviews STACK-1; again STACK-1
lacks "N7 control: nothing after good reviews" "Refused in an earlier stack" "$(md_of STACK-2)"
done_world
two_offered; refuse_stack STACK-1 final REFUTE; stack close STACK-1
run_end CON-1 delivered; run_end CON-2 delivered; restart CON-1; restart CON-2
offer CON-1; offer CON-2
stack build CON-1 CON-2
lacks "N8 control: a refusal of an earlier delivery is not shown" "Refused in an earlier stack" "$(md_of STACK-2)"
done_world
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
echo refuted > "$RUNS/CON-1/evidence/skeptic-final-1.md"
verdict CON-1 skeptic final REFUTE "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/skeptic-final-1.md"
fix_member CON-1 one.txt answered
restart CON-1
offer CON-1; offer CON-2
stack build CON-1 CON-2
has "N9 a member's own refusal from before a restart is shown" "Its own final gate: REFUTE" "$(md_of STACK-1)"
done_world

echo "7: what only the role texts enforce"
section() { awk -v h="$2" 'index($0, h) == 1 {f = 1; print; next} f && /^## / {exit} f' "$ROOT/core/roles/$1.md" | tr '\n' ' '; }
AUD="$(section auditor '## Auditing a stack')"
has "D1 auditor: each ticket's criteria traced on its own range" "on its own commit range" "$AUD"
has "D2 auditor: the head is recorded before the trace" "before you trace anything" "$AUD"
has "D3 auditor: only merge-stack.sh" "gh stack merge" "$AUD"
has "D4 auditor: verdicts as for one PR" "map to verdicts" "$AUD"
EV="$(section evaluator '## Reviewing a stack')"
has "D5 evaluator: one heading per ticket" "### Ticket <ID>" "$EV"
has "D6 evaluator: the gate calls once, on the top" "**once**, on the top" "$EV"
SK="$(section skeptic '## Final gate of a stack')"
has "D7 skeptic: the gates and the spot check as for one ticket" "applies unchanged" "$SK"
has "D15 skeptic: a member's own refusal must be answered" "must be answered" "$SK"
has "D10 auditor: the spot check too" "spot-check one gate" "$AUD"
has "D11 auditor: the change directory is the review directory" '`CHANGE_DIR` is the change directory' "$AUD"
has "D12 auditor: its report goes there" 'CHANGE_DIR/auditor-report.md' "$AUD"
ORC="$(section orchestrator '## Stack delivery')"
has "D8 orchestrator: a member does the constraint and squash steps" "steps 0, 0b, 1, 2 and 3" "$ORC"
has "D9 orchestrator: no member is merged into another" "never merge one member into another" "$ORC"
has "D16 orchestrator: a fault is never fixed in the stack's worktree" "Never fix a fault in the stack's worktree" "$ORC"
STEP3="$(printf '%s' "$ORC" | sed 's/.*3\. \*\*A fault:\*\*//; s/4\. \*\*Open:\*\*.*//' | tr -s ' ')"
has "D17 orchestrator: a fixed ticket keeps its reservation" 'is `false` when that event says `agent_merge: false`' "$STEP3"
has "D18 orchestrator: released only when the owner lifted it" '`released` only when the owner lifted the reservation' "$STEP3"
has "D19 orchestrator: a closed stack's worktree is removed" 'cleanup.sh --phase4' "$STEP3"
MEMBER="$(printf '%s' "$ORC" | sed 's/.*A member of a stack//; s/### The stack.*//' | tr -s ' ')"
has "D20 orchestrator: a later offer keeps what the last one said" 'Any later offer keeps what the last one said' "$MEMBER"
has "D21 orchestrator: a restart is not a new delivery" 'a restarted run is not a new delivery' "$MEMBER"
has "D22 orchestrator: a human stack is built as one again" 'with `--human` again if the closed stack had it' "$STEP3"
has "D23 orchestrator: a person's hold is a decision to ask about" 'never close the stack to get around it' "$STEP3"
has "D24 orchestrator: a reserved ticket is merged by a human, alone too" 'merged by a human, in a normal delivery too' "$STEP3"
has "D25 skeptic: an earlier stack's refusal must be answered too" 'Refused in an earlier stack' "$SK"
has "D26 auditor: RESERVED from the single path is for a human" '| 5 | `PROTECTED ...` or `RESERVED ...` |' "$(tr '\n' ' ' < "$ROOT/core/roles/auditor.md")"
has "D27 auditor: the exit 5 text names it" 'A `RESERVED <ticket>` line' "$(tr '\n' ' ' < "$ROOT/core/roles/auditor.md")"
has "D28 auditor: and for a stack" 'RESERVED' "$AUD"
has "D29 orchestrator: a refused ticket's report goes to its executor and skeptic" 'give that report to its executor as `EVALUATION_REPORT_PATH`, and name it to its final skeptic' "$STEP3"
ORC1="$(printf '%s' "$ORC" | tr -s ' ')"
has "D30 orchestrator: the stack's id is never used as a ticket" '`STACK-<n>` is not a ticket' "$ORC1"
has "D31 orchestrator: a resumed stack run checks with the members' ids" "run the dispatch check for each member" "$ORC1"
has "D35 orchestrator: close before a leftover ticket goes alone" 'close the stack before a leftover ticket is delivered on its own' "$ORC1"
has "D36 orchestrator: only landed members get Phase 4" 'Phase 4 only for every member that **landed**' "$ORC1"
has "D36.1 and why" 'ends its reservation' "$ORC1"
has "D37 orchestrator: released comes after close" '`released` comes after `stack.sh close`, not before' "$ORC1"
has "D38 orchestrator: after an ESCALATE a human merges this stack" 'After an auditor'"'"'s `ESCALATE` a human merges this stack, also after a rebuild' "$ORC1"
has "D38.1 and the next skeptic hears of it" "name its report to the next stack's skeptic" "$ORC1"
has "D39 orchestrator: an open stack is never marked dead" 'Never mark an open stack'"'"'s run `abandoned-stale`' "$ORC1"
has "D41 orchestrator: a stack's follow-up has a member as origin" 'A follow-up is filed with the member it came from as its origin' "$ORC1"
has "D42 orchestrator: what ends a stack" 'only `close` or a whole landing ends it' "$ORC1"
has "D40 orchestrator: a stopped open is run again first" 'run `open` again before `close` or `rebuild`' "$ORC1"
for pair in "evaluator:D32:$EV" "skeptic:D33:$SK" "auditor:D34:$AUD"; do
  IFS=: read -r role label text <<< "$pair"
  has "$label $role: the stack's id is never read from the ticket provider" 'never read it from the ticket provider' "$(printf '%s' "$text" | tr -s ' ')"
done
STEP6="$(printf '%s' "$ORC" | sed 's/.*6\. \*\*Merge\.\*\*//; s/7\. \*\*After a human.*//')"
has "D13 orchestrator: step 6 hands the auditor the review directory" "CHANGE_DIR=<review directory>" "$STEP6"
has "D14 orchestrator: a fix is offered again with the offer's own title and body" "last \`stack.offer\` event" "$ORC"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
