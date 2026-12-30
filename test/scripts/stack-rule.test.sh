#!/usr/bin/env bash
# CON-323: the one rule. A ticket in a stack belongs to that stack until the
# stack is closed or has landed as a whole; until then no agent path outside it
# merges the ticket. `stack.sh close` is the way out, and the place where a
# person's "no" becomes a reservation. `gh` is lib/stack-gh-stub.js; git is real,
# in scratch repositories.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-world.sh"

# --- helpers ----------------------------------------------------------------
last_free() { jq -r 'select(.kind == "stack.offer") | .agent_merge' "$RUNS/$1/events.jsonl" | tail -n 1; }
pr_state() { jq -r --arg n "$1" '.prs[$n].state' "$GHD/state.json"; }
# the member's run started again, with its design and evaluator gates passed again
restart() { # <ticket>
  local wt h; wt="$(wt_of "$1")"; h="$(git -C "$wt" rev-parse HEAD)"
  emit "$1" "\"kind\":\"run.start\",\"ticket\":\"$1\",\"branch\":\"$(branch_of "$1")\",\"worktree\":\"$wt\",\"harness\":\"claude-code\""
  verdict "$1" skeptic design CONFIRM "$h" "$RUNS/$1/evidence/skeptic-design-1.md"
  verdict "$1" evaluator "" PASS "$h" "$RUNS/$1/evidence/evaluation-1.md"
}
own_final() { # <ticket> <verdict>: on the ticket's own head
  echo v > "$RUNS/$1/evidence/skeptic-final-1.md"
  verdict "$1" skeptic final "$2" "$(git -C "$(wt_of "$1")" rev-parse HEAD)" "$RUNS/$1/evidence/skeptic-final-1.md"
}
# the ticket ready to be delivered on its own: up to date, reviewed, pushed, a green PR
deliverable() { # <ticket>
  local wt h; wt="$(wt_of "$1")"
  git -C "$wt" fetch -q origin && git -C "$wt" merge -q --no-edit origin/main >/dev/null 2>&1
  h="$(git -C "$wt" rev-parse HEAD)"
  verdict "$1" evaluator "" PASS "$h" "$RUNS/$1/evidence/evaluation-1.md"
  own_final "$1" CONFIRM
  git -C "$wt" push -q origin "$(branch_of "$1")"
  [ -f "$W/pr-$1" ] || { printf 'x\n' > "$W/pr-$1"
    (cd "$MAIN" && gh pr create --head "$(branch_of "$1")" --base main --title t --body-file "$W/pr-$1" >/dev/null); }
  gh_state --arg h "$h" '.checks[$h] = [{name: "build", conclusion: "SUCCESS"}]'
}
single() { run "$(wt_of "$1")" "$S/check-merge-readiness.sh" "$(wt_of "$1")" "$(branch_of "$1")" "$1" openspec; }
passes() { single "$2"; check "$1" "$RC:$OUT" "0:PASS"; [ "$RC" = 0 ] || echo "       $ERR"; }
held_by() { # <label> <ticket> <stack>
  single "$2"
  check "$1: the single merge is refused" "$RC" "1"
  has "$1: names the stack" "$2 is in $3, which is not closed" "$ERR"
  has "$1: names the way out" "stack.sh close $3" "$ERR"
}
unknown_stack() { # <label> <ticket>
  single "$2"
  check "$1: the single merge is refused" "$RC" "1"
  has "$1: says it cannot tell" "cannot tell whether STACK-1 still holds $2" "$ERR"
}
two() { mk_world; mk_member CON-1 one.txt one; mk_member CON-2 two.txt two; offer CON-1; offer CON-2; }

echo "a: a ticket delivered on its own"
mk_world
mk_member CON-3 three.txt three
deliverable CON-3
passes "a1 never offered: passes" CON-3
FIRST="$ERR"
mkdir -p "$RUNS/STACK-1"; echo x > "$RUNS/STACK-1/events.jsonl"; chmod a-r "$RUNS/STACK-1/events.jsonl"
passes "a2 never offered, beside an unreadable stack log: passes" CON-3
check "a2.1 with the same messages" "$ERR" "$FIRST"
chmod u+r "$RUNS/STACK-1/events.jsonl"
done_world

