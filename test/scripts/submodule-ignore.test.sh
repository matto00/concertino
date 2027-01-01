#!/usr/bin/env bash
# CON-359: a repository can tell git to leave a submodule out of comparisons
# (`ignore = all` in .gitmodules). The checks a merge decision rests on must see
# a moved submodule all the same, so their git calls pass
# `--ignore-submodules=none`.
#
# `gh` is a stub on PATH, so no test touches a real PR. Git is real, in scratch
# repositories. Every behavior case first shows that plain git really hides the
# move in its fixture, so a pass cannot come from a fixture that ignores nothing.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/gate-run.sh"

export NO_COLOR=1
unset FORCE_COLOR GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
export HOME="$(mktemp -d)"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t.test

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# CONCERTINO_TEST_SCRIPTS_DIR points at another copy of core/scripts (mutation runs).
SCRIPTS_DIR="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1

echo "moved submodules under ignore = all (CON-359)"

export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0
export CONCERTINO_CI_POLL_INTERVAL_SEC=1
export CONCERTINO_CI_REGISTER_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_INTERVAL_SEC=1

MOCKBIN="$(mktemp -d)"
cat > "$MOCKBIN/gh" <<'GHEOF'
#!/usr/bin/env bash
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

# The submodule's own repository: SUB_OLD is what gets added, SUB_NEW is added
# to it afterwards and is what a "move" points the gitlink at.
SUB_SRC="$(mktemp -d)"
git init -q -b main "$SUB_SRC"
git -C "$SUB_SRC" commit -q --allow-empty -m one
SUB_OLD="$(git -C "$SUB_SRC" rev-parse HEAD)"
git -C "$SUB_SRC" commit -q --allow-empty -m two
SUB_NEW="$(git -C "$SUB_SRC" rev-parse HEAD)"

# add_sub <repo>: commits vendor/sub at SUB_OLD with `ignore = all` and pushes.
add_sub() {
  git -C "$1" -c protocol.file.allow=always submodule --quiet add "$SUB_SRC" vendor/sub
  git -C "$1/vendor/sub" checkout -q "$SUB_OLD"
  git -C "$1" config -f .gitmodules submodule.vendor/sub.ignore all
  git -C "$1" add .gitmodules
  git -C "$1" add -f vendor/sub
  git -C "$1" commit -q -m "add the submodule"
  git -C "$1" push -q origin main
}
# move_sub <checkout>: the submodule's checkout moves to SUB_NEW, nothing staged.
move_sub() {
  [ -e "$1/vendor/sub/.git" ] || git clone -q "$SUB_SRC" "$1/vendor/sub"
  git -C "$1/vendor/sub" checkout -q "$SUB_NEW"
}
commit_move() { # <checkout>
  move_sub "$1"
  git -C "$1" add -f vendor/sub
  git -C "$1" commit -q -m "move the submodule"
}
# hidden <label> <repo> <from> <to>: the fixture really hides the move.
hidden() {
  check "$1 fixture: plain git diff hides the move" "$(git -C "$2" diff --name-only "$3" "$4")" ""
  check "$1 fixture: the move is there" \
    "$(git -C "$2" diff --ignore-submodules=none --name-only "$3" "$4" -- vendor)" "vendor/sub"
}

T_N=0
# sub_run: REPO (holding the submodule), WT, BRANCH, TICKET; no verdicts yet.
sub_run() {
  T_N=$((T_N + 1))
  TICKET="SM-$T_N"; BRANCH="feature/x/SM-$T_N"
  REPO="$(gv_repo)"
  add_sub "$REPO"
  WT="$(gv_worktree "$REPO" "$BRANCH")"
}
wt_head() { git -C "$WT" rev-parse HEAD; }

run_gv() {
  ERR="$("$SCRIPTS_DIR/check-gate-verdicts.sh" "$WT" "$TICKET" openspec "$(wt_head)" origin/main 2>&1 >/dev/null)"
  RC=$?
}
run_ready() {
  ERR="$( (cd "$WT" && "$SCRIPTS_DIR/check-merge-readiness.sh" "$WT" "$BRANCH" "$TICKET" openspec) 2>&1 >/dev/null)"
  RC=$?
}
run_delivery() {
  ERR="$( (cd "$WT" && "$SCRIPTS_DIR/assert-phase.sh" delivery "$WT" "$BRANCH" "$TICKET") 2>&1 >/dev/null)"
  RC=$?
}

