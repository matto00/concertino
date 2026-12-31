#!/usr/bin/env bash
# Shell tests for core/scripts/stack.sh (CON-323): offer, build, rebuild, open,
# close and landed, and what cleanup.sh does with a landed member. See
# lib/stack-world.sh for the scratch world and the gh stub.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-world.sh"

echo "offer"
mk_world
mk_member CON-1 one.txt one no-eval
offer CON-1
check "O1 without an evaluator PASS the offer exits 1" "$RC" "1"
has "O1.1 names the evaluator" "evaluator gate not passed" "$ERR"
check "O1.2 nothing is recorded" "$(events_of CON-1 stack.offer)" "0"
verdict CON-1 evaluator "" PASS "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
echo dirty > "$(wt_of CON-1)/one.txt"
offer CON-1
check "O2 uncommitted changes refuse" "$RC" "1"
git -C "$(wt_of CON-1)" checkout -q one.txt
offer CON-1 false
check "O3 control: the same ticket is offered" "$RC" "0"
EV="$(grep '"kind":"stack.offer"' "$RUNS/CON-1/events.jsonl")"
check "O3.1 the head is recorded" "$(jq -r .head <<<"$EV")" "$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
check "O3.2 whether an agent may merge it" "$(jq -r .agent_merge <<<"$EV")" "false"
printf 'changed later\n' > "$W/body-CON-1.md"
check "O3.3 the body was copied into the run's record" "$(cat "$(jq -r .body <<<"$EV")")" "Body of CON-1"
done_world

echo "build"
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1
stack build CON-1 CON-2
check "B0 a member that was never offered refuses" "$RC" "1"
has "B0.1 names it" "CON-2 was never offered" "$ERR"
offer CON-2
stack build CON-1
check "B0.2 one ticket is not a stack" "$RC" "1"
HEAD1="$(git -C "$(wt_of CON-1)" rev-parse HEAD)"; HEAD2="$(git -C "$(wt_of CON-2)" rev-parse HEAD)"
stack build CON-1 CON-2
check "B1 two offered members build" "$RC" "0"
has "B1.1 READY names the stack" "READY stack=STACK-1" "$OUT"
has "B1.2 READY names the review directory" "READY review=$RUNS/STACK-1/review" "$OUT"
SW="$(swt STACK-1)"
check "B1.3 the stack's worktree holds both" "$(cat "$SW/one.txt" "$SW/two.txt" | tr '\n' ' ')" "one two "
check "B1.4 two commits lie above the base" "$(git -C "$SW" rev-list --count origin/main..HEAD)" "2"
check "B1.5 each has one parent" "$(git -C "$SW" rev-list --merges --count origin/main..HEAD)" "0"
check "B1.6 member 1's branch is unchanged" "$(git -C "$MAIN" rev-parse "$(branch_of CON-1)")" "$HEAD1"
check "B1.7 member 2's branch is unchanged" "$(git -C "$MAIN" rev-parse "$(branch_of CON-2)")" "$HEAD2"
check "B1.8 the subject is the offer's title" "$(git -C "$SW" log -1 --format=%s)" "CON-2: the change"
check "B1.9 the author is the member's" "$(git -C "$SW" log -1 --format=%an)" "Author CON-2"
has "B1.10 the Co-Authored-By trailer is kept" "Co-Authored-By: Helper <h@h.test>" "$(git -C "$SW" log -1 --format=%B)"
check "B1.11 run.start names the members" "$(jq -r 'select(.kind=="run.start") | .stack' "$RUNS/STACK-1/events.jsonl")" "CON-1,CON-2"
MD="$(cat "$RUNS/STACK-1/review/stack.md")"
has "B1.12 stack.md names a member's change directory" "openspec/changes/archive/x-CON-2" "$MD"
has "B1.13 and its own evaluator report" "$RUNS/CON-1/evidence/evaluation-1.md" "$MD"
has "B1.14 and the commit below" "Commit below: $(git -C "$SW" rev-parse HEAD~1)" "$MD"
check "B1.15 the stack's worktree is clean" "$(git -C "$SW" status --porcelain)" ""
check "B1.16 nothing was asked of GitHub" "$(calls)" "0"
stack build CON-1 CON-2
check "B2 a ticket already in an open stack refuses" "$RC" "1"
has "B2.1 names the stack" "already in STACK-1" "$ERR"
done_world