two
stack build CON-1 CON-2
deliverable CON-2
held_by "a3 a stack that is built and not opened" CON-2 STACK-1
done_world

ready_world
deliverable CON-2
held_by "a4 an open stack" CON-2 STACK-1
person_state="$(cp "$GHD/state.json" "$W/open.json"; echo)"
gh_state '.prs["2"].isDraft = true'
held_by "a5 a draft PR, not closed" CON-2 STACK-1
gh_state '.prs["2"].isDraft = false | .prs["2"].state = "CLOSED"'
held_by "a6 a closed PR, not closed" CON-2 STACK-1
stack close STACK-1
single CON-2
check "a7 the way out: close, and the closed PR is a reservation" "$RC" "5"
has "a7.1 as reserved" "RESERVED CON-2" "$ERR"
deliverable CON-1
passes "a8 the other ticket passes after the close" CON-1
done_world

ready_world
stack close STACK-1
deliverable CON-2
passes "a9 a closed stack with no hold: passes" CON-2
done_world

ready_world
web_merge 1
deliverable CON-2
held_by "a10 merged in part, not recorded" CON-2 STACK-1
has "a10.1 says to record it first" "stack.sh landed STACK-1" "$ERR"
stack landed STACK-1
held_by "a11 merged in part, PARTIAL" CON-2 STACK-1
stack close STACK-1
passes "a12 the way out named there works" CON-2
done_world

ready_world
web_merge 2
stack landed STACK-1
deliverable CON-2
passes "a13 a landed stack holds nothing" CON-2
done_world

ready_world
restart CON-2
deliverable CON-2
held_by "a14 after a restarted run" CON-2 STACK-1
done_world

# a record that cannot be read
ready_world
offer CON-1
mk_member CON-3 three.txt three; offer CON-3
deliverable CON-2; deliverable CON-3
REC="$(record_of STACK-1)"; cp "$REC" "$W/rec"
echo '{' > "$REC"
unknown_stack "a15 a broken record, its log names the ticket" CON-2
passes "a16 the same record, the log names other tickets: passes" CON-3
cp "$W/rec" "$REC"
stack close STACK-1
passes "a17 the way out: restore it, then close" CON-2
done_world

ready_world
deliverable CON-2
chmod a-r "$RUNS/STACK-1/events.jsonl"
unknown_stack "a18 a log that cannot be read" CON-2
has "a18.1 names the folder to move" "$RUNS/STACK-1" "$ERR"
offer CON-2 false
single CON-2
check "a19 reserved by hand as the message says" "$RC" "5"
chmod u+r "$RUNS/STACK-1/events.jsonl"
mv "$RUNS/STACK-1" "$W/moved"
single CON-2
check "a20 and the reservation stays with the folder moved away" "$RC" "5"
offer CON-2 released
passes "a21 freed by the owner, it passes: the folder was the block" CON-2
done_world

ready_world
mk_member CON-3 three.txt three; offer CON-3
deliverable CON-2; deliverable CON-3
mv "$RUNS/STACK-1/events.jsonl" "$W/log"
unknown_stack "a22 the log is gone, a record with the PR is there" CON-2
passes "a23 a ticket that is not in that record passes" CON-3
done_world