echo "single PR: moved after review"
sub_run
gv_full_run "$REPO" "$TICKET" "$BRANCH" "$WT"
REVIEWED="$(wt_head)"
run_gv
check "A0 control: the reviewed commit passes" "$RC" "0"
commit_move "$WT"
hidden A1 "$WT" "$REVIEWED" HEAD
run_gv
check "A2 the move is STALE" "$RC" "4"
assert_str_has "A3 and the submodule is named" "changed=vendor/sub" "$ERR"

echo "stack: moved after review"
sub_run
M1="$TICKET-1"; M2="$TICKET-2"; TICKET="STACK-1"
echo two > "$WT/src/b.txt"
git -C "$WT" add src/b.txt
git -C "$WT" commit -q -m "second ticket"
REVIEWED="$(wt_head)"
for m in "$M1" "$M2"; do
  gv_start "$REPO" "$m" "$BRANCH" "$WT"
  gv_verdict "$REPO" "$m" skeptic design CONFIRM "$REVIEWED"
  gv_verdict "$REPO" "$m" evaluator "" PASS "$REVIEWED"
done
gv_append "$REPO" "$TICKET" "$(jq -nc --arg t "$TICKET" --arg b "$BRANCH" --arg w "$WT" --arg s "$M1,$M2" \
  '{t:1,kind:"run.start",ticket:$t,role:"script",branch:$b,worktree:$w,stack:$s}')"
REPORT="$(gv_report "$REPO" "$TICKET" stack.md)"
printf '### Ticket %s\n\n### Ticket %s\n' "$M1" "$M2" >> "$REPORT"
gv_verdict "$REPO" "$TICKET" evaluator "" PASS "$REVIEWED" "$REPORT"
gv_verdict "$REPO" "$TICKET" skeptic final CONFIRM "$REVIEWED" "$REPORT"
run_gv
check "B0 control: the reviewed stack passes" "$RC" "0"
commit_move "$WT"
hidden B1 "$WT" "$REVIEWED" HEAD
run_gv
check "B2 the move is STALE" "$RC" "4"
assert_str_has "B3 and the submodule is named" "changed=vendor/sub" "$ERR"

echo "protected path: a moved submodule under it"
sub_run
commit_move "$WT"
git -C "$WT" push -q origin "$BRANCH"
hidden C0 "$WT" HEAD^ HEAD
gv_full_run "$REPO" "$TICKET" "$BRANCH" "$WT"
run_ready
check "C1 control: with no protected paths the merge is ready" "$RC" "0"
printf '{"specProvider":{"kind":"openspec"},"agentMerge":{"protectedPaths":["vendor/**"]}}\n' \
  > "$REPO/concertino.config.json"
run_ready
check "C2 the protected path is matched" "$RC" "5"
assert_str_has "C3 and the submodule is named" "PROTECTED vendor/sub" "$ERR"
printf '{"specProvider":{"kind":"openspec"},"agentMerge":{"protectedPaths":["vendor/sub/key.pem"]}}\n' \
  > "$REPO/concertino.config.json"
run_ready
check "C4 a pattern that points inside the submodule matches" "$RC" "5"
assert_str_has "C5 and the submodule is named" "PROTECTED vendor/sub" "$ERR"

# The function itself. pp <dir> <from> <to> <pattern>...: what it printed and
# set, on one line.
pp() {
  local dir="$1" from="$2" to="$3"; shift 3
  (
    . "$SCRIPTS_DIR/lib/protected-paths.sh"
    fail() { echo "FAIL $*" >&2; }
    PROTECTED_PATTERNS=("$@"); PROTECTED_MATCH=0
    protected_paths_match "$dir" "$from" "$to" " (label)"
    echo "match=$PROTECTED_MATCH" >&2
  ) 2>&1 | tr '\n' ';'
}
HIT='PROTECTED vendor/sub (label);match=1;'
for pat in 'vendor/sub/**' 'vendor/sub/key.pem' 'vendor/s?b/*.pem' 'vend*/[s]ub/a/b' '**/key.pem' 'vendor/**/x' \
           'vendor/sub' 'vendor/**' \
           './vendor/sub/**' 'vendor//sub/**' 'vendor/./sub/key.pem' './/./vendor/.//sub//key.pem' 'vendor/sub/.' \
           'vendor**/key.pem' './ve**/key.pem' 'vendor/su**' 'vendor/[/s]ub/key.pem' 'vendor/s[/u]b/**' \
           'vendor/[]s]ub/**' 'vendor/[[.s.]]ub/**'; do
  check "P1 [$pat] reaches the moved submodule, one line" "$(pp "$WT" HEAD^ HEAD "$pat")" "$HIT"