mk_world
mk_member CON-1 shared.txt "lower version"; mk_member CON-2 shared.txt "upper version"
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "B3 a conflict exits 1" "$RC" "1"
has "B3.1 names the ticket" "CON-2 conflicts" "$ERR"
has "B3.2 names the file" "shared.txt" "$ERR"
check "B3.3 no stack run is left" "$(ls "$RUNS" | grep -c '^STACK' )" "0"
check "B3.4 no worktree is left" "$([ -e "$MAIN/.concertino/worktrees/stack" ] && echo left || echo none)" "none"
check "B3.5 no branch is left" "$(git -C "$MAIN" for-each-ref refs/heads/stack)" ""
done_world

mk_world
mk_member CON-1 one.txt one
git -C "$MAIN" worktree add -q -b "$(branch_of CON-2)" "$(wt_of CON-2)" "$(branch_of CON-1)" 2>/dev/null
echo two > "$(wt_of CON-2)/two.txt"; git -C "$(wt_of CON-2)" add -A; git -C "$(wt_of CON-2)" commit -q -m "CON-2: work"
H2="$(git -C "$(wt_of CON-2)" rev-parse HEAD)"
emit CON-2 "\"kind\":\"run.start\",\"branch\":\"$(branch_of CON-2)\",\"worktree\":\"$(wt_of CON-2)\",\"harness\":\"claude-code\""
mkdir -p "$RUNS/CON-2/evidence"; echo r > "$RUNS/CON-2/evidence/r.md"
verdict CON-2 skeptic design CONFIRM "$H2" "$RUNS/CON-2/evidence/r.md"
verdict CON-2 evaluator "" PASS "$H2" "$RUNS/CON-2/evidence/r.md"
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "B4 members that share commits refuse" "$RC" "1"
has "B4.1 says so" "members share commits" "$ERR"
has "B4.2 names both" "CON-1 CON-2" "$ERR"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
move_base
git -C "$(wt_of CON-2)" fetch -q origin main
git -C "$(wt_of CON-2)" merge -q --no-edit origin/main
verdict CON-2 evaluator "" PASS "$(git -C "$(wt_of CON-2)" rev-parse HEAD)" "$RUNS/CON-2/evidence/evaluation-1.md"
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "B5 a member with a merge of main in its branch builds" "$RC" "0"
check "B5.1 as one commit on the one below" "$(git -C "$(swt STACK-1)" rev-list --count origin/main..HEAD)" "2"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 one.txt one
git -C "$(wt_of CON-2)" rm -q -r one.txt openspec
git -C "$(wt_of CON-2)" commit -q -m "CON-2: taken back"
verdict CON-2 evaluator "" PASS "$(git -C "$(wt_of CON-2)" rev-parse HEAD)" "$RUNS/CON-2/evidence/evaluation-1.md"
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "B6 a member that changes nothing refuses" "$RC" "1"
has "B6.1 says so" "changes nothing" "$ERR"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
fix_member CON-2 two.txt "two, later" pass
stack build CON-1 CON-2
check "B7 a branch that moved after the offer refuses" "$RC" "1"
has "B7.1 says to offer again" "offer it again" "$ERR"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2 false
stack build CON-1 CON-2
check "H1 a reserved ticket stops the stack" "$RC" "1"
has "H1.1 names it" "may not merge CON-2" "$ERR"
check "H1.2 no stack is built" "$(ls "$RUNS" | grep -c '^STACK')" "0"
stack build --human CON-1 CON-2
check "H2 --human builds it" "$RC" "0"
check "H2.1 run.start says human" "$(jq -r 'select(.kind=="run.start") | .human' "$RUNS/STACK-1/events.jsonl")" "true"
check "H2.2 the record says human" "$(rec STACK-1 .human)" "true"
reviews STACK-1
stack rebuild STACK-1
check "H2.3 a rebuild keeps it" "$RC:$(rec STACK-1 .human)" "0:true"
done_world

mk_world
mk_member CON-1 record/x.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
config '{"enabled":true,"stacks":true,"protectedPaths":["record/**"]}'
stack build CON-1 CON-2
check "H3 a protected path stops the stack" "$RC" "1"
has "H3.1 names the path and the ticket" "PROTECTED record/x.txt (ticket CON-1)" "$ERR"
config '{"enabled":true,"stacks":true,"protectedPaths":["elsewhere/**"]}'
stack build CON-1 CON-2
check "H3.2 control: with another pattern it builds" "$RC" "0"
done_world