echo "b: cleanup of the stack's own run"
cleanup() { run "$MAIN" env CONCERTINO_CLEANUP_SKIP_SYNC=1 "$S/cleanup.sh" --phase4 ${3:+"$3"} "$1" "" "" "$2"; }
left() { echo "$([ -d "$(swt STACK-1)" ] && echo worktree):$(git -C "$MAIN" for-each-ref --format='%(refname:short)' refs/heads/stack):$(al_grep_count_str "$(cat "$W/copy.log")" -e '"kind":"run.end"')"; }
refused_cleanup() { # <label>
  cp "$RUNS/STACK-1/events.jsonl" "$W/before.log"
  cleanup "$(swt STACK-1)" STACK-1
  chmod u+r "$RUNS/STACK-1/events.jsonl"
  cp "$RUNS/STACK-1/events.jsonl" "$W/copy.log"
  check "$1: cleanup refuses" "$([ "$RC" -ne 0 ] && echo refused)" "refused"
  has "$1: names close" "stack.sh close STACK-1" "$ERR"
  check "$1: worktree, branch and run.end untouched" "$(left)" "worktree:stack/STACK-1/work:0"
}
ready_world
refused_cleanup "b1 an open stack"
web_merge 1
stack landed STACK-1
refused_cleanup "b2 a partly merged stack"
done_world
ready_world
chmod a-r "$RUNS/STACK-1/events.jsonl"
refused_cleanup "b3 a log that cannot be read"
done_world
ready_world
stack close STACK-1
cleanup "$(swt STACK-1)" STACK-1
check "b4 a closed stack is cleaned up" "$RC:$([ -d "$(swt STACK-1)" ] && echo there)" "0:"
done_world
ready_world
web_merge 2
stack landed STACK-1
cleanup "$(swt STACK-1)" STACK-1
check "b5 a landed stack is cleaned up" "$RC:$([ -d "$(swt STACK-1)" ] && echo there)" "0:"
cleanup "$(wt_of CON-1)" CON-1
check "b6 a landed member is cleaned up" "$RC:$([ -d "$(wt_of CON-1)" ] && echo there)" "0:"
done_world
mk_world
mk_member CON-3 three.txt three
cleanup "$(wt_of CON-3)" CON-3
check "b7 an ordinary ticket is cleaned up as before" "$RC:$([ -d "$(wt_of CON-3)" ] && echo there)" "0:"
done_world
ready_world
cleanup "$(swt STACK-1)" STACK-1 --force-teardown
check "b8 --force-teardown goes on" "$RC:$([ -d "$(swt STACK-1)" ] && echo there)" "0:"
gh_state '.prs["2"].isDraft = true'
stack close STACK-1
check "b9 and close still works and keeps the hold" "$RC:$(last_free CON-2)" "0:false"
done_world