done
for pat in 'vendor/other/**' 'vendor/subx/key.pem' 'vendor/su' 'other/vendor/sub/x' '*.pem' 'vendor/*.pem' \
           './vendor/other/**' 'vendor//other/**' 'vendor/./other/.' 'vendor/other**' 'other**/key.pem' \
           'vendor/x[/s]/**' 'vendor/[x]ub/**'; do
  check "P2 [$pat] does not reach it" "$(pp "$WT" HEAD^ HEAD "$pat")" "match=0;"
done
check "P3 two patterns, one of them git's own: still one line" \
  "$(pp "$WT" HEAD^ HEAD 'vendor/sub/key.pem' 'vendor/**')" "$HIT"
check "P4 an added submodule" "$(pp "$WT" HEAD~3 HEAD^ 'vendor/sub/key.pem')" "$HIT"
git -C "$WT" rm -q -f vendor/sub 2>/dev/null # git announces the moved .git directory
git -C "$WT" commit -q -m "remove the submodule"
check "P5 a removed submodule" "$(pp "$WT" HEAD^ HEAD 'vendor/sub/key.pem')" "$HIT"
OUT="$(git() { case " $* " in *' --raw '*) return 1 ;; esac; command git "$@"; }; pp "$WT" HEAD^ HEAD 'vendor/sub/key.pem')"
assert_str_has "P6 a listing that fails is a failure" "FAIL protectedPaths check could not list the changed submodules" "$OUT"

echo "protected path: spellings git reads on ordinary files match inside a submodule too"
ORD="$(gv_repo)"
mkdir -p "$ORD/vendor/sub"
echo k > "$ORD/vendor/sub/key.pem"
git -C "$ORD" add vendor
git -C "$ORD" commit -q -m "an ordinary file"
for pat in './vendor/sub/**' 'vendor//sub/**' 'vendor/./sub/key.pem' './/./vendor/.//sub//key.pem' \
           'vendor**/key.pem' './ve**/key.pem' 'vendor/su**' 'vendor/[/s]ub/key.pem' 'vendor/s[/u]b/**'; do
  check "Q1 [$pat] git matches the ordinary file" \
    "$(git -C "$ORD" diff --name-only HEAD^ HEAD -- ":(glob)$pat")" "vendor/sub/key.pem"
done

echo "protected path: a repository without submodules"
PLAIN="$(gv_repo)"
PWT="$(gv_worktree "$PLAIN" feature/x/SM-80)"
check "P7 a matching file is listed as before" \
  "$(pp "$PWT" HEAD^ HEAD 'src/**')" "PROTECTED src/a.txt (label);match=1;"
check "P8 a pattern below a changed file matches nothing" "$(pp "$PWT" HEAD^ HEAD 'src/a.txt/**')" "match=0;"
check "P9 another pattern matches nothing" "$(pp "$PWT" HEAD^ HEAD 'vendor/sub/**')" "match=0;"

echo "delivery: an uncommitted move"
sub_run
gv_full_run "$REPO" "$TICKET" "$BRANCH" "$WT"
run_delivery
check "D0 control: the clean worktree passes" "$RC" "0"
move_sub "$WT"
check "D1 fixture: plain git status hides the unstaged move" "$(git -C "$WT" status --porcelain)" ""
run_delivery
check "D2 delivery refuses" "$([ "$RC" -ne 0 ] && echo refused || echo passed)" "refused"
assert_str_has "D3 for uncommitted changes" "worktree has uncommitted changes" "$ERR"

echo "ticket state: a state commit that also moves the submodule"
REPO="$(gv_repo)"
add_sub "$REPO"
mkdir -p "$REPO/tickets"
printf -- '---\nid: SM-90\nstate: todo\n---\nbody\n' > "$REPO/tickets/SM-90.md"
git -C "$REPO" add tickets
git -C "$REPO" commit -q -m "add the ticket"
# state_commit <state>: rewrites the state line and commits it.
state_commit() {
  printf -- '---\nid: SM-90\nstate: %s\n---\nbody\n' "$1" > "$REPO/tickets/SM-90.md"
  git -C "$REPO" add tickets/SM-90.md
  git -C "$REPO" commit -q -m "tickets: SM-90 -> $1"
}
state_id() {
  ( . "$SCRIPTS_DIR/lib/ticket-state.sh" && ts_state_commit_id "$REPO" "$(git -C "$REPO" rev-parse HEAD)" )
}
state_commit doing
check "E0 control: a state-only commit is one" "$(state_id)" "SM-90"
move_sub "$REPO"
git -C "$REPO" add -f vendor/sub
state_commit done
check "E1 fixture: the commit holds both changes" \
  "$(git -C "$REPO" diff --ignore-submodules=none --name-only HEAD^ HEAD | tr '\n' ' ')" "tickets/SM-90.md vendor/sub "
