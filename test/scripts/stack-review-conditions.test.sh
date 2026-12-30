#!/usr/bin/env bash
# CON-323: the security review of the PR-stack path, part 1: the conditions of a merge.
# The stack path must never ask less than the single-ticket path; design.md's
# table "Every condition of the single path, and the stack's" names the cases
# of the stack-review-*.test.sh files. See lib/stack-world.sh for the scratch
# world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-review.sh"

echo "1: a merge commit in a stack"
fresh
gates
check "M0 control: the reviewed top passes" "$RC" "0"
SW="$(swt STACK-1)"
# content that only a merge commit carries: no ordinary commit touches it
echo smuggled > "$SW/smuggled.txt"; git -C "$SW" add smuggled.txt
EVIL="$(git -C "$SW" commit-tree "$(git -C "$SW" write-tree)" -p HEAD -p origin/main -m "merge of main")"
git -C "$SW" reset -q --hard "$EVIL"
gates
check "M1 a merge commit after the review refuses" "$RC" "1"
has "M1.1 names the commit" "$EVIL" "$ERR"
has "M1.2 says why" "more than one parent" "$ERR"
reviews STACK-1
gates
check "M2 a merge commit in the reviewed range refuses too" "$RC" "1"
done_world

echo "2: which stack holds a ticket"
two_and_a_stale_third() {
  mk_world
  mk_member CON-1 one.txt one; mk_member CON-2 two.txt two; mk_member CON-3 three.txt three
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
  fix_member CON-3 three.txt "changed after its evaluator PASS"
}
offer_phase() { run "$(wt_of "$1")" "$S/assert-phase.sh" stack-offer "$(wt_of "$1")" "$(branch_of "$1")" "$1"; }
two_and_a_stale_third
offer_phase CON-3
check "H0 control: a stale evaluator PASS refuses the offer" "$RC" "1"
REC_FILE="$(record_of STACK-1)"; cp "$REC_FILE" "$W/record.ok"
echo '{ broken' > "$REC_FILE"
offer_phase CON-3
check "H1 a broken record beside an unrelated ticket stays strict" "$RC" "1"
offer CON-3
check "H1.1 and so does the offer" "$RC:$(events_of CON-3 stack.offer)" "1:0"
echo '{"members":[null]}' > "$REC_FILE"
offer_phase CON-3
check "H2 a record with unreadable members stays strict" "$RC" "1"
verdict CON-3 evaluator "" PASS "$(git -C "$(wt_of CON-3)" rev-parse HEAD)" "$RUNS/CON-3/evidence/evaluation-1.md"
offer CON-3
stack build CON-3 CON-1
check "H3 build still refuses when it cannot tell" "$RC" "1"
has "H3.1 says so" "cannot tell" "$ERR"
cp "$W/record.ok" "$REC_FILE"
fix_member CON-1 one.txt "a fix"
offer_phase CON-1
check "H4 control: a readable record that lists the ticket gives offer-in-stack" "$RC" "0"
printf 'process.stdout.write("holds STACK-1\\nSTACK-1\\n"); process.exit(1);\n' > "$S/lib/stack.cjs"
offer_phase CON-1
check "H5 a crash of stack.cjs stays strict, whatever it printed" "$RC" "1"
done_world