echo "c: a member's own refusal from before a restart"
STACK_GET='api repos/{owner}/{repo}/stacks/3'
refused_then_restarted() { own_final CON-1 REFUTE; restart CON-1; offer CON-1; }
untold() { # <label>
  check "$1: refused" "$RC" "1"
  has "$1: says why" "before its run was restarted" "$ERR"
}
two
stack build CON-1 CON-2
reviews STACK-1
refused_then_restarted
stack open STACK-1
untold "c1 open"
check "c1.1 nothing is published" "$(pr_creates)" "0"
stack rebuild STACK-1
has "c2 the rebuild shows it to the stack's skeptic" "Its own final gate: REFUTE" "$(cat "$RUNS/STACK-1/review/stack.md")"
reviews STACK-1
stack open STACK-1
check "c3 after a new final review it opens" "$RC" "0"
ready STACK-1
check "c4 and is ready" "$RC" "0"
done_world
ready_world
refused_then_restarted
ready STACK-1
untold "c5 readiness"
done_world
ready_world
BEFORE="$(origin_main)"
H="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
ev() { printf '{"t":%s,%s}' "$(($(now_ms) + 60000))" "$1"; }
echo v > "$RUNS/CON-1/evidence/skeptic-final-1.md"
{
  ev "\"kind\":\"verdict\",\"role\":\"skeptic\",\"gate\":\"final\",\"verdict\":\"REFUTE\",\"head_sha\":\"$H\",\"ref\":\"$RUNS/CON-1/evidence/skeptic-final-1.md\""; echo
  ev "\"kind\":\"run.start\",\"ticket\":\"CON-1\",\"branch\":\"$(branch_of CON-1)\",\"worktree\":\"$(wt_of CON-1)\",\"harness\":\"claude-code\""; echo
  ev "\"kind\":\"verdict\",\"role\":\"skeptic\",\"gate\":\"design\",\"verdict\":\"CONFIRM\",\"head_sha\":\"$H\",\"ref\":\"$RUNS/CON-1/evidence/skeptic-design-1.md\""; echo
  ev "\"kind\":\"verdict\",\"role\":\"evaluator\",\"verdict\":\"PASS\",\"head_sha\":\"$H\",\"ref\":\"$RUNS/CON-1/evidence/evaluation-1.md\""; echo
  ev "\"kind\":\"stack.offer\",\"agent_merge\":true,\"head\":\"$H\""; echo
} > "$W/late.lines"
printf '#!/usr/bin/env bash\ncat %q >> %q\n' "$W/late.lines" "$RUNS/CON-1/events.jsonl" > "$W/late.sh"
hook "$STACK_GET" $(($(al_grep_count "$GHD/calls.log" -x -F -e "$STACK_GET") + 2)) "$W/late.sh"
merge STACK-1
untold "c6 the last read before the request"
check "c6.1 no request, main unmoved" "$(merge_calls):$(origin_main)" "0:$BEFORE"
done_world
two
stack build CON-1 CON-2
reviews STACK-1
own_final CON-1 REFUTE
owner CON-1 proceed-to-delivery
restart CON-1; offer CON-1
stack open STACK-1
check "c7 control: cleared by the owner before the restart" "$RC" "0"
done_world
two
own_final CON-1 REFUTE
emit CON-1 '"kind":"run.end","status":"delivered"'
restart CON-1; offer CON-1; offer CON-2
stack build CON-1 CON-2
reviews STACK-1
stack open STACK-1
check "c8 control: a refusal of an earlier delivery does not count" "$RC" "0"
done_world

echo "d: a PR closed before its number was noted"
unnoted() { # open made the PRs, and was stopped before it noted or linked them
  ready_world
  jq '(.members[].pr) = null | .stackNumber = null' "$(record_of STACK-1)" > "$W/r" && cp "$W/r" "$(record_of STACK-1)"
  gh_state '.stacks = {}'
}
unnoted
gh_state '.prs["1"].state = "CLOSED"'
CREATES="$(pr_creates)"
stack open STACK-1
check "d1 open refuses, and opens no new PR" "$RC:$(pr_creates)" "1:$CREATES"
stack rebuild STACK-1
check "d2 rebuild refuses" "$RC:$(rec STACK-1 .attempt)" "1:1"
has "d2.1 as a person's" "PR #1 (CON-1) was closed by a person" "$ERR"
stack close STACK-1
check "d3 close reserves it, and only it" "$RC:$(last_free CON-1):$(last_free CON-2)" "0:false:true"
done_world
for cmd in rebuild close; do
  unnoted
  ref="$(rec STACK-1 '.members[0].ref')"
  git -C "$SEED" fetch -q origin
  c="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "origin/$ref^{tree}")" -p "origin/$ref" -m "by a person")"
  git -C "$SEED" push -q origin "$c:refs/heads/$ref"
  gh_state --arg c "$c" '.prs["1"].state = "CLOSED" | .prs["1"].headRefOid = $c'
  stack "$cmd" STACK-1
  has "d4 [$cmd] closed after a person pushed to it: seen" "PR #1 (CON-1) was closed by a person" "$OUT$ERR"
  done_world