echo "open"
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build CON-1 CON-2
stack open STACK-1
check "P1 without the stack's reviews open refuses" "$RC" "1"
check "P1.1 and no PR is created" "$(pr_creates)" "0"
reviews STACK-1 CON-1
stack open STACK-1
check "P2 a report without one ticket refuses" "$RC" "1"
has "P2.1 names it" "section for CON-2" "$ERR"
check "P2.2 and no PR is created" "$(pr_creates)" "0"
reviews STACK-1
run "$(swt STACK-1)" "$S/persist-evidence.sh" STACK-1 "$RUNS/STACK-1/review/evaluation-1.md"
check "P2.3 a report in the review directory can be persisted into the run's record" "$RC" "0"
has "P2.4 with a ref inside it" "READY ref=$RUNS/STACK-1/evidence/" "$OUT"
touch "$GHD/link-fail"
stack open STACK-1
check "P3 a failed link exits 1" "$RC" "1"
check "P3.1 after creating both PRs" "$(pr_creates)" "2"
rm "$GHD/link-fail"
stack open STACK-1
check "P4 the repeated call finishes" "$RC" "0"
check "P4.1 without creating more PRs" "$(pr_creates)" "2"
has "P4.2 prints the PRs" "PR ticket=CON-2 pr=2" "$OUT"
check "P4.3 the bottom PR is on main" "$(jq -r '.prs["1"].baseRefName' "$GHD/state.json")" "main"
check "P4.4 the upper PR is on the lower branch" "$(jq -r '.prs["2"].baseRefName' "$GHD/state.json")" "stack/STACK-1/a1/CON-1"
check "P4.5 the branches are at the built commits" "$(origin_ref stack/STACK-1/a1/CON-1),$(origin_ref stack/STACK-1/a1/CON-2)" "$(heads STACK-1)"
has "P4.6 the PR body says not to merge a part" "do not merge a lower part" "$(jq -r '.prs["1"].body' "$GHD/state.json")"
LINKS="$(calls '^api -X POST repos/{owner}/{repo}/stacks ')"
stack open STACK-1
check "P5 a third call changes nothing" "$RC:$(pr_creates):$(calls '^api -X POST repos/{owner}/{repo}/stacks ')" "0:2:$LINKS"
lacks "P6 default triggers: the bottom PR's missing second run is not waited for" "no workflow run of PR #1" "$OUT"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
stack build CON-1 CON-2
reviews STACK-1
config '{"enabled":true,"stacks":true,"stackLowerChecks":["build"]}' '{"requiredChecks":["build","full"]}'
stack open STACK-1
check "P7 light lower results: the bottom PR is waited for, and time running out is not a failure" "$RC" "0"
has "P7.1 with a NOTE" "NOTE no workflow run of PR #1" "$OUT"
done_world

echo "a fix inside a stack, and rebuild"
ready_world
SW="$(swt STACK-1)"
fix_member CON-1 one.txt "one, fixed"
offer CON-1
check "R1 an offer for a fix is accepted with the old evaluator PASS" "$RC" "0"
has "R1.1 and records the stack" "stack=STACK-1" "$OUT"
stack rebuild STACK-1
check "R2 rebuild takes it" "$RC" "0"
check "R2.1 as attempt 2" "$(rec STACK-1 .attempt)" "2"
check "R2.2 the old PRs are closed" "$(jq -r '[.prs[].state] | join(",")' "$GHD/state.json")" "CLOSED,CLOSED"
check "R2.3 the old branches are gone" "$(origin_ref stack/STACK-1/a1/CON-1),$(origin_ref stack/STACK-1/a1/CON-2)" "absent,absent"
check "R2.4 GitHub's stack was dissolved" "$(jq -r '[.stacks[].open] | join(",")' "$GHD/state.json")" "false"
check "R2.5 the worktree is on the new top, clean" "$(cat "$SW/one.txt"):$(git -C "$SW" status --porcelain)" "one, fixed:"
check "R2.6 the next evaluation report is number 2" "$("$S/next-report-number.sh" "$RUNS/STACK-1/review" evaluation | sed 's/.*number=\([0-9]*\).*/\1/')" "2"
ready STACK-1
check "R2.7 not open yet: readiness refuses" "$RC" "1"
stack close STACK-1
check "R3 close" "$RC" "0"
stack build CON-1 CON-2
check "R4 a new build refuses a fix the evaluator has not passed" "$RC" "1"
has "R4.1 names the ticket" "CON-1: its gates do not hold" "$ERR"
verdict CON-1 evaluator "" PASS "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
stack build CON-1 CON-2
check "R4.2 control: once it has, it builds STACK-2" "$RC:$(ls "$RUNS" | grep -c '^STACK')" "0:2"
done_world