check "E1.1 fixture: plain git diff hides the move" \
  "$(git -C "$REPO" diff --name-only HEAD^ HEAD | tr '\n' ' ')" "tickets/SM-90.md "
OUT="$(state_id)"; RC=$?
check "E2 with a moved submodule it is not" "$RC:$OUT" "1:"

echo "cleanup: a branch that differs from the base only in the submodule"
W="$(mktemp -d)"
git init -q --bare -b main "$W/remote.git"
git clone -q "$W/remote.git" "$W/primary" 2>/dev/null
PRIMARY="$W/primary"
git -C "$PRIMARY" symbolic-ref HEAD refs/heads/main
# Only what cleanup.sh needs: no stop-servers.sh and no ports, so it can stop
# no process; its repository is this scratch clone.
mkdir -p "$PRIMARY/scripts/concertino/lib"
for f in cleanup.sh emit-event.sh tui-attached.sh lib/git-child-env.sh lib/auditor-lease.sh \
         lib/run-end-status.sh lib/now-ms.sh lib/ticket-state.sh lib/ticket-id.sh lib/ticket-id.cjs; do
  cp "$SCRIPTS_DIR/$f" "$PRIMARY/scripts/concertino/$f"
done
chmod +x "$PRIMARY/scripts/concertino/"*.sh
echo ".concertino/" > "$PRIMARY/.gitignore"
git -C "$PRIMARY" add -A
git -C "$PRIMARY" commit -q -m init
add_sub "$PRIMARY"
run_cleanup() { # <worktree> <ticket>
  ( cd "$PRIMARY" && CONCERTINO_CLEANUP_SKIP_SYNC=1 CONCERTINO_BASE_REMOTE=origin CONCERTINO_BASE_BRANCH=main \
      bash scripts/concertino/cleanup.sh --phase4 "$1" "" "" "$2" ) >"$W/out.txt" 2>"$W/err.txt"
}
has_branch() { git -C "$PRIMARY" show-ref --verify --quiet "refs/heads/$1" && echo kept || echo deleted; }

git -C "$PRIMARY" worktree add -q -b same "$PRIMARY/.concertino/SM-91" main
run_cleanup "$PRIMARY/.concertino/SM-91" SM-91
check "F0 control: exit" "$?" "0"
check "F0.1 control: a branch equal to the base is deleted" "$(has_branch same)" "deleted"

git -C "$PRIMARY" worktree add -q -b moved "$PRIMARY/.concertino/SM-92" main
commit_move "$PRIMARY/.concertino/SM-92"
hidden F1 "$PRIMARY" main moved
run_cleanup "$PRIMARY/.concertino/SM-92" SM-92
check "F2 exit" "$?" "0"
check "F3 the branch is kept" "$(has_branch moved)" "kept"
assert_str_has "F4 and reported as skipped" "branch_local=skipped" "$(cat "$W/err.txt")"

