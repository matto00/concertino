#!/usr/bin/env bash
# CON-323: the security review of the PR-stack path, part 3: landing, late verdicts and a dirty worktree.
# The stack path must never ask less than the single-ticket path; design.md's
# table "Every condition of the single path, and the stack's" names the cases
# of the stack-review-*.test.sh files. See lib/stack-world.sh for the scratch
# world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-review.sh"

echo "11: landed means on the base (second final review, CR1)"
not_landed() { # <label> <ticket>
  check "$1: no landing record for $2" "$(events_of "$2" stack.landed)" "0"
  lacks "$1: $2 is not printed as landed" "LANDED ticket=$2" "$OUT"
  lacks "$1: the stack is not printed as merged" "MERGED stack=" "$OUT"
  check "$1: cleanup gets no proof for $2" "$(node "$S/lib/stack.cjs" proof "$MAIN" "$2")" ""
}
delivers_alone() { # <label> <ticket>: the free ticket, the normal way
  git -C "$(wt_of "$2")" push -q origin "$(branch_of "$2")"
  echo ok > "$RUNS/$2/evidence/skeptic-final-1.md"
  verdict "$2" skeptic final CONFIRM "$(git -C "$(wt_of "$2")" rev-parse HEAD)" "$RUNS/$2/evidence/skeptic-final-1.md"
  run "$MAIN" "$S/assert-phase.sh" delivery "$(wt_of "$2")" "$(branch_of "$2")" "$2"
  check "$1: $2 passes the normal delivery assertion" "$RC" "0"
}
# both merged: the lower into main, then the upper into the old lower branch
ready_world
plain_merge 1; plain_merge 2
LOWER="$(rec STACK-1 '.members[0].ref')"
merge STACK-1
check "Z1 merge-stack ends non-zero" "$RC" "1"
check "Z1.1 and sends no request" "$(merge_calls)" "0"
has "Z1.2 names the PR" "PR #2 (CON-2)" "$ERR"
has "Z1.3 and where it went" "$LOWER" "$ERR"
not_landed Z1 CON-2
stack landed STACK-1
check "Z2 landed ends non-zero" "$RC" "1"
has "Z2.1 names it" "PR #2 (CON-2)" "$ERR"
check "Z2.2 records the one that is on main" "$(events_of CON-1 stack.landed)" "1"
has "Z2.3 as part of the stack only" "PARTIAL stack=STACK-1 landed=CON-1 open=CON-2" "$OUT"
not_landed Z2 CON-2
stack close STACK-1
check "Z3 close works" "$RC" "0"
check "Z3.1 the free ticket still has its worktree" "$([ -d "$(wt_of CON-2)" ] && echo yes)" "yes"
mk_member CON-3 three.txt three; offer CON-3
stack build CON-2 CON-3
check "Z3.2 and is built into a new stack" "$RC" "0"
done_world
# only the upper one, into the lower branch
ready_world
LOWER="$(rec STACK-1 '.members[0].ref')"
plain_merge 2
merge STACK-1
check "Z4 merge-stack ends non-zero" "$RC:$(merge_calls)" "1:0"
not_landed Z4 CON-2
stack landed STACK-1
check "Z5 landed ends non-zero" "$RC" "1"
has "Z5.1 names the PR and the branch" "PR #2 (CON-2) was merged into $LOWER" "$ERR"
not_landed Z5 CON-2
stack rebuild STACK-1
check "Z6 rebuild refuses" "$RC:$(rec STACK-1 .attempt)" "1:1"
has "Z6.1 and names close" "stack.sh close STACK-1" "$ERR"
stack close STACK-1
check "Z7 close works" "$RC" "0"
delivers_alone Z7.1 CON-2
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "Z7.2 or both are built again" "$RC" "0"
done_world
# merged into the lower branch while close runs
ready_world
hook_script "$W/merge.sh" 'plain_merge 2'
hook_next "$STACK_GET" 1 "$W/merge.sh"
stack close STACK-1
check "Z8 a merge off main during close does not stop it" "$RC" "0"
not_landed Z8 CON-2
done_world
# the base cannot be fetched
ready_world
web_merge 2
URL="$(git -C "$MAIN" remote get-url origin)"
git -C "$MAIN" remote set-url origin "$W/gone.git"
for cmd in landed close rebuild; do
  stack "$cmd" STACK-1
  check "Z9 [$cmd] ends non-zero" "$RC" "1"
  has "Z9 [$cmd] says to run it again" "again" "$ERR"
  not_landed "Z9 [$cmd]" CON-1