done
old_pr() { # a closed PR of an older stack that had this number
  [ -f "$GHD/state.json" ] || echo '{"prs":{},"stacks":{},"runs":{},"checks":{},"next":1,"run":1000,"requests":{}}' > "$GHD/state.json"
  gh_state --arg ref "$(rec STACK-1 '.members[0].ref')" --arg h "$(git -C "$SEED" rev-parse HEAD)" \
    '.prs["900"] = {number: 900, state: "CLOSED", headRefName: $ref, baseRefName: "main", headRefOid: $h, title: "old", body: "old",
      isDraft: false, isCrossRepository: false, mergeCommit: null, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: null}'
}
for branch in absent pushed; do
  two
  stack build CON-1 CON-2
  reviews STACK-1
  old_pr
  check "d5.0 [branch $branch] control: the old PR is there" "$(pr_state 900)" "CLOSED"
  [ "$branch" = absent ] || git -C "$MAIN" push -q origin "$(rec STACK-1 '.members[0].commit'):refs/heads/$(rec STACK-1 '.members[0].ref')"
  stack open STACK-1
  check "d5 [branch $branch] an old stack's closed PR does not count: open" "$RC" "0"
  check "d5.1 [branch $branch] a new PR is recorded" "$([ "$(rec STACK-1 '.members[0].pr')" != 900 ] && echo new)" "new"
  done_world
  two
  stack build CON-1 CON-2
  old_pr
  [ "$branch" = absent ] || git -C "$MAIN" push -q origin "$(rec STACK-1 '.members[0].commit'):refs/heads/$(rec STACK-1 '.members[0].ref')"
  stack close STACK-1
  check "d6 [branch $branch] close reserves nothing for it" "$RC:$(last_free CON-1)" "0:true"
  done_world
done

echo "e: a PR pointed at another base"
ready_world
gh_state '.prs["2"].baseRefName = "main"'
stack rebuild STACK-1
check "e1 rebuild refuses" "$RC:$(rec STACK-1 .attempt)" "1:1"
has "e1.1 names it" "PR #2 (CON-2) was pointed at another base" "$ERR"
stack close STACK-1
check "e2 close reserves it, and only it" "$RC:$(last_free CON-1):$(last_free CON-2)" "0:true:false"
done_world
ready_world
web_merge 1
stack landed STACK-1
gh_state '.prs["2"].baseRefName = "main"'
stack close STACK-1
check "e3 control: after a part merge GitHub moves the base itself" "$RC:$(last_free CON-2)" "0:true"
done_world
ready_world
echo baseRefName > "$GHD/drop-field"
for cmd in rebuild close; do
  stack "$cmd" STACK-1
  check "e4 [$cmd] a missing baseRefName refuses" "$RC" "1"
  has "e4 [$cmd] says so" "not known whether a person holds it" "$ERR"
  check "e4 [$cmd] no PR is closed" "$(pr_state 1):$(pr_state 2)" "OPEN:OPEN"
done
done_world

echo "f: close after the member was cleaned up"
ready_world
gh_state '.prs["2"].isDraft = true'
cleanup "$(wt_of CON-2)" CON-2
check "f1 control: the member's cleanup ran" "$RC" "0"
stack close STACK-1
check "f2 close still reserves it" "$RC:$(last_free CON-2)" "0:false"
has "f2.1 and says so" "PR #2 (CON-2) was set to draft" "$OUT"
done_world
ready_world
cleanup "$(wt_of CON-2)" CON-2
OFFERS="$(events_of CON-2 stack.offer)"
stack close STACK-1
check "f3 control: with no hold nothing is added" "$RC:$(events_of CON-2 stack.offer)" "0:$OFFERS"
done_world

echo "g: three conditions the ninth evaluation found untested"
ready_world
stack close STACK-1
deliverable CON-2
NODEFAIL="$(mktemp -d)"
printf '#!/usr/bin/env bash\ncase "$*" in *"stack.cjs member-of"*) exit 1 ;; esac\nexec %q "$@"\n' "$(command -v node)" > "$NODEFAIL/node"
chmod +x "$NODEFAIL/node"
passes "g1 control: the lookup works, it passes" CON-2
run "$(wt_of CON-2)" env PATH="$NODEFAIL:$PATH" "$S/check-merge-readiness.sh" "$(wt_of CON-2)" "$(branch_of CON-2)" CON-2 openspec
check "g2 a failed lookup of the stacks refuses" "$RC" "1"
has "g2.1 says so" "could not look up the stacks of CON-2" "$ERR"
done_world