# ---------------------------------------------------------------------------
# The other comparisons, and the commands the roles are told to run, have no
# behavior case of their own: each listed one must carry the option.
# ---------------------------------------------------------------------------
echo "source: every listed command carries the option"
EXAMINED=0
# carries <file under the repository> <expected occurrences> <command text>
carries() {
  local file="$ROOT/$1" n
  case "$1" in core/scripts/*) file="$SCRIPTS_DIR/${1#core/scripts/}" ;; esac
  n="$(al_grep_occurrences "$file" -F -e "$3")" || n=unreadable
  check "$1: $3" "$n" "$2"
  [[ "$n" =~ ^[0-9]+$ ]] && EXAMINED=$((EXAMINED + n))
}
OPT='--ignore-submodules=none'
S=core/scripts
carries "$S/check-gate-verdicts.sh" 2 "diff-tree -r -z --no-renames --no-commit-id --name-only $OPT \"\$c\""
carries "$S/check-gate-verdicts.sh" 2 "diff -z --no-renames --name-only $OPT \"\$mb_"
carries "$S/check-gate-verdicts.sh" 1 "diff --name-only --no-renames $OPT \"\$reviewed\""
carries "$S/lib/protected-paths.sh" 1 "diff --name-only $OPT \"\$PP_MB\""
carries "$S/lib/protected-paths.sh" 1 "diff --raw -z --no-renames $OPT \"\$from\""
carries "$S/lib/protected-paths.sh" 1 "diff --name-only $OPT \"\$from\""
carries "$S/check-gate-chain-change.sh" 2 "diff -z --no-renames --name-only $OPT \""
carries "$S/assert-phase.sh" 1 "status --porcelain $OPT)"
carries "$S/stack.sh" 2 "status --porcelain $OPT 2>&1"
carries "$S/stack.sh" 1 "status --porcelain --untracked-files=no $OPT 2>&1"
carries "$S/stack.sh" 1 "git diff $OPT \${below}"
carries "$S/check-stack-readiness.sh" 1 "status --porcelain --untracked-files=no $OPT 2>&1"
carries "$S/lib/ticket-state.sh" 1 "diff-tree -r --no-renames --no-commit-id $OPT \"\$c\""
carries "$S/cleanup.sh" 1 "diff $OPT \"\${BASE_REMOTE}/\${BASE_BRANCH}\" \"refs/heads/\${BRANCH}\""
SCRIPT_COMMANDS=$EXAMINED
carries core/roles/auditor.md 1 "git diff $OPT \"\$BASE_SHA\"...\"<the audited head>\""
carries core/roles/skeptic.md 1 "git diff $OPT \"\$BASE_SHA\"...HEAD"
carries core/roles/evaluator.md 1 "git diff $OPT \"\$BASE_SHA\"...HEAD"
carries core/roles/evaluator.md 1 "git diff $OPT <below> <commit>"
carries core/roles/evaluator.md 1 "git diff --name-only $OPT \"\$BASE_SHA\"...HEAD"
carries core/roles/executor.md 1 "git diff --name-only $OPT \"\$BASE_SHA\"...HEAD"
# CON-352: the handoff listing also names both sides of a rename.
carries core/roles/executor.md 1 "git diff --no-renames --name-only $OPT \"\$BASE_SHA\"...HEAD"
carries core/laws/verification-before-completion.md 1 "git diff --name-only $OPT \"\$BASE_SHA\"...HEAD"
# CON-352: the check that a list rewrite committed only the list (CON-238).
carries core/roles/orchestrator.md 1 "git diff --no-renames --name-only $OPT <old HEAD> HEAD"
echo "  examined $EXAMINED commands with the option: $SCRIPT_COMMANDS in scripts, $((EXAMINED - SCRIPT_COMMANDS)) in roles and laws"
check "the number of commands examined" "$EXAMINED" "27"

# ---------------------------------------------------------------------------
# The command the stack's review notes print is run, not only read: a text check
# passes a broken command line. Last, because the stack world brings its own gh
# stub, HOME and counters.
# ---------------------------------------------------------------------------
echo "stack review notes: the printed command shows the ticket's change"
SO_FAR_PASS=$PASS; SO_FAR_FAIL=$FAIL
. "$ROOT/test/scripts/lib/stack-world.sh"
PASS=$SO_FAR_PASS; FAIL=$SO_FAR_FAIL
mk_world
add_sub "$SEED"
git -C "$MAIN" pull -q origin main
mk_member CON-1 one.txt one
mk_member CON-2 two.txt two
commit_move "$(wt_of CON-2)"
verdict CON-2 evaluator "" PASS "$(git -C "$(wt_of CON-2)" rev-parse HEAD)" "$RUNS/CON-2/evidence/evaluation-1.md"
offer CON-1; offer CON-2
stack build CON-1 CON-2
check "N0 control: the stack builds" "$RC" "0"
mapfile -t COMMANDS < <(sed -n 's/^- Its change: //p' "$RUNS/STACK-1/review/stack.md")
check "N1 one command per member" "${#COMMANDS[@]}" "2"
# shown <n>: the files the member's printed command shows, run where the review is.
shown() {
  (cd "$(swt STACK-1)" && bash -c "${COMMANDS[$1]}") | sed -n 's#^diff --git a/.* b/##p' | tr '\n' ' '
}
check "N2 the first member's files" "$(shown 0)" "one.txt openspec/changes/archive/x-CON-1/ticket.md "
check "N3 the second member's files, with its moved submodule" \
  "$(shown 1)" "openspec/changes/archive/x-CON-2/ticket.md two.txt vendor/sub "
done_world

echo
echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