done
merge STACK-1
check "Z10 merge-stack too" "$RC:$(merge_calls)" "1:1"
not_landed Z10 CON-1
check "Z10.1 nothing was abandoned" "$(events_of STACK-1 stack.abandoned)" "0"
git -C "$MAIN" remote set-url origin "$URL"
stack landed STACK-1
check "Z11 with the fetch back, landed records both" "$RC:$(events_of CON-1 stack.landed):$(events_of CON-2 stack.landed)" "0:1:1"
stack close STACK-1
check "Z11.1 and close works" "$RC" "0"
done_world
# the merge request goes through, then the fetch fails
fresh
hook_script "$W/break.sh" "git -C '$MAIN' remote set-url origin '$W/gone.git'"
hook_next 'api -X PUT repos/{owner}/{repo}/pulls/2/merge-async --input -' 1 "$W/break.sh"
merge STACK-1
check "Z12 the fetch fails after the merge: non-zero, nothing recorded" "$RC:$(events_of CON-1 stack.landed)" "1:0"
has "Z12.1 says what to run" "stack.sh landed STACK-1" "$ERR"
done_world

# merged into the branch below, and that branch is gone from GitHub
ready_world
LOWER="$(rec STACK-1 '.members[0].ref')"
plain_merge 2
git --git-dir="$ORIGIN" update-ref refs/keep/lower "refs/heads/$LOWER"
git --git-dir="$ORIGIN" update-ref -d "refs/heads/$LOWER"
stack landed STACK-1
check "Z15 with the branch below gone, landed still refuses" "$RC" "1"
has "Z15.1 and names it" "PR #2 (CON-2) was merged into $LOWER" "$ERR"
not_landed Z15 CON-2
stack close STACK-1
check "Z15.2 control: close still frees the ticket" "$RC" "0"
done_world

echo "12: landed finds the PRs itself"
ready_world
web_merge 2
jq '.members[].pr = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
stack landed STACK-1
check "Z13 with no PR in the record" "$RC:$(events_of CON-1 stack.landed):$(events_of CON-2 stack.landed)" "0:1:1"
done_world