echo "3: every PR is judged like a single one"
state_case "S1 changes requested on the bottom PR only" '.prs["1"].reviewDecision = "CHANGES_REQUESTED"' "PR #1"
state_case "S2 a review required on the bottom PR" '.prs["1"].reviewDecision = "REVIEW_REQUIRED"' "PR #1"
state_case "S3 a BLOCKED bottom PR" '.prs["1"].mergeStateStatus = "BLOCKED"' "not mergeable: BLOCKED"
state_case "S4 an unlisted status" '.prs["1"].mergeStateStatus = "SOMETHING_NEW"' "SOMETHING_NEW"
state_case "S5 an UNSTABLE top PR" '.prs["2"].mergeStateStatus = "UNSTABLE"' "not mergeable: UNSTABLE"
state_case "S6 a conflicting bottom PR" '.prs["1"].mergeable = "CONFLICTING"' "PR #1"
state_case "S7 no reviewDecision field" 'del(.prs["1"].reviewDecision)' "PR #1"
state_case "S8 no mergeStateStatus field" 'del(.prs["1"].mergeStateStatus)' "PR #1"
state_case "S9 UNKNOWN that stays" '.prs["1"].mergeStateStatus = "UNKNOWN"' "UNKNOWN"
fresh; gh_state '.prs["1"].mergeStateStatus = "UNKNOWN"'
edit_state_hook "$W/clean.sh" '.prs["1"].mergeStateStatus = "CLEAN"'
hook_next 'pr view 1 --json mergeable,mergeStateStatus,reviewDecision' 2 "$W/clean.sh"
CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=5 CONCERTINO_CI_WAIT_TIMEOUT_SEC=5 ready STACK-1
check "S10 UNKNOWN is polled while it settles" "$RC" "0"
rm -f "$GHD/hooks.txt"
restore; gh_state '.prs["1"].reviewDecision = null'
merges "S1-10 (a null reviewDecision that is present)"
done_world
fresh
edit_state_hook "$W/late.sh" '.prs["1"].reviewDecision = "CHANGES_REQUESTED"'
hook_next 'api repos/{owner}/{repo}/stacks/3' 2 "$W/late.sh"
merge STACK-1
refused "S11 changes requested between readiness and the request" 1 "CHANGES_REQUESTED"
rm -f "$GHD/hooks.txt"; restore
edit_state_hook "$W/late.sh" '.prs["1"].mergeStateStatus = "BLOCKED"'
hook_next 'api repos/{owner}/{repo}/stacks/3' 2 "$W/late.sh"
merge STACK-1
refused "S12 BLOCKED between readiness and the request" 1 "BLOCKED"
done_world

echo "8: the base check is the last thing before the request"
fresh
git -C "$SEED" pull -q origin main 2>/dev/null
printf '#!/usr/bin/env bash\necho x > %q/late.txt; git -C %q add late.txt; git -C %q commit -q -m "main: late"; git -C %q push -q origin main\n' \
  "$SEED" "$SEED" "$SEED" "$SEED" > "$W/move.sh"
# the second stack read of merge-stack.sh is the final comparison
hook_next 'api repos/{owner}/{repo}/stacks/3' 2 "$W/move.sh"
merge STACK-1
check "B1 the base moving during the final comparison: exit 6" "$RC" "6"
check "B1.1 and no merge request" "$(merge_calls)" "0"
has "B1.2 naming what moved it" "main: late" "$ERR"
done_world

echo "4: names that git quotes"
# The reviewed top changes in one file with an awkward name: it must be seen.
for name in 'é.txt' 'q"uote.txt' $'new\nline.txt' 'br[1].txt' ':colon.txt'; do
  shown="${name//$'\n'/\\n}"
  mk_world
  mk_member CON-1 "$name" one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
  reviews STACK-1
  gates
  check "N0 [$shown] control: the reviewed top passes" "$RC" "0"
  fix_member CON-1 "$name" "changed after the stack's review"
  offer CON-1
  stack rebuild STACK-1
  gates
  check "N1 [$shown] a change to it is stale" "$RC" "4"
  done_world
done

echo "4: protected paths cannot be slipped past"
for name in 'record/é.txt' 'record/q"uote.txt' $'record/new\nline.txt' 'record/:colon.txt' 'record/br[1].txt'; do
  shown="${name//$'\n'/\\n}"
  mk_world
  mk_member CON-1 "$name" one; mk_member CON-2 two.txt two
  offer CON-1; offer CON-2
  config '{"enabled":true,"stacks":true,"protectedPaths":["record/**"]}'
  stack build CON-1 CON-2
  check "P1 [$shown] a protected path stops the stack" "$RC" "1"
  has "P1.1 [$shown] and is reported" "PROTECTED" "$ERR"
  done_world
done
mk_world
git -C "$SEED" pull -q origin main; mkdir -p "$SEED/record"; echo original > "$SEED/record/x.txt"
git -C "$SEED" add -A; git -C "$SEED" commit -q -m "main: record"; git -C "$SEED" push -q origin main
git -C "$MAIN" fetch -q origin
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
git -C "$(wt_of CON-1)" mv record/x.txt elsewhere.txt
git -C "$(wt_of CON-1)" commit -q -m "CON-1: move it out"
verdict CON-1 evaluator "" PASS "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
offer CON-1; offer CON-2
config '{"enabled":true,"stacks":true,"protectedPaths":["record/**"]}'
stack build CON-1 CON-2
check "P2 a rename out of a protected folder stops the stack" "$RC" "1"
has "P2.1 naming the old path" "PROTECTED record/x.txt" "$ERR"
done_world