echo "CON-339: a rebuild with changed content after the owner cleared the final gate"
ready_world
echo refused > "$RUNS/STACK-1/review/refusal.md"
verdict STACK-1 skeptic final REFUTE "$(git -C "$(swt STACK-1)" rev-parse HEAD)" "$RUNS/STACK-1/review/refusal.md"
owner STACK-1 proceed-to-delivery
ready STACK-1
check "O1 the owner's answer clears the stack's final gate" "$RC" "0"
fix_member CON-1 one.txt "one, changed after the answer"
offer CON-1
stack rebuild STACK-1
check "O2 rebuild" "$RC" "0"
TOP="$(git -C "$(swt STACK-1)" rev-parse HEAD)"
verdict STACK-1 evaluator "" PASS "$TOP" "$RUNS/STACK-1/review/evaluation-1.md"
run "$(swt STACK-1)" "$S/check-gate-verdicts.sh" "$(swt STACK-1)" STACK-1 openspec "$TOP" origin/main
check "O3 the final gate is not covered by the old answer" "$RC" "4"
has "O3.1 it is STALE" "STALE skeptic" "$ERR"
done_world

echo "CON-339: an evaluator override is not offered to a stack"
mk_world
mk_member CON-1 one.txt one
verdict CON-1 evaluator "" FAIL "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
owner CON-1 proceed-past-evaluation
offer CON-1
check "V1 the offer is refused" "$RC:$(events_of CON-1 stack.offer)" "1:0"
has "V1.1 names the ticket and says to deliver it alone" "deliver it as a single ticket" "$ERR"
done_world

echo "CON-339: a stale override of a final CONFIRM that has no report refuses the offer"
mk_world
mk_member CON-1 one.txt one
verdict CON-1 skeptic final CONFIRM "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/gone.md"
owner CON-1 proceed-to-delivery
offer CON-1
check "V2 control: the override covers the offered code" "$RC" "0"
done_world
mk_world
mk_member CON-1 one.txt one
verdict CON-1 skeptic final CONFIRM "$(git -C "$(wt_of CON-1)" rev-parse HEAD)" "$RUNS/CON-1/evidence/gone.md"
owner CON-1 proceed-to-delivery
fix_member CON-1 one.txt "one, changed after the answer" pass
offer CON-1
check "V3 code changed after the answer: the offer is refused" "$RC:$(events_of CON-1 stack.offer)" "1:0"
has "V3.1 and says why" "CONFIRM that does not count, and the owner's answer does not cover this code: report missing" "$ERR"
done_world

echo "close"
mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two; mk_member CON-3 three.txt three
offer CON-1; offer CON-2; offer CON-3
stack build CON-1 CON-2 CON-3
reviews STACK-1
stack open STACK-1
# somebody else pushed to one stack branch
git -C "$SEED" push -qf origin main:refs/heads/stack/STACK-1/a1/CON-3
stack close STACK-1
check "C1 close" "$RC" "0"
check "C1.1 the PRs are closed" "$(jq -r '[.prs[].state] | unique | join(",")' "$GHD/state.json")" "CLOSED"
check "C1.2 the branches at the recorded head are deleted" "$(origin_ref stack/STACK-1/a1/CON-1),$(origin_ref stack/STACK-1/a1/CON-2)" "absent,absent"
check "C1.3 a moved one is left" "$(origin_ref stack/STACK-1/a1/CON-3)" "$(origin_main)"
has "C1.4 and named" "left stack/STACK-1/a1/CON-3" "$OUT"
check "C1.5 stack.abandoned is recorded" "$(events_of STACK-1 stack.abandoned)" "1"
stack build CON-1 CON-2
check "C2 the others build a new stack" "$RC" "0"
has "C2.1 with a new number" "READY stack=STACK-2" "$OUT"
check "C2.2 of those two" "$(rec STACK-2 '[.members[].ticket] | join(",")')" "CON-1,CON-2"
reviews STACK-2
stack open STACK-2
ready STACK-2
check "C2.3 their own verdicts still count" "$RC" "0"
done_world

