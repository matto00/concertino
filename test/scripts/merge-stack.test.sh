#!/usr/bin/env bash
# Shell tests for core/scripts/check-stack-readiness.sh and merge-stack.sh
# (CON-323). See lib/stack-world.sh for the scratch world and the gh stub,
# which performs a real stacked squash into a scratch origin and refuses and
# allows what the probe showed GitHub does.
#
# Every refusal asserts that no merge request was sent and that origin's main
# did not move; each has a control that does merge.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-world.sh"

# refused <label> <rc> <needle>: the last call refused, and nothing was merged.
refused() {
  check "$1 exits $2" "$RC" "$2"
  has "$1 says why" "$3" "$ERR"
  check "$1 sent no merge request" "$(merge_calls)" "0"
  check "$1 left main alone" "$(origin_main)" "$BEFORE"
}
# merges <label>: the control; the same world does merge.
merges() {
  merge STACK-1
  check "$1: control merges" "$RC:$(merge_calls)" "0:1"
  [ "$RC" = 0 ] || echo "       $ERR"
}
fresh() { ready_world; BEFORE="$(origin_main)"; }
sha_of() { rec STACK-1 ".members[$1].commit"; }
# a run and its check on a head
ci() { # <head> <run id> <workflow> <run status> <run conclusion> <check name> <check conclusion>
  gh_state --arg h "$1" --argjson id "$2" --argjson wf "$3" --arg st "$4" --arg c "$5" --arg n "$6" --arg cc "$7" '
    .runs[$h] = ((.runs[$h] // []) + [{id: $id, workflow_id: $wf, name: "CI", event: "pull_request", status: $st, conclusion: $c, head_sha: $h, run_attempt: 1, created_at: "2099-01-01T00:00:00Z"}])
    | if $n == "" then . else .checks[$h] = ((.checks[$h] // []) + [{__typename: "CheckRun", name: $n, status: "COMPLETED", conclusion: $cc,
        detailsUrl: ("https://github.com/o/r/actions/runs/" + ($id | tostring) + "/job/1")}]) end'
}

echo "success"
fresh
ready STACK-1
check "S0 readiness passes" "$RC" "0"
has "S0.1 prints the heads" "HEADS $(heads STACK-1)" "$OUT"
has "S0.2 and PASS" "PASS" "$OUT"
check "S0.3 without --audit no lease" "$([ -e "$RUNS/STACK-1/locks/auditor.lease" ] && echo held || echo none)" "none"
ready STACK-1 --audit
check "S0.4 --audit takes the lease" "$RC:$([ -e "$RUNS/STACK-1/locks/auditor.lease" ] && echo held || echo none)" "0:held"
AUDITED="$(heads STACK-1)"
T1="$(rec STACK-1 '.members[0].tree')"; T2="$(rec STACK-1 '.members[1].tree')"
merge STACK-1
check "S1 merge-stack merges" "$RC" "0"
has "S1.1 prints MERGED" "MERGED stack=STACK-1 commit=$(origin_main) base=$BEFORE method=squash" "$OUT"
check "S1.2 one LANDED line per ticket" "$(al_grep_count_str "$OUT" -E -e '^LANDED ticket=CON-[12] pr=[12] commit=[0-9a-f]{40} head=')" "2"
lacks "S1.3 no race" "RACED" "$OUT"
check "S1.4 one request, naming the top PR" "$(calls '^api -X PUT repos/{owner}/{repo}/pulls/2/merge-async ')" "1"
check "S1.5 one commit per ticket on the base" "$(git --git-dir="$ORIGIN" rev-list --count "$BEFORE..main")" "2"
check "S1.6 with the audited trees" "$(git --git-dir="$ORIGIN" rev-parse main~1^{tree} main^{tree} | tr '\n' ' ')" "$T1 $T2 "
check "S1.7 each member's log has its landing, and the stack's" "$(events_of CON-1 stack.landed):$(events_of CON-2 stack.landed):$(events_of STACK-1 stack.landed)" "1:1:1"
merge STACK-1 "$AUDITED"
check "S2 a second call reports the merge" "$RC:$(al_grep_count_str "$OUT" -e '^LANDED ')" "0:2"
check "S2.1 sends no request" "$(merge_calls)" "1"
check "S2.2 and adds no second landing record" "$(events_of CON-1 stack.landed):$(events_of STACK-1 stack.landed)" "1:1"
done_world

echo "GitHub must hold what was built"
fresh
git --git-dir="$ORIGIN" update-ref refs/heads/stack/STACK-1/a1/CON-1 "$BEFORE"
merge STACK-1
refused "G1 a lower head moved" 1 "PR #1"
git --git-dir="$ORIGIN" update-ref refs/heads/stack/STACK-1/a1/CON-1 "$(sha_of 0)"
merges "G1"
done_world
fresh
gh_state '.stacks["3"].prs += [99] | .prs["99"] = (.prs["2"] + {number: 99})'
merge STACK-1
refused "G2 an extra PR in GitHub's stack" 1 "holds the pull requests [1,2,99]"
gh_state '.stacks["3"].prs = [2]'
merge STACK-1
refused "G3 a missing PR" 1 "holds the pull requests [2]"
gh_state '.stacks["3"].prs = [1,2] | del(.prs["99"])'
for field in isDraft isCrossRepository baseRefName; do
  cp "$GHD/state.json" "$W/state.bak"
  gh_state "del(.prs[\"1\"].$field)"
  merge STACK-1
  refused "G4 a missing $field" 1 "PR #1"
  cp "$W/state.bak" "$GHD/state.json"
done
merges "G2-4"
done_world

fresh
move_base
BEFORE="$(origin_main)"
ready STACK-1
refused "G5 the base moved" 6 "$OTHER"
has "G5.1 says to rebuild" "stack.sh rebuild STACK-1" "$ERR"
merge STACK-1
refused "G6 and so merge-stack" 6 "BASE-MOVED"
stack rebuild STACK-1
stack open STACK-1
ready STACK-1
check "G7 only the base moved, no shared file: no review is needed again" "$RC" "0"
[ "$RC" = 0 ] || echo "       $ERR"
merges "G5-7"
done_world

fresh
git -C "$SEED" pull -q origin main
printf 'changed by someone else\n' >> "$SEED/one.txt"; git -C "$SEED" add one.txt
git -C "$SEED" commit -q -m "main: one.txt"; git -C "$SEED" push -q origin main
BEFORE="$(origin_main)"
stack rebuild STACK-1
check "G8 the base moved in a member's file: the rebuild conflicts, names it" "$RC" "1"
has "G8.1 the file" "one.txt" "$ERR"
done_world

fresh
# a lower head moves back to an ancestor after the readiness check: GitHub
# would merge it, so only the last read before the request stands in the way
printf '#!/usr/bin/env bash\ngit --git-dir=%q update-ref refs/heads/stack/STACK-1/a1/CON-1 %q\n' "$ORIGIN" "$BEFORE" > "$W/back.sh"
hook 'api repos/{owner}/{repo}/stacks/3' $(($(calls '^api repos/{owner}/{repo}/stacks/3$') + 2)) "$W/back.sh"
merge STACK-1
refused "G9 a lower head moved back after the readiness check" 1 "PR #1"
git --git-dir="$ORIGIN" update-ref refs/heads/stack/STACK-1/a1/CON-1 "$(sha_of 0)"
merges "G9"
done_world

echo "reservations and fixes after the build"
fresh
offer CON-2 false
merge STACK-1
refused "R1 reserved after the build" 5 "RESERVED CON-2"
offer CON-2 released
merges "R1"
done_world

fresh
fix_member CON-1 one.txt "one, fixed" pass
merge STACK-1
refused "R2 a fix on the branch that was not built in" 1 "CON-1: its branch"
has "R2.1 says to rebuild" "rebuild the stack" "$ERR"
offer CON-1
merge STACK-1
refused "R3 a fix offered and not built in" 1 "CON-1 was offered again"
stack rebuild STACK-1
N="$(pr_creates)"
stack open STACK-1
check "R4 code changed after the stack's review: exit 4" "$RC" "4"
has "R4.1 names the file" "changed=one.txt" "$ERR"
has "R4.2 and the role" "STALE skeptic" "$ERR"
check "R4.3 no PR is opened for it" "$(pr_creates)" "$N"
reviews STACK-1
stack open STACK-1
merges "R4"
done_world

mk_world
git -C "$SEED" pull -q origin main; mkdir -p "$SEED/record"; echo original > "$SEED/record/x.txt"
git -C "$SEED" add -A; git -C "$SEED" commit -q -m "main: record"; git -C "$SEED" push -q origin main
git -C "$MAIN" fetch -q origin
mk_member CON-1 record/x.txt changed
mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build CON-1 CON-2
reviews STACK-1
stack open STACK-1
# A three-way merge cannot make an upper commit undo a lower one, so the case is
# hand-made: a top commit that restores record/x.txt, recorded and pushed.
SW="$(swt STACK-1)"
C1="$(sha_of 0)"
git -C "$SW" checkout -q "$(origin_main)" -- record/x.txt
git -C "$SW" add -A
TREE2="$(git -C "$SW" write-tree)"
C2="$(git -C "$SW" commit-tree "$TREE2" -p "$C1" -m "CON-2: restores it")"
git -C "$SW" reset -q --hard "$C2"
REC_FILE="$(record_of STACK-1)"
jq --arg c "$C2" --arg t "$TREE2" '.members[1].commit = $c | .members[1].tree = $t' "$REC_FILE" > "$REC_FILE.new" && mv "$REC_FILE.new" "$REC_FILE"
git -C "$SW" push -qf origin "$C2:refs/heads/stack/STACK-1/a1/CON-2"
ci "$C2" 90 1 completed success build SUCCESS
reviews STACK-1
BEFORE="$(origin_main)"
check "H0 the whole diff does not show the protected path" "$(git -C "$SW" diff --name-only "$BEFORE" HEAD -- record)" ""
config '{"enabled":true,"stacks":true,"protectedPaths":["record/**"]}'
merge STACK-1
refused "H1 a protected path hidden by an upper member" 5 "PROTECTED record/x.txt (ticket CON-1)"
config '{"enabled":true,"stacks":true,"protectedPaths":["elsewhere/**"]}'
merges "H1"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2 false
stack build --human CON-1 CON-2
reviews STACK-1
stack open STACK-1
BEFORE="$(origin_main)"
ready STACK-1
check "H2 a human's stack passes readiness" "$RC" "0"
has "H2.1 with a note" "NOTE a human merges this stack" "$ERR"
merge STACK-1
refused "H3 merge-stack refuses it" 1 "built for a human"
done_world

echo "gates"
fresh
sed -i.bak '/"gate":"design"/d' "$RUNS/CON-2/events.jsonl"
merge STACK-1
refused "V1 a member without a design verdict" 1 "member CON-2: skeptic gate not confirmed"
mv "$RUNS/CON-2/events.jsonl.bak" "$RUNS/CON-2/events.jsonl"
merges "V1"
done_world
fresh
reviews STACK-1 CON-2
merge STACK-1
refused "V2 a final report that leaves a ticket out" 1 'section for CON-1'
reviews STACK-1
merges "V2"
done_world

echo "CI"
no_ci() { gh_state --arg h "$1" 'del(.runs[$h]) | del(.checks[$h])'; }
LIGHT='{"enabled":true,"stacks":true,"stackLowerChecks":["ci-complete"]}'
FULL='{"requiredChecks":["ci-complete","ci-full"]}'
# the Helio shape: a light lower PR, a full top
light_world() {
  fresh
  config "$LIGHT" "$FULL"
  L="$(sha_of 0)"; T="$(sha_of 1)"
  no_ci "$L"; no_ci "$T"
  ci "$L" 11 1 completed success ci-complete SUCCESS
  ci "$T" 21 1 completed success ci-complete SUCCESS
  ci "$T" 21 1 completed success ci-full SUCCESS
  gh_state --arg h "$T" '.runs[$h] |= unique_by(.id)'
}
light_world
ready STACK-1
check "C1 a light lower PR and a full top pass" "$RC" "0"
[ "$RC" = 0 ] || echo "       $ERR"
no_ci "$T"; ci "$T" 22 1 completed success ci-complete SUCCESS
merge STACK-1
refused "C2 a top with only the light result" 1 "ci-full"
no_ci "$T"; ci "$T" 23 1 completed success ci-complete SUCCESS; ci "$T" 23 1 completed success ci-full SKIPPED
gh_state --arg h "$T" '.runs[$h] |= unique_by(.id)'
merge STACK-1
refused "C3 a top whose full check was only skipped is not reported yet" 1 "not reported: ci-full"
config "$LIGHT" '{"requiredChecks":["ci-complete"]}'
merge STACK-1
refused "C4 lists that cannot be told apart" 1 "cannot be told from a full one"
config "$LIGHT" "$FULL"
no_ci "$T"; ci "$T" 24 1 completed success ci-complete SUCCESS; ci "$T" 24 1 completed success ci-full SUCCESS
gh_state --arg h "$T" '.runs[$h] |= unique_by(.id)'
merges "C2-4"
done_world

# superseded runs, shaped like probe PR 1 (cancelled, then newer success) and
# PR 12 (two workflows, each cancelled then succeeded)
light_world
no_ci "$L"
ci "$L" 10 1 completed cancelled ci-complete FAILURE
ci "$L" 12 1 completed success ci-complete SUCCESS
ready STACK-1
check "C5 a cancelled run whose summary check failed is superseded" "$RC" "0"
[ "$RC" = 0 ] || echo "       $ERR"
no_ci "$L"
ci "$L" 10 2 completed cancelled probe-stacked CANCELLED
ci "$L" 9 1 completed success ci-complete SUCCESS
ci "$L" 13 2 completed success probe-stacked SUCCESS
ready STACK-1
check "C6 the same with a second workflow (PR 1 shape)" "$RC" "0"
no_ci "$L"
ci "$L" 10 1 completed success ci-complete SUCCESS
ci "$L" 12 1 in_progress "" "" ""
merge STACK-1
refused "C7 the newest run is running: the older success does not count" 3 "PENDING PR #1"
no_ci "$L"
ci "$L" 10 1 completed success ci-complete SUCCESS
ci "$L" 12 1 completed failure ci-complete FAILURE
merge STACK-1
refused "C8 the newest run failed" 1 "CI failed"
no_ci "$L"
ci "$L" 10 1 completed success ci-complete SUCCESS
ci "$L" 12 1 completed failure "" ""
merge STACK-1
refused "C9 the newest run failed without reporting a check" 1 "workflow CI"
no_ci "$T"
ci "$T" 20 1 completed success ci-complete SUCCESS; ci "$T" 20 1 completed success ci-full SUCCESS
ci "$T" 25 1 completed success ci-complete SUCCESS
gh_state --arg h "$T" '.runs[$h] |= unique_by(.id)'
no_ci "$L"; ci "$L" 10 1 completed success ci-complete SUCCESS
merge STACK-1
refused "C10 the newest run is light: an older full success does not cover it" 1 "ci-full"
ci "$T" 26 1 completed success ci-complete SUCCESS; ci "$T" 26 1 completed success ci-full SUCCESS
gh_state --arg h "$T" '.runs[$h] |= unique_by(.id)'
merges "C5-10"
done_world

# CON-366: every visible check of the run passed, and the run itself did not
fresh
config '{"enabled":true,"stacks":true}' '{"requiredChecks":["build"]}'
L="$(sha_of 0)"
gh_state --arg h "$L" 'del(.runs[$h]) | del(.checks[$h])'
ci "$L" 40 1 completed failure build SUCCESS
merge STACK-1
refused "C13 a failed run whose visible check passed" 1 "workflow CI"
ci "$L" 41 1 completed success build SUCCESS
merges "C13"
done_world

# a repo with default triggers: the bottom PR only ever has its `opened` run
fresh
config '{"enabled":true,"stacks":true}' '{"requiredChecks":["build"]}'
check "C11 the bottom PR has one run, from before the link" "$(jq --arg h "$(sha_of 0)" '.runs[$h] | length' "$GHD/state.json")" "1"
merges "C11"
done_world

fresh
cp "$GHD/state.json" "$W/state.bak"
gh_state --arg h "$(sha_of 0)" '.runs[$h] = "unreadable"'
merge STACK-1
refused "C12 workflow runs that cannot be read refuse" 1 "workflow runs"
cp "$W/state.bak" "$GHD/state.json"
merges "C12"
done_world

echo "the request"
fresh
printf 'failed:Required status check "ci-complete" is expected.\n' > "$GHD/merge-outcome"
merge STACK-1
check "M1 a failed request exits 1" "$RC" "1"
has "M1.1 prints GitHub's reason" 'Required status check "ci-complete" is expected.' "$ERR"
check "M1.2 records no landing" "$(events_of CON-1 stack.landed)" "0"
check "M1.3 one request" "$(merge_calls)" "1"
done_world

fresh
# another commit lands between the last read and the request
printf '#!/usr/bin/env bash\ngit -C %q pull -q origin main; echo x > %q/late.txt; git -C %q add late.txt; git -C %q commit -q -m "main: late"; git -C %q push -q origin main\n' \
  "$SEED" "$SEED" "$SEED" "$SEED" "$SEED" > "$W/late.sh"
hook 'api -X PUT *' 1 "$W/late.sh"
merge STACK-1
check "M2 the base moved at the last moment: merged, exit 0" "$RC" "0"
has "M2.1 MERGED" "MERGED stack=STACK-1" "$OUT"
has "M2.2 RACED names the commit" "main: late" "$(printf '%s\n' "$OUT" | sed -n '/^RACED/,/^LANDED/p')"
done_world

fresh
# a lower head moves back to an ancestor in the last second: GitHub merges it
printf '#!/usr/bin/env bash\ngit --git-dir=%q update-ref refs/heads/stack/STACK-1/a1/CON-1 %q\n' "$ORIGIN" "$BEFORE" > "$W/back.sh"
hook 'api -X PUT *' 1 "$W/back.sh"
merge STACK-1
check "M3 a lower head moved back in the last second is caught afterwards" "$RC" "1"
has "M3.1 it says the stack is on the base" "it is on main now" "$ERR"
done_world

fresh
printf '#!/usr/bin/env bash\ngit --git-dir=%q update-ref refs/heads/stack/STACK-1/a1/CON-2 %q\n' "$ORIGIN" "$(sha_of 0)" > "$W/top.sh"
hook 'api -X PUT *' 1 "$W/top.sh"
merge STACK-1
check "M4 a top head that changed: GitHub refuses the request" "$RC:$(origin_main)" "1:$BEFORE"
has "M4.1 with its reason" "Pull request head branch was modified." "$ERR"
check "M4.2 no landing" "$(events_of CON-1 stack.landed)" "0"
done_world

fresh
git -C "$SEED" fetch -q origin
OTHER_HEAD="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse 'origin/main^{tree}')" -p "$BEFORE" -m "another line")"
git -C "$SEED" push -q origin "$OTHER_HEAD:refs/heads/side"
printf '#!/usr/bin/env bash\ngit --git-dir=%q update-ref refs/heads/stack/STACK-1/a1/CON-1 %q\n' "$ORIGIN" "$OTHER_HEAD" > "$W/side.sh"
hook 'api -X PUT *' 1 "$W/side.sh"
merge STACK-1
check "M5 a lower head off the line: GitHub refuses, nothing lands" "$RC:$(origin_main)" "1:$BEFORE"
has "M5.1 with its reason" "not a linear descendant" "$ERR"
done_world