echo "13: a member's own final verdict after the build (second final review, CR2)"
built_world() {
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
  reviews STACK-1
  H1="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
  echo verdict > "$RUNS/CON-1/evidence/skeptic-final-1.md"
}
own_final() { # <verdict> [head] [report]
  verdict CON-1 skeptic final "$1" "${2:-$H1}" "${3:-$RUNS/CON-1/evidence/skeptic-final-1.md}"
}
not_opened() { # <label>
  stack open STACK-1
  check "$1: open refuses" "$RC:$(pr_creates)" "1:0"
  has "$1: names the ticket" "CON-1" "$ERR"
  check "$1: no merge request" "$(merge_calls)" "0"
}
built_world; own_final REFUTE; not_opened "W1 a REFUTE between build and open"
stack rebuild STACK-1
check "W1.1 rebuild refuses it too: it is on the built code" "$RC" "1"
emit CON-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
stack open STACK-1
check "W2 cleared by the owner, it opens" "$RC" "0"
ready STACK-1
check "W2.1 and is ready" "$RC" "0"
merge STACK-1
check "W2.2 and merges" "$RC" "0"
done_world
built_world; own_final REFUTE "$(git -C "$SEED" rev-parse HEAD)"; not_opened "W3 a REFUTE after the build, on other code"; done_world
built_world; own_final CONFIRM "$H1" "$RUNS/CON-1/evidence/gone.md"; not_opened "W4 a CONFIRM without a report"; done_world
built_world; own_final REFUTE; own_final CONFIRM
stack open STACK-1
check "W5 control: a later valid CONFIRM passes" "$RC" "0"
done_world
fresh
echo v > "$RUNS/CON-1/evidence/skeptic-final-1.md"
verdict CON-1 skeptic final REFUTE "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/skeptic-final-1.md"
ready STACK-1
check "W6 a REFUTE before readiness fails it" "$RC" "1"
done_world
late_refute() { # <ticket> <role> <gate or ""> <verdict>: written between readiness and the request
  fresh
  echo v > "$RUNS/$1/late.md"
  local gate=""; [ -z "$3" ] || gate=",\"gate\":\"$3\""
  hook_script "$W/late.sh" "$(printf 'printf "%%s\\n" %q >> %q' "{\"t\":9999999999999,\"kind\":\"verdict\",\"role\":\"$2\"$gate,\"verdict\":\"$4\",\"head_sha\":\"0000000000000000000000000000000000000000\",\"ref\":\"$RUNS/$1/late.md\"}" "$RUNS/$1/events.jsonl")"
  hook_next "$STACK_GET" 2 "$W/late.sh"
  merge STACK-1
}
late_refute CON-1 skeptic final REFUTE
refused "W7 a member's own REFUTE after readiness" 1 "CON-1"; done_world
late_refute CON-2 evaluator "" FAIL
refused "W8 a member's evaluator FAIL after readiness" 1 "evaluator gate not passed"; done_world
late_refute STACK-1 skeptic final REFUTE
refused "W9 the stack's own REFUTE after readiness" 1 "skeptic gate not confirmed"; done_world

echo "14: asked later too"
built_world
emit CON-1 '"kind":"stack.offer","agent_merge":false,"head":"'"$H1"'"'
not_opened "Y1 reserved after the build"; done_world
built_world
emit CON-1 '"kind":"stack.offer","agent_merge":true,"head":"0000000000000000000000000000000000000000"'
not_opened "Y2 offered again at another head"; done_world
built_world
emit CON-1 '"kind":"stack.landed","stack":"STACK-9","pr":"9","commit":"x","head":"'"$H1"'"'
not_opened "Y3 landed elsewhere since the offer"; done_world
built_world
offer CON-1
stack open STACK-1
check "Y4 control: offered again unchanged, it opens" "$RC:$(pr_creates)" "0:2"
done_world
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1 false; offer CON-2
stack build --human CON-1 CON-2
reviews STACK-1
stack open STACK-1
check "Y5 control: a reserved ticket in a stack for a human opens" "$RC:$(pr_creates)" "0:2"
done_world

echo "15: controls and edges of the four late checks"
late_refute CON-1 skeptic final CONFIRM
check "W10 control: a late CONFIRM of the ticket's own does not stop the merge" "$RC:$(merge_calls)" "0:1"
done_world
fresh
own_final REFUTE "$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
merge STACK-1
refused "W11 a member's own REFUTE before readiness" 1 "CON-1"
done_world
# refused before the build, then fixed: stack.md shows it, and it can still land
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
echo refuted > "$RUNS/CON-1/evidence/skeptic-final-1.md"
own_final REFUTE "$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
fix_member CON-1 one.txt "answered" pass
offer CON-1; offer CON-2
stack build CON-1 CON-2
reviews STACK-1
stack open STACK-1
check "W12 control: a REFUTE that was fixed before the build still opens" "$RC" "0"
merge STACK-1
check "W12.1 and merges" "$RC:$(merge_calls)" "0:1"
done_world
# a refusal of the very code in the stack counts, whatever its time says
built_world
emit CON-1 '"kind":"verdict","role":"skeptic","gate":"final","verdict":"REFUTE","head_sha":"'"$H1"'","ref":"x"'
sed -i.bak 's/^{"t":[0-9]*,\("kind":"verdict","role":"skeptic","gate":"final"\)/{"t":1,\1/' "$RUNS/CON-1/events.jsonl"
not_opened "W13 a REFUTE of the built code with an older time"; done_world
# the stack landed, but the fetched main does not show the upper commit yet. Its
# PR still names the branch below, which is no proof that it went there.
ready_world
web_merge 2
FULL="$(origin_main)"
git --git-dir="$ORIGIN" update-ref refs/heads/main "$FULL^"
for cmd in landed close rebuild; do
  stack "$cmd" STACK-1
  check "Z14 [$cmd] a merge that main does not show: refuses" "$RC" "1"
  has "Z14 [$cmd] names the PR" "PR #2 (CON-2)" "$ERR"
  not_landed "Z14 [$cmd]" CON-1
  not_landed "Z14 [$cmd]" CON-2