echo "a human merges; cleanup"
ready_world
fix_member CON-2 two.txt "a commit that was not built in"
web_merge 2
stack landed STACK-1
check "L1 landed records a whole human merge" "$RC" "0"
check "L1.1 one LANDED line per ticket" "$(al_grep_count_str "$OUT" -e '^LANDED ticket=CON-')" "2"
check "L1.2 the member's log has stack.landed" "$(events_of CON-1 stack.landed)" "1"
EV="$(grep '"kind":"stack.landed"' "$RUNS/CON-1/events.jsonl")"
check "L1.3 with the member head" "$(jq -r .head <<<"$EV")" "$(git -C "$(wt_of CON-1)" rev-parse HEAD)"
check "L1.4 and a commit on the base" "$(git --git-dir="$ORIGIN" merge-base --is-ancestor "$(jq -r .commit <<<"$EV")" main && echo on-base)" "on-base"
stack landed STACK-1
check "L1.5 a repeat adds no second record" "$(events_of CON-1 stack.landed):$(events_of STACK-1 stack.landed)" "1:1"
stack close STACK-1
check "L2 close after landing removes the stack's branches" "$RC:$(origin_ref stack/STACK-1/a1/CON-2)" "0:absent"
cleanup() { run "$MAIN" env CONCERTINO_CLEANUP_SKIP_SYNC=1 "$S/cleanup.sh" --phase4 "$1" "" "" "$2"; }
cleanup "$(wt_of CON-1)" CON-1
check "L3 cleanup of a landed member" "$RC" "0"
check "L3.1 removes its worktree and branch" "$([ -d "$(wt_of CON-1)" ] && echo wt)$(git -C "$MAIN" for-each-ref "refs/heads/$(branch_of CON-1)")" ""
cleanup "$(wt_of CON-2)" CON-2
check "L4 a commit added after the build keeps the branch" "$(git -C "$MAIN" for-each-ref --format='%(refname:short)' "refs/heads/$(branch_of CON-2)")" "$(branch_of CON-2)"
move_base
cleanup "$(swt STACK-1)" STACK-1
check "L5 the stack's own branch goes although the base moved on" "$RC:$(git -C "$MAIN" for-each-ref refs/heads/stack)" "0:"
done_world

ready_world
web_merge 1
stack rebuild STACK-1
check "M1 rebuild refuses a partly merged stack before it is recorded" "$RC" "1"
has "M1.1 and says what to run" "stack.sh landed" "$ERR"
stack close STACK-1
check "M2 close refuses an unrecorded merge" "$RC" "1"
stack landed STACK-1
check "M3 landed reports a part" "$RC" "0"
has "M3.1 PARTIAL names both sides" "PARTIAL stack=STACK-1 landed=CON-1 open=CON-2" "$OUT"
check "M3.2 only the merged member has a record" "$(events_of CON-1 stack.landed):$([ -f "$RUNS/CON-2/events.jsonl" ] && events_of CON-2 stack.landed)" "1:0"
stack rebuild STACK-1
check "M4 rebuild refuses from then on" "$RC" "1"
merge STACK-1
check "M5 so does merge-stack.sh, with no request" "$RC:$(merge_calls)" "1:1"
stack close STACK-1
check "M6 close dissolves the rest" "$RC" "0"
check "M6.1 the unmerged PR is closed" "$(jq -r '.prs["2"].state' "$GHD/state.json")" "CLOSED"
mk_member CON-3 three.txt three; offer CON-3
stack build CON-2 CON-3
check "M7 the unmerged ticket is free for a new stack" "$RC" "0"
done_world