fresh
pending() { # <head sha the pending request names>
  gh_state --arg s "$1" '.requests.u9 = {pr: 2, result: null, details: {uuid: "u9", merge_method: "squash", merge_action: "direct_merge", expected_head_sha: $s}}'
}
pending "$(sha_of 0)"
merge STACK-1
check "M6 another pending request is not followed" "$RC:$(calls '^api repos/{owner}/{repo}/pulls/2/merge-async/u9')" "1:0"
has "M6.1 says so" "is not this one" "$ERR"
gh_state '.requests = {}'
pending "$(sha_of 1)"
merge STACK-1
check "M7 our own pending request (409) is followed" "$RC:$(origin_main | grep -c "$BEFORE")" "0:0"
done_world

fresh
echo pending > "$GHD/merge-outcome"
merge STACK-1
check "M8 still pending at the deadline: exit 3" "$RC" "3"
has "M8.1 says to call again" "call merge-stack.sh again" "$ERR"
check "M8.2 no landing yet" "$(events_of CON-1 stack.landed)" "0"
rm "$GHD/merge-outcome"
merge STACK-1
check "M9 the next call finishes" "$RC:$(events_of CON-1 stack.landed)" "0:1"
done_world

echo "arguments, settings, permission"
fresh
merge STACK-1 "$(sha_of 1),$(sha_of 0)"
refused "A1 heads in another order" 1 "not the recorded heads"
merge STACK-1 "$(sha_of 1)"
refused "A2 only the top head" 1 "not the recorded heads"
for am in '{"enabled":true}' '{"enabled":true,"stacks":false}' '{"enabled":true,"stacks":"yes"}'; do
  config "$am"
  N="$(calls)"
  merge STACK-1
  refused "A3 $am" 1 "stack merging is off"
  check "A3.1 before anything is asked of GitHub" "$(calls)" "$N"
