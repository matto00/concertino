#!/usr/bin/env bash
# CON-352: where a gate script decides on the output of a git command, a git that
# exits non-zero and prints nothing fails the check. squash-branch.sh's staged
# listing is in squash-branch.test.sh.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/stack-world.sh"

# A `git` first on PATH that fails without a word when " $* " matches $SILENT,
# from the match after the first $SILENT_SKIP on. Each failure is noted, so that
# a case can show it reached the command it names.
REAL_GIT="$(command -v git)"
export REAL_GIT
SILENT_BIN="$(mktemp -d)"
SILENT_LOG="${SILENT_BIN}/failed.log"
export SILENT_LOG
cat > "$SILENT_BIN/git" <<'EOF'
#!/usr/bin/env bash
if [ -n "${SILENT:-}" ]; then
  # shellcheck disable=SC2254
  case " $* " in
    $SILENT)
      echo x >> "${SILENT_LOG}.seen"
      if [ "$(wc -l < "${SILENT_LOG}.seen")" -gt "${SILENT_SKIP:-0}" ]; then
        echo "$*" >> "$SILENT_LOG"
        exit 1
      fi ;;
  esac
fi
exec "$REAL_GIT" "$@"
EOF
chmod +x "$SILENT_BIN/git"
export PATH="$SILENT_BIN:$PATH"

# silent <pattern> <command...>: runs it with that git call failing.
silent() {
  local pattern="$1"; shift
  rm -f "$SILENT_LOG" "${SILENT_LOG}.seen"
  SILENT="$pattern" "$@"
}
fired() { if [ -s "$SILENT_LOG" ]; then ok "$1 the git call was made and failed"; else bad "$1 the git call was made and failed" "no call matched"; fi; }
failed() { if [ "$RC" -ne 0 ]; then ok "$1"; else bad "$1" "exit 0: $OUT $ERR"; fi; }

echo "assert-phase.sh: git status"
mk_world
mk_member CON-1 one.txt one
WT="$(wt_of CON-1)"; BR="$(branch_of CON-1)"
git -C "$WT" push -q origin "$BR"
verdict CON-1 skeptic final CONFIRM "$(git -C "$WT" rev-parse HEAD)" "$RUNS/CON-1/evidence/evaluation-1.md"
for phase in stack-offer delivery; do
  run "$WT" "$S/assert-phase.sh" "$phase" "$WT" "$BR" CON-1
  check "A0 [$phase] control: it passes" "$RC" "0"
  silent '* status --porcelain *' run "$WT" "$S/assert-phase.sh" "$phase" "$WT" "$BR" CON-1
  failed "A1 [$phase] a silent git status fails"
  has "A1.1 [$phase] says which command" "git status failed" "$ERR"
  fired "A1.2 [$phase]"
done

echo "stack.sh: git status in the member's, the stack's and the run's worktree"
printf 'Body\n' > "$W/body"
silent '* status --porcelain *' stack offer CON-1 true "CON-1: the change" "$W/body"
failed "S1 offer fails"
has "S1.1 at its own status read" "git status failed in the worktree" "$ERR"
fired "S1.2"
done_world

mk_world
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
silent '* rev-parse *^{tree} *' stack build CON-1 CON-2
failed "S2 build: a silent rev-parse of the tree below fails"
has "S2.1 and says so" "could not read the tree below" "$ERR"
fired "S2.2"
stack build CON-1 CON-2
check "S2.3 control: the same stack is built" "$RC" "0"
reviews STACK-1
silent '* status --porcelain *' stack open STACK-1
failed "S3 open fails"
has "S3.1 at its own status read" "git status failed in the stack's worktree" "$ERR"
fired "S3.2"
silent '* status --porcelain --untracked-files=no *' stack rebuild STACK-1
failed "S4 rebuild fails"
has "S4.1 at its own status read" "git status failed in the stack's worktree" "$ERR"
fired "S4.2"
stack open STACK-1
check "S4.3 control: the stack is opened" "$RC" "0"

echo "check-stack-readiness.sh: git status"
ready STACK-1
check "R0 control: it is ready" "$RC" "0"
silent '* status --porcelain --untracked-files=no *' ready STACK-1
failed "R1 a silent git status fails"
has "R1.1 and says so" "git status failed in the stack's worktree" "$ERR"
fired "R1.2"

done_world

echo "lib/stack-common.sh: the landed and the audited trees"
ready_world
web_merge 2
silent '* rev-parse *^{tree} *' stack landed STACK-1
has "L1 two unreadable trees are not equal trees" "RACED" "$OUT"
fired "L1.1"
done_world