echo "a stack's installed modules match its own lockfile"
# `npm ci` writes the lockfile it installed from into node_modules/installed.
# Each lockfile lists one package, told apart by its tag (CON-351).
lockjson() { printf '{"lockfileVersion":3,"tag":"%s","packages":{"node_modules/dep":{"version":"1.0.0"}}}' "$1"; }
# A folder the main checkout's `npm ci` would have produced from lock <tag>.
install_fixture() { # <frontend dir> <tag>
  mkdir -p "$1/node_modules/dep"
  echo '{"name":"dep","version":"1.0.0"}' > "$1/node_modules/dep/package.json"
  lockjson "$2" > "$1/node_modules/installed"
}
NPM_BIN="$(mktemp -d)"
cat > "$NPM_BIN/npm" <<'EOF'
#!/usr/bin/env bash
[ "$1" = ci ] || exit 2
echo "$PWD" >> "$NPM_LOG"
rm -rf node_modules; mkdir -p node_modules
[ ! -e "$NPM_FAIL" ] || { echo partial > node_modules/installed; exit 1; }
if [ -f npm-shrinkwrap.json ]; then cp npm-shrinkwrap.json node_modules/installed; else cp package-lock.json node_modules/installed; fi
EOF
chmod +x "$NPM_BIN/npm"
mod_world() {
  mk_world
  export NPM_LOG="$W/npm.log" NPM_FAIL="$W/npm-fail"
  git -C "$SEED" pull -q origin main; mkdir -p "$SEED/frontend"
  echo '{}' > "$SEED/frontend/package.json"; lockjson lock-v1 > "$SEED/frontend/package-lock.json"
  git -C "$SEED" add -A; git -C "$SEED" commit -q -m "main: frontend"; git -C "$SEED" push -q origin main
  git -C "$MAIN" pull -q origin main
  echo 'node_modules/' >> "$MAIN/.git/info/exclude"
  install_fixture "$MAIN/frontend" lock-v1
}
# The tag of an installed lockfile; anything else in the file is shown as it is.
tag_of() { [ -f "$1" ] || return 1; jq -er .tag "$1" 2>/dev/null || cat "$1"; }
modules() { tag_of "$(swt STACK-1)/frontend/node_modules/installed" || echo none; }
installs() { al_or_absent "$W" "$NPM_LOG" 0 al_file_lines "$NPM_LOG"; }
main_modules() { tag_of "$MAIN/frontend/node_modules/installed" || echo gone; }
mstack() { run "$MAIN" env PATH="$NPM_BIN:$PATH" CONCERTINO_LINK_MODULES=frontend/node_modules "$S/stack.sh" "$@"; }

mod_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
mstack build CON-1 CON-2
check "N1 control: an unchanged lockfile links the main checkout's modules" "$RC:$(modules):$(installs)" "0:lock-v1:0"
reviews STACK-1
fix_member CON-1 one.txt "a fix"
offer CON-1
mstack rebuild STACK-1
check "N2 control: a rebuild with the same lockfile installs nothing" "$RC:$(modules):$(installs)" "0:lock-v1:0"
fix_member CON-1 frontend/package-lock.json "$(lockjson lock-v2)"
offer CON-1
mstack rebuild STACK-1
check "N3a rebuild whose lockfile changed installs it" "$RC:$(modules):$(installs)" "0:lock-v2:1"
check "N3.1 and leaves the main checkout's modules alone" "$(main_modules)" "lock-v1"
fix_member CON-1 frontend/package-lock.json "$(lockjson lock-v3)"
offer CON-1
TOP_BEFORE="$(git -C "$(swt STACK-1)" rev-parse HEAD)"; ATTEMPT="$(rec STACK-1 .attempt)"
touch "$NPM_FAIL"
mstack rebuild STACK-1
check "N4 a failed install stops the rebuild" "$RC" "1"
has "N4.1 says why" "npm ci" "$ERR"
check "N4.2 the worktree and the record stay at the old attempt" \
  "$(git -C "$(swt STACK-1)" rev-parse HEAD):$(rec STACK-1 .attempt)" "$TOP_BEFORE:$ATTEMPT"
check "N4.3 no half-installed modules are left to test against" "$([ "$(modules)" = partial ] && echo partial || echo ok)" "ok"
check "N4.4 the main checkout's are untouched" "$(main_modules)" "lock-v1"
rm "$NPM_FAIL"
mstack rebuild STACK-1
check "N5 the next rebuild installs and passes" "$RC:$(modules)" "0:lock-v3"
# modules that are a link into the main checkout are never installed through
rm -rf "$(swt STACK-1)/frontend/node_modules"
ln -s "$MAIN/frontend/node_modules" "$(swt STACK-1)/frontend/node_modules"
fix_member CON-1 frontend/package-lock.json "$(lockjson lock-v4)"
offer CON-1
mstack rebuild STACK-1
check "N6 a linked modules folder is replaced, not written through" "$RC:$(modules):$(main_modules)" "0:lock-v4:lock-v1"