done
config '{"enabled":true,"stacks":true,"mergeMethod":"merge"}'
merge STACK-1
refused "A4 another merge method" 1 "squash only"
config '{"enabled":true,"stacks":true}'
printf '{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)"]}}' > "$MAIN/.claude/settings.json"
merge STACK-1
refused "A5 without the merge-stack.sh rule" 1 "merge-stack.sh:*"
printf '{"permissions":{"allow":[%s],"deny":["Bash(gh stack merge:*)"]}}' "$RULES" > "$MAIN/.claude/settings.json"
merge STACK-1
refused "A6 a deny rule on gh stack merge" 1 "covers the stack merge"
printf '{"permissions":{"allow":[%s]}}' "$RULES" > "$MAIN/.claude/settings.json"
merges "A1-6"
done_world

echo "the single-ticket path refuses a stack run"
# an open, green PR on the stack's work branch, at the reviewed head
work_pr() {
  git -C "$(swt STACK-1)" push -q origin stack/STACK-1/work
  local h; h="$(git -C "$(swt STACK-1)" rev-parse HEAD)"
  gh_state --arg h "$h" '.prs["90"] = (.prs["2"] + {number: 90, headRefName: "stack/STACK-1/work", baseRefName: "main", headRefOid: $h})'
}
single() { # <label>
  local sw h; sw="$(swt STACK-1)"; h="$(git -C "$sw" rev-parse HEAD)"
  N="$(calls)"
  run "$sw" "$S/merge-pr.sh" STACK-1 "$h"
  check "$1 merge-pr.sh exits 1" "$RC" "1"
  has "$1 names merge-stack.sh" "merge-stack.sh" "$ERR"
  run "$sw" "$S/check-merge-readiness.sh" "$sw" stack/STACK-1/work STACK-1 openspec
  check "$1 check-merge-readiness.sh exits 1" "$RC" "1"
  has "$1 and names it" "merge-stack.sh" "$ERR"
  run "$sw" "$S/check-pr-mergeable.sh" "$sw" stack/STACK-1/work --update-base
  check "$1 check-pr-mergeable.sh exits 1" "$RC" "1"
  has "$1 and names it too" "merge-stack.sh" "$ERR"
  check "$1 nothing was asked of GitHub" "$(calls)" "$N"
  check "$1 nothing merged" "$(calls '^pr merge'):$(origin_main)" "0:$BEFORE"
  check "$1 no lease is left behind" "$([ -e "$RUNS/STACK-1/locks/auditor.lease" ] && echo held || echo none)" "none"
}
fresh
config '{"enabled":true}'
work_pr
single "P1 agentMerge.stacks off:"
done_world
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2 false
stack build --human CON-1 CON-2
reviews STACK-1
stack open STACK-1
BEFORE="$(origin_main)"
work_pr
single "P2 a human's stack:"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