done
merge STACK-1
check "Z14.1 merge-stack too, with no request of its own" "$RC:$(merge_calls)" "1:1"
git --git-dir="$ORIGIN" update-ref refs/heads/main "$FULL"
stack landed STACK-1
check "Z14.2 control: once main shows it, both are recorded" "$RC:$(events_of CON-1 stack.landed):$(events_of CON-2 stack.landed)" "0:1:1"
done_world

echo "16: a dirty stack worktree (third final review)"
# built and reviewed, not opened; SW is the stack's worktree
dirty_world() { built_world; SW="$(swt STACK-1)"; }
dirty() { # <changed|staged|untracked>
  case "$1" in
    changed) echo edited > "$SW/one.txt" ;;
    staged) echo edited > "$SW/one.txt"; git -C "$SW" add one.txt ;;
    untracked) echo left > "$SW/left-over.txt" ;;
  esac
}
undirty() { git -C "$SW" reset -q --hard; rm -f "$SW/left-over.txt"; }
open_refused() { # <label>
  stack open STACK-1
  check "$1: open refuses" "$RC" "1"
  has "$1: says why" "uncommitted changes" "$ERR"
  has "$1: names the worktree" "$SW" "$ERR"
  check "$1: nothing is published" "$(pr_creates):$(origin_ref "$(rec STACK-1 '.members[0].ref')")" "0:absent"
}
for kind in changed staged untracked; do
  dirty_world
  dirty "$kind"
  open_refused "V1 a $kind file"
  undirty
  stack open STACK-1
  check "V2 [$kind] removed, it opens" "$RC:$(pr_creates)" "0:2"
  done_world
done

# between open and readiness: tracked files only
fresh; SW="$(swt STACK-1)"
for kind in changed staged; do
  dirty "$kind"
  ready STACK-1
  check "V3 [$kind] after open: readiness refuses" "$RC" "1"
  has "V3 [$kind] says why" "uncommitted changes" "$ERR"
  has "V3 [$kind] names the worktree" "$SW" "$ERR"
  merge STACK-1
  refused "V4 [$kind] after open" 1 "uncommitted changes"
  undirty
done
dirty untracked
ready STACK-1
check "V5 an untracked file does not stop readiness" "$RC" "0"
merges "V5.1"
done_world
fresh
merges "V6 a clean worktree"
done_world

# the reviewer's story: refused, fixed in the stack's worktree, reviewed again
mk_world
mk_member CON-1 one.txt faulty; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build CON-1 CON-2
SW="$(swt STACK-1)"
echo fault > "$RUNS/STACK-1/review/fault.md"
verdict STACK-1 evaluator "" FAIL "$(git -C "$SW" rev-parse HEAD)" "$RUNS/STACK-1/review/fault.md"
echo fixed > "$SW/one.txt"
reviews STACK-1
open_refused "V7 a fix left uncommitted in the stack's worktree"
# the right way, with the stack's worktree still dirty
fix_member CON-1 one.txt fixed pass
offer CON-1
stack rebuild STACK-1
check "V8 rebuild refuses the changed tracked file too" "$RC:$(rec STACK-1 .attempt)" "1:1"
has "V8.1 and names the worktree" "$SW" "$ERR"
check "V8.2 and keeps the change" "$(cat "$SW/one.txt")" "fixed"
undirty
stack rebuild STACK-1
check "V9 with the change removed it rebuilds" "$RC:$(rec STACK-1 .attempt)" "0:2"
reviews STACK-1
stack open STACK-1
check "V9.1 opens" "$RC" "0"
merge STACK-1
check "V9.2 merges" "$RC:$(merge_calls)" "0:1"
check "V9.3 and the base holds the fixed file" "$(git --git-dir="$ORIGIN" show main:one.txt)" "fixed"
done_world
# an untracked file does not stop rebuild; open still refuses it
dirty_world
dirty untracked
fix_member CON-1 one.txt "one again" pass
offer CON-1
stack rebuild STACK-1
check "V10 an untracked file: rebuild goes on" "$RC:$(rec STACK-1 .attempt)" "0:2"
check "V10.1 and leaves it there" "$(cat "$SW/left-over.txt")" "left"
reviews STACK-1
stack open STACK-1
check "V10.2 open then refuses it" "$RC:$(pr_creates)" "1:0"
done_world