echo "protected paths: jq failing after node succeeded refuses"
mk_world
mk_member CON-1 record/x.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
config '{"enabled":true,"stacks":true,"protectedPaths":["record/**"]}'
JQFAIL="$(mktemp -d)"
printf '#!/usr/bin/env bash\ncase "$*" in *".patterns[]?"*) exit 5 ;; esac\nexec %q "$@"\n' "$(command -v jq)" > "$JQFAIL/jq"
chmod +x "$JQFAIL/jq"
run "$MAIN" env PATH="$JQFAIL:$PATH" "$S/stack.sh" build CON-1 CON-2
check "J1 build refuses rather than load no patterns" "$RC" "1"
has "J1.1 says so" "protectedPaths" "$ERR"
check "J1.2 no stack is built" "$(ls "$RUNS" | grep -c '^STACK')" "0"
done_world

echo "6: read errors and unknown values"
fresh
SW="$(swt STACK-1)"; H="$(git -C "$SW" rev-parse HEAD)"
git -C "$SW" push -q origin stack/STACK-1/work
gh_state --arg h "$H" '.prs["90"] = (.prs["2"] + {number: 90, headRefName: "stack/STACK-1/work", baseRefName: "main", headRefOid: $h, mergeStateStatus: "BEHIND"})'
cp "$RUNS/STACK-1/events.jsonl" "$W/log.ok"
chmod 000 "$RUNS/STACK-1/events.jsonl"
N="$(calls)"
run "$SW" "$S/merge-pr.sh" STACK-1 "$H"
check "E1 an unreadable stack log: merge-pr.sh refuses" "$RC" "1"
has "E1.1 as a stack run" "merge-stack.sh" "$ERR"
run "$SW" "$S/check-merge-readiness.sh" "$SW" stack/STACK-1/work STACK-1 openspec
has "E2 so does check-merge-readiness.sh" "merge-stack.sh" "$ERR"
run "$SW" "$S/check-pr-mergeable.sh" "$SW" stack/STACK-1/work --update-base
check "E3 and check-pr-mergeable.sh, before it merges or pushes anything" "$RC:$(calls)" "1:$N"
chmod 644 "$RUNS/STACK-1/events.jsonl"
# only an explicit complete=true says that a stack landed
emit STACK-1 '"kind":"stack.landed","stack":"STACK-1","pr":2,"commit":"x","head":"y","complete":"no"'
check "E4 an unknown value of complete is not \"landed\"" "$(node "$S/lib/stack.cjs" state "$MAIN" STACK-1)" "partial"
cp "$W/log.ok" "$RUNS/STACK-1/events.jsonl"
done_world

echo "7: conditions of the single path, on the stack path"
state_case "R1 a draft bottom PR" '.prs["1"].isDraft = true' "is a draft"
state_case "R2 a bottom PR from a fork" '.prs["1"].isCrossRepository = true' "another repository"
state_case "R3 a closed bottom PR" '.prs["1"].state = "CLOSED"' "not open"
state_case "R4 a bottom PR moved to another base" '.prs["1"].baseRefName = "other"' "base is 'other'"
state_case "R5 GitHub's stack on another base" '.stacks["3"].base = "other"' "not on main"
fresh
run "$MAIN" "$S/merge-stack.sh" STACK-1 "$(heads STACK-1)"
refused "R6 not the stack's worktree" 1 "not STACK-1's worktree"
git -C "$(swt STACK-1)" checkout -q --detach
merge STACK-1
refused "R7 a detached HEAD" 1 "detached"
git -C "$(swt STACK-1)" checkout -q stack/STACK-1/work
git -C "$(swt STACK-1)" commit -q --allow-empty -m "on the stack"
merge STACK-1
refused "R8 a commit on the stack's branch" 1 "not the built top"
git -C "$(swt STACK-1)" reset -q --hard "$(sha_of 1)"
# the base moves after the readiness check, before the request
git -C "$SEED" pull -q origin main 2>/dev/null
printf '#!/usr/bin/env bash\necho x > %q/late.txt; git -C %q add late.txt; git -C %q commit -q -m "main: late"; git -C %q push -q origin main\n' \
  "$SEED" "$SEED" "$SEED" "$SEED" > "$W/move.sh"