echo "stack.sh: the hash of a lockfile"
mk_world
git -C "$SEED" pull -q origin main; mkdir -p "$SEED/frontend"
echo '{}' > "$SEED/frontend/package.json"
printf '{"lockfileVersion":3,"packages":{"node_modules/dep":{"version":"1.0.0"}}}' > "$SEED/frontend/package-lock.json"
git -C "$SEED" add -A; git -C "$SEED" commit -q -m "main: frontend"; git -C "$SEED" push -q origin main
git -C "$MAIN" pull -q origin main
echo 'node_modules/' >> "$MAIN/.git/info/exclude"
mkdir -p "$MAIN/frontend/node_modules/dep"
echo '{"name":"dep","version":"1.0.0"}' > "$MAIN/frontend/node_modules/dep/package.json"
mstack() { run "$MAIN" env CONCERTINO_LINK_MODULES=frontend/node_modules "$S/stack.sh" "$@"; }
mk_member CON-1 one.txt one; mk_member CON-2 two.txt two
offer CON-1; offer CON-2
mstack build CON-1 CON-2
check "H0 control: the stack is built" "$RC" "0"
reviews STACK-1
fix_member CON-1 one.txt "a fix"
offer CON-1
silent '* hash-object *package-lock.json *' mstack rebuild STACK-1
failed "H1 a silent hash-object of a lockfile stops the rebuild"
has "H1.1 and says so" "could not hash" "$ERR"
fired "H1.2"
done_world

echo "cleanup.sh: the base branch"
# A main checkout behind its origin, with the scripts committed.
cleanup_world() {
  local base
  base="$(mktemp -d)"
  git init -q --bare -b main "$base/remote.git"
  git clone -q "$base/remote.git" "$base/primary" 2>/dev/null
  P="$base/primary"
  git -C "$P" checkout -q -b main 2>/dev/null
  # cleanup.sh strips GIT_* from its git calls, so the identity is configured.
  git -C "$P" config user.name t; git -C "$P" config user.email t@t.test
  mkdir -p "$P/scripts" "$P/tickets"
  cp -R "$SCRIPTS" "$P/scripts/concertino"
  printf '.concertino/\n' > "$P/.gitignore"
  printf '%s\n' '---' 'title: TK-1' 'state: unstarted' 'priority: 2' '---' '' 'body' > "$P/tickets/TK-1.md"
  git -C "$P" add -A; git -C "$P" commit -q -m init; git -C "$P" push -q origin main
  git clone -q "$base/remote.git" "$base/other" 2>/dev/null
  git -C "$base/other" commit -q --allow-empty -m "merged PR"
  git -C "$base/other" push -q origin main
}
clean_up() { run "$P" bash scripts/concertino/cleanup.sh --phase4 "$P/.concertino/gone" "" "" TICK-1; }

cleanup_world
clean_up
check "C0 control: main is fast-forwarded" "$(git -C "$P" rev-parse main)" "$(git -C "$P" rev-parse origin/main)"
for spec in 'status --porcelain|git status failed' 'worktree list --porcelain|git worktree list failed'; do
  cmd="${spec%%|*}"
  cleanup_world
  BEFORE="$(git -C "$P" rev-parse main)"
  silent "* ${cmd} *" clean_up
  check "C1 [$cmd] main is not moved" "$(git -C "$P" rev-parse main)" "$BEFORE"
  has "C1.1 [$cmd] and it is reported" "${spec##*|}" "$ERR"
  fired "C1.2 [$cmd]"
done

# A local ticket-state commit on a diverged main: replayed, unless where main is
# checked out cannot be read.
cleanup_world
sed -i 's/^state: unstarted$/state: started/' "$P/tickets/TK-1.md"
git -C "$P" commit -q -am "tickets: TK-1 -> started"
BEFORE="$(git -C "$P" rev-parse main)"
silent '* worktree list --porcelain *' clean_up
check "C2 a replay does not move a branch it cannot place" "$(git -C "$P" rev-parse main)" "$BEFORE"
fired "C2.1"
clean_up
check "C2.2 control: the commit is replayed onto the remote" \
  "$(git -C "$P" rev-parse main~1)" "$(git -C "$P" rev-parse origin/main)"

echo "test-gate-in-isolation.sh: the tripwire and the bareness verdict"
GREPO="$(mktemp -d)"
git init -q -b main "$GREPO"
printf '#!/usr/bin/env bash\ntrue\n' > "$GREPO/gate.sh"
git -C "$GREPO" add gate.sh; git -C "$GREPO" commit -q -m gate
GREPO="$(git -C "$GREPO" rev-parse --show-toplevel)"
gate() { run "$GREPO" "$SCRIPTS/test-gate-in-isolation.sh" CON-1 "$GREPO/gate.sh"; }
gate
check "G0 control: the script passes" "$RC" "0"
for cmd in "rev-parse --is-bare-repository" "rev-parse HEAD" "worktree list"; do
  for skip in 0 1; do
    SILENT_SKIP="$skip" silent "* -C ${GREPO} ${cmd} *" gate
    failed "G1 [$cmd, read $((skip + 1))] fails the script"
    has "G1.1 [$cmd, read $((skip + 1))] and says so" "could not read the real repository" "$ERR"
    fired "G1.2 [$cmd, read $((skip + 1))]"
  done
done
silent '*main-repo rev-parse --is-bare-repository *' gate
failed "G2 the fixture's bareness cannot be read: fails"
has "G2.1 and says so" "could not read the fixture's bareness" "$ERR"
fired "G2.2"
SILENT_SKIP=1 silent '*main-repo rev-parse --is-bare-repository *' gate
failed "G2.3 nor after the run: the verdict fails"
fired "G2.4"

echo
echo "silent-git.test.sh: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