echo "17: a verdict without a time counts as late"
timeless() { # <label> <t field, or empty>: a REFUTE of other code, written after the build
  printf '{%s"kind":"verdict","role":"skeptic","gate":"final","verdict":"REFUTE","head_sha":"%s","ref":"%s"}\n' \
    "$2" "$(git -C "$SEED" rev-parse HEAD)" "$RUNS/CON-1/evidence/skeptic-final-1.md" >> "$RUNS/CON-1/events.jsonl"
  stack open STACK-1
}
built_world
timeless "V11" ""
check "V11 without a time: open refuses" "$RC:$(pr_creates)" "1:0"
has "V11.1 naming the ticket" "CON-1" "$ERR"
done_world
built_world
timeless "V12" '"t":1,'
check "V12 control: the same with a time before the build opens" "$RC" "0"
done_world

echo "18: what the docs say about three rare cases"
# the upper PR into the lower branch first, then the lower one into main
ready_world
plain_merge 2; plain_merge 1
check "V13 both files are on main" "$(git --git-dir="$ORIGIN" show main:one.txt):$(git --git-dir="$ORIGIN" show main:two.txt)" "one:two"
stack landed STACK-1
check "V13.1 landed ends non-zero and records neither" "$RC:$(events_of CON-1 stack.landed):$(events_of CON-2 stack.landed)" "1:0:0"
stack close STACK-1
check "V13.2 close works" "$RC" "0"
has "V13.3 calling the upper one not landed" "has not landed" "$OUT"
mk_member CON-3 three.txt three; offer CON-3
stack build CON-2 CON-3
has "V13.4 and a new build finds nothing to add" "changes nothing" "$ERR"
done_world
# a landing that cannot be written
ready_world
web_merge 2
chmod a-w "$RUNS/CON-2/events.jsonl"
stack landed STACK-1
check "V14 one log cannot be written: a NOTE, exit 0" "$RC:$(events_of CON-2 stack.landed)" "0:0"
has "V14.1 the NOTE names what to run" "stack.sh landed STACK-1" "$OUT"
chmod u+w "$RUNS/CON-2/events.jsonl"
stack close STACK-1
stack landed STACK-1
check "V14.2 landed repairs it, also after close" "$RC:$(events_of CON-2 stack.landed)" "0:1"
done_world
# the bottom PR pointed at another branch, merged there, the branch deleted
ready_world
git --git-dir="$ORIGIN" update-ref refs/heads/side "$(origin_main)"
gh_state '.stacks["3"].open = false | .prs["1"].baseRefName = "side"'
plain_merge 1
SIDE="$(origin_ref side)"
git --git-dir="$ORIGIN" update-ref -d refs/heads/side
git -C "$MAIN" update-ref -d refs/remotes/origin/side 2>/dev/null
for cmd in landed close rebuild; do
  stack "$cmd" STACK-1
  check "V15 [$cmd] the branch is gone: refuses" "$RC" "1"
  has "V15 [$cmd] says to run it again" "again later" "$ERR"
done
git --git-dir="$ORIGIN" update-ref refs/heads/side "$SIDE"
stack close STACK-1
check "V15.1 with the branch restored, close works" "$RC" "0"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