hook_next 'api repos/{owner}/{repo}/stacks/3' 1 "$W/move.sh"
merge STACK-1
check "R9 the base moving after the readiness check: exit 6, no request" "$RC:$(merge_calls)" "6:0"
rm -f "$GHD/hooks.txt"
done_world

fresh
GITFAIL="$(mktemp -d)"
printf '#!/usr/bin/env bash\ncase "$*" in *"+refs/heads/main:refs/remotes/origin/main"*) [ -f %q ] && { echo "fatal: stub" >&2; exit 1; } ;; esac\nexec %q "$@"\n' \
  "$W/fetch-fail" "$(command -v git)" > "$GITFAIL/git"
chmod +x "$GITFAIL/git"
touch "$W/fetch-fail"
run "$(swt STACK-1)" env PATH="$GITFAIL:$PATH" "$S/merge-stack.sh" STACK-1 "$(heads STACK-1)"
refused "R10 a base that cannot be fetched" 1 "could not fetch"
rm "$W/fetch-fail"
run "$(swt STACK-1)" env PATH="$GITFAIL:$PATH" "$S/merge-stack.sh" STACK-1 "$(heads STACK-1)"
check "R10.1 control: the same wrapper without the failure merges" "$RC" "0"
done_world

fresh
echo lie > "$GHD/merge-outcome"
merge STACK-1
check "R11 a \"merged\" answer that no PR shows is not a merge" "$RC:$(events_of CON-1 stack.landed)" "1:0"
has "R11.1 and says it may have merged" "may have merged" "$ERR"
done_world
fresh
touch "$GHD/put-lost"
merge STACK-1
check "R12 a lost answer after the merge: GitHub's state decides" "$RC:$(events_of CON-1 stack.landed)" "0:1"
done_world
fresh
merge STACK-1
check "R13 the request merges directly, squashed, at the top head" \
  "$(jq -r '[.requests[].details | .merge_action, .merge_method, .expected_head_sha] | join(" ")' "$GHD/state.json")" \
  "direct_merge squash $(sha_of 1)"
done_world

fresh
cp "$RUNS/CON-1/events.jsonl" "$W/con1"; cp "$RUNS/STACK-1/events.jsonl" "$W/stack1"
verdict CON-1 evaluator "" FAIL "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
merge STACK-1
refused "V1 a member whose latest evaluator verdict is FAIL" 1 "member CON-1: evaluator gate not passed"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
for gate in evaluator final; do
  cp "$W/stack1" "$RUNS/STACK-1/events.jsonl"
  case "$gate" in evaluator) sed -i.bak '/"role":"evaluator"/d' "$RUNS/STACK-1/events.jsonl" ;; *) sed -i.bak '/"gate":"final"/d' "$RUNS/STACK-1/events.jsonl" ;; esac
  merge STACK-1
  refused "V2 no $gate verdict for the stack" 1 "MISSING"
done
cp "$W/stack1" "$RUNS/STACK-1/events.jsonl"
config '{"enabled":true,"stacks":true,"protectedPaths":"one.txt"}'
merge STACK-1
refused "V3 protectedPaths that is not an array: a human merges" 5 "not an array"
config '{"enabled":true,"stacks":true}'
H="$(git -C "$(swt STACK-1)" rev-parse HEAD)"
ready STACK-1 --audit
check "V4 --audit holds the lease" "$([ -e "$RUNS/STACK-1/locks/auditor.lease" ] && echo held || echo none)" "held"
run "$MAIN" env CONCERTINO_ROLE=auditor "$S/emit-event.sh" verdict ticket=STACK-1 role=auditor verdict=MERGE category=mechanical "head_sha=$H"
check "V4.1 the auditor's verdict releases it" "$([ -e "$RUNS/STACK-1/locks/auditor.lease" ] && echo held || echo none)" "none"
merges "V1-4"
done_world

mk_world
mk_member CON-1 one.txt one
mkdir -p "$(wt_of CON-1)/.husky"; echo 'echo hook' > "$(wt_of CON-1)/.husky/pre-commit"
git -C "$(wt_of CON-1)" add -A; git -C "$(wt_of CON-1)" commit -q -m "CON-1: a hook"
verdict CON-1 evaluator "" PASS "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
offer CON-1
check "V5 a commit-gate-chain change without its evidence is not offered" "$RC:$(events_of CON-1 stack.offer)" "1:0"
has "V5.1 says so" "gate-chain" "$ERR"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