two
stack build CON-1 CON-2
reviews STACK-1
refused_then_restarted
stack rebuild STACK-1
stack open STACK-1
untold "g3 after the rebuild, before the new reviews"
check "g3.1 nothing is published" "$(pr_creates)" "0"
done_world

# the lower PR merged by hand at another head, so nothing records it
ready_world
gh_state '.stacks["3"].open = false'
ref="$(rec STACK-1 '.members[0].ref')"
git -C "$SEED" fetch -q origin
c="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "origin/$ref^{tree}")" -p "origin/$ref" -m "by a person")"
git -C "$SEED" push -q origin "$c:refs/heads/$ref"
squash="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "$c^{tree}")" -p "$(origin_main)" -m squash)"
git -C "$SEED" push -q origin "$squash:refs/heads/main"
gh_state --arg h "$c" --arg m "$squash" '.prs["1"].state = "MERGED" | .prs["1"].headRefOid = $h | .prs["1"].mergeCommit = {oid: $m}
  | .prs["2"].baseRefName = "main"'
stack close STACK-1
check "g4 close works" "$RC" "0"
has "g4.1 control: it saw the merge at another head" "merged at another head" "$OUT"
check "g4.2 and the other base reserves nothing then" "$(last_free CON-2)" "true"
done_world

echo "h: an answer the form hook recorded clears no gate (CON-335)"
answer() { # <run> [source]
  emit "$1" "\"kind\":\"escalation.answered\",\"answer\":\"proceed-to-delivery\"${2:+,\"answer_source\":\"$2\"}"
}
two
stack build CON-1 CON-2
reviews STACK-1
echo no > "$RUNS/STACK-1/review/refusal.md"
verdict STACK-1 skeptic final REFUTE "$(git -C "$(swt STACK-1)" rev-parse HEAD)" "$RUNS/STACK-1/review/refusal.md"
answer STACK-1 form-hook
stack open STACK-1
check "h1 the stack's refusal is not cleared by a form-hook record" "$([ "$RC" -ne 0 ] && echo refused):$(pr_creates)" "refused:0"
has "h1.1 it is the final gate that refuses" "REFUTE" "$ERR"
answer STACK-1
stack open STACK-1
check "h1.2 nor by an answer line with no source" "$([ "$RC" -ne 0 ] && echo refused):$(pr_creates)" "refused:0"
owner STACK-1 proceed-to-delivery
stack open STACK-1
check "h2 control: the owner's verified answer clears it" "$RC" "0"
done_world
two
stack build CON-1 CON-2
reviews STACK-1
own_final CON-1 REFUTE
owner CON-1 proceed-to-delivery 1111111111111111111111111111111111111111
stack open STACK-1
check "i1 an answer about another commit than the built one does not count (CON-339)" "$RC:$(pr_creates)" "1:0"
has "i1.1 names the ticket" "CON-1" "$ERR"
owner CON-1 proceed-to-delivery
stack open STACK-1
check "i2 control: one about the built commit does" "$RC" "0"
ready STACK-1
check "i2.1 and is ready" "$RC" "0"
done_world
mk_world
mk_member CON-1 one.txt one
own_final CON-1 REFUTE
answer CON-1 form-hook
offer CON-1
check "h3 a member's refusal is not cleared by a form-hook record" "$RC" "1"
has "h3.1 and is named" "REFUTE" "$ERR"
answer CON-1
offer CON-1
check "h3.2 nor by an answer line with no source" "$RC" "1"
owner CON-1 proceed-to-delivery 1111111111111111111111111111111111111111
offer CON-1
check "h3.3 nor by an answer about a commit that is not the offered one" "$RC" "1"
owner CON-1 proceed-to-delivery
offer CON-1
check "h4 control: the owner's verified answer clears it" "$RC" "0"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
