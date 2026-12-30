#!/usr/bin/env bash
# CON-323: the security review of the PR-stack path. The stack path must never
# ask less than the single-ticket path; design.md's table "Every condition of
# the single path, and the stack's" names the cases here. See
# lib/stack-world.sh for the scratch world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-world.sh"

refused() { # <label> <rc> <needle>: refused, no merge request, main unmoved
  check "$1 exits $2" "$RC" "$2"
  has "$1 says why" "$3" "$ERR"
  check "$1 sent no merge request" "$(merge_calls)" "0"
  check "$1 left main alone" "$(origin_main)" "$BEFORE"
}
merges() { merge STACK-1; check "$1: control merges" "$RC:$(merge_calls)" "0:1"; [ "$RC" = 0 ] || echo "       $ERR"; }
fresh() { ready_world; BEFORE="$(origin_main)"; cp "$GHD/state.json" "$W/state.ok"; }
restore() { cp "$W/state.ok" "$GHD/state.json"; }
sha_of() { rec STACK-1 ".members[$1].commit"; }
gates() { run "$(swt STACK-1)" "$S/check-gate-verdicts.sh" "$(swt STACK-1)" STACK-1 openspec "$(git -C "$(swt STACK-1)" rev-parse HEAD)" origin/main; }
# run a hook just before the Nth next call that matches the exact arguments
hook_next() { # <args> <n> <script>
  local seen; seen="$(al_grep_count "$GHD/calls.log" -x -F -e "$1")"
  hook "$1" $((seen + $2)) "$3"
}
edit_state_hook() { # <file> <jq filter>
  printf '#!/usr/bin/env bash\njq %q %q > %q && mv %q %q\n' "$2" "$GHD/state.json" "$GHD/state.tmp" "$GHD/state.tmp" "$GHD/state.json" > "$1"
}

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
state_case() { # <label> <jq filter> <needle>: in a world of its own
  fresh; gh_state "$2"
  merge STACK-1
  refused "$1" 1 "$3"
  done_world
}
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
emit CON-1 '"kind":"escalation.answered","answer":"proceed-to-execution"'
ready STACK-1
check "X3.1 the owner's answer clears it, as for one ticket" "$RC" "0"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
verdict CON-1 evaluator "" FAIL "$C1H" "$RUNS/CON-1/evidence/evaluation-1.md"
emit CON-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
merge STACK-1
refused "X4 no answer clears a member's evaluator FAIL" 1 "evaluator gate not passed"
cp "$W/con1" "$RUNS/CON-1/events.jsonl"
TOPH="$(sha_of 1)"
verdict STACK-1 skeptic final REFUTE "$TOPH" "$RUNS/STACK-1/review/skeptic-final-1.md"
merge STACK-1
refused "X5 a refuted final gate of the stack" 1 "gate=final verdict: REFUTE"
emit STACK-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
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
# a hook script that runs the given command with the world's helpers
hook_script() { # <file> <command line>
  { echo '#!/usr/bin/env bash'; declare -f web_merge origin_ref plain_merge
    printf 'GHD=%q; ORIGIN=%q; SEED=%q\n%s\n' "$GHD" "$ORIGIN" "$SEED" "$2"; } > "$1"
}
# an ordinary squash merge of a PR that is in no stack any more, into its base
plain_merge() { # <pr>
  local ref into c
  ref="$(jq -r --arg n "$1" '.prs[$n].headRefName' "$GHD/state.json")"
  into="$(jq -r --arg n "$1" '.prs[$n].baseRefName' "$GHD/state.json")"
  git -C "$SEED" fetch -q origin
  c="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "origin/$ref^{tree}")" -p "$(origin_ref "$into")" -m "squash of #$1")"
  git -C "$SEED" push -q origin "$c:refs/heads/$into"
  jq --arg n "$1" --arg c "$c" --arg h "$(origin_ref "$ref")" '.prs[$n].state = "MERGED" | .prs[$n].headRefOid = $h | .prs[$n].mergeCommit = {oid: $c}' \
    "$GHD/state.json" > "$GHD/state.tmp" && mv "$GHD/state.tmp" "$GHD/state.json"
}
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
STACK_GET='api repos/{owner}/{repo}/stacks/3'
UNSTACK='api -X POST repos/{owner}/{repo}/stacks/3/unstack'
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
emit CON-1 '"kind":"escalation.answered","answer":"proceed-to-delivery"'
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