# CON-351: an unfinished install is redone even though the lockfile note matches
markers() {
  al_output_lines ls "$(git -C "$(swt STACK-1)" rev-parse --absolute-git-dir)/concertino-installs"
}
mark_unfinished() {
  bash -c 'source "$0/lib/worktree-packages.sh"; pkg_mark "$1" "$2" install' "$S" "$(swt STACK-1)" "$1"
}
mark_unfinished frontend/node_modules; echo half > "$(swt STACK-1)/frontend/node_modules/installed"
mark_unfinished gone/node_modules   # stale: no longer named
check "N6.0 control: two installs are pending" "$(markers)" "2"
fix_member CON-1 one.txt "another fix"
offer CON-1
mstack rebuild STACK-1
check "N6.1 a rebuild redoes an unfinished install and clears it and a stale marker" "$RC:$(modules):$(markers)" "0:lock-v4:0"
# a top with a shrinkwrap file only is installed from it, and never copied
git -C "$(wt_of CON-1)" mv frontend/package-lock.json frontend/npm-shrinkwrap.json
fix_member CON-1 frontend/npm-shrinkwrap.json "$(lockjson wrap-v1)"
offer CON-1
BEFORE="$(installs)"
mstack rebuild STACK-1
check "N6.2 a shrinkwrap-only folder is installed with npm ci" "$RC:$(modules):$(($(installs) - BEFORE))" "0:wrap-v1:1"
done_world

mod_world
mk_member CON-1 frontend/package-lock.json "$(lockjson lock-v2)"; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
touch "$NPM_FAIL"
mstack build CON-1 CON-2
check "N7 a failed install stops the build" "$RC" "1"
has "N7.1 says why" "npm ci" "$ERR"
check "N7.2 and leaves no stack run, worktree or branch" \
  "$(ls "$RUNS" | grep -c '^STACK'):$(git -C "$MAIN" for-each-ref refs/heads/stack)$([ -e "$(swt STACK-1)" ] && echo worktree)" "0:"
rm "$NPM_FAIL"
mstack build CON-1 CON-2
check "N8 a build installs for the top's lockfile, not the base's" "$RC:$(modules)" "0:lock-v2"
check "N8.1 and leaves the main checkout's modules alone" "$(main_modules)" "lock-v1"
done_world

echo "setup-worktree: the members argument"
mk_world
setup() { run "$MAIN" "$S/setup-worktree.sh" "$@"; }
setup STACK-5 stack/STACK-5/work
check "T1 a stack id without members refuses" "$RC" "1"
has "T1.1 says so" "needs its members" "$ERR"
setup CON-9 feature/x/CON-9 default CON-1,CON-2
check "T2 members for a ticket id refuse" "$RC" "1"
setup STACK-5 stack/STACK-5/work default CON-1,STACK-2
check "T3 a stack as a member refuses" "$RC" "1"
check "T3.1 no worktree was made" "$([ -e "$MAIN/.concertino/worktrees/stack" ] && echo made || echo none)" "none"
setup STACK-5 stack/STACK-5/work default CON-1,CON-2
check "T4 control: with members it sets up" "$RC:$(jq -r 'select(.kind=="run.start") | .stack' "$RUNS/STACK-5/events.jsonl")" "0:CON-1,CON-2"
# the follow-up dispatch check runs for each member, not for the stack
printf '{}\n' > "$S/follow-up-policy.json"
printf 'process.stdout.write("checked " + process.argv[3] + "\\n"); process.exit(process.argv[3] === "CON-2" ? 1 : 0);\n' > "$S/follow-up-policy.cjs"
setup STACK-6 stack/STACK-6/work default CON-1,CON-2
check "T5 a parked member stops setup" "$RC" "1"
has "T5.1 it was the member that was checked" "checked CON-2" "$ERR"
done_world

# CON-352: the emitter's own measurement, in the worktrees a stack really uses.
echo "a real verdict in a stack's and a member's worktree"
ready_world
for id in STACK-1 CON-1; do
  run "$MAIN" "$S/emit-event.sh" verdict "ticket=$id" role=auditor verdict=MERGE category=mechanical
  check "T6 [$id] the worktree is recorded clean" \
    "$(tail -n 1 "$RUNS/$id/events.jsonl" | jq -c '[.kind, .clean, .dirty]')" '["verdict",true,null]'
done
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
