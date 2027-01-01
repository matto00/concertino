#!/usr/bin/env bash
# CON-274: cleanup.sh when `git worktree remove` fails. A folder left behind no
# longer stops the fast-forward, and the script deletes it only when it can show
# that is safe. Every case builds its own repositories under a scratch TMPDIR.
# Failures are either real git ones (a folder without write permission, a locked
# worktree) or come from a `git` stand-in first on PATH.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
HOLDER_PIDS=""
cleanup_all() {
  local p
  for p in $HOLDER_PIDS; do kill "$p" 2>/dev/null; done
  chmod -R u+w "$CON181_SCRATCH_TMPDIR" 2>/dev/null
  con181_cleanup_scratch
}
trap cleanup_all EXIT

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_WORKTREE_BASE

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
hasnt(){ assert_lacks "$@"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
there(){ if [ -e "$1" ] || [ -L "$1" ]; then echo present; else echo absent; fi; }

echo "cleanup.sh (failed worktree removal)"

REAL_GIT="$(command -v git)"
REAL_CAT="$(command -v cat)"
REAL_READLINK="$(command -v readlink)"

# --- stand-ins ---------------------------------------------------------------
SHIMS="$(mktemp -d)"
cat > "$SHIMS/git" <<EOF
#!/usr/bin/env bash
REAL="$REAL_GIT"
all=" \$* "
wt=""; prev=""
for a in "\$@"; do
  [ "\$prev" = "remove" ] && { wt="\$a"; break; }
  prev="\$a"
done
case "\$all" in
  *" worktree remove "*)
    : > "\$SHIM_STATE"
    case "\${SHIM_REMOVE:-unregister}" in
      real) ;;
      noop) exit 0 ;;
      gone) "\$REAL" "\$@" || exit 9; echo "fatal: could not remove the admin directory" >&2; exit 1 ;;
      unregister)
        admin="\$(sed 's/^gitdir: //' "\$wt/.git")"
        rm -rf "\$admin"; rm -f "\$wt/.git"
        [ -z "\${SHIM_ON_REMOVE:-}" ] || ( cd / && WT="\$wt" REAL="\$REAL" bash -c "\$SHIM_ON_REMOVE" ) >/dev/null 2>&1
        echo "error: failed to delete '\$wt': Directory not empty" >&2
        exit 255 ;;
    esac ;;
  *" status --porcelain -z "*)
    [ "\${SHIM_FAIL:-}" = status ] && exit 128
    [ "\${SHIM_FAIL:-}" = status-warn ] && echo "warning: could not open directory 'x/': Permission denied" >&2 ;;
  *" ls-files -v "*) [ "\${SHIM_FAIL:-}" = lsfiles ] && exit 128 ;;
  *" ls-files -s -z "*) [ "\${SHIM_FAIL:-}" = stage ] && exit 128 ;;
  *" check-attr "*) [ "\${SHIM_FAIL:-}" = attr ] && exit 128 ;;
  *" worktree list --porcelain -z "*)
    [ "\${SHIM_FAIL:-}" = list-before ] && [ ! -e "\$SHIM_STATE" ] && exit 128
    [ "\${SHIM_FAIL:-}" = list-after ] && [ -e "\$SHIM_STATE" ] && exit 128 ;;
esac
exec "\$REAL" "\$@"
EOF
cat > "$SHIMS/cat" <<EOF
#!/usr/bin/env bash
if [ "\${1:-}" = /proc/self/mountinfo ]; then
  case "\${SHIM_MOUNT:-}" in
    fail) exit 1 ;;
    empty) exit 0 ;;
    partial) echo "36 35 0:30 / /elsewhere rw - tmpfs tmpfs rw"; exit 1 ;;
    ?*) printf '36 35 0:30 / %s rw - tmpfs tmpfs rw\n' "\${SHIM_MOUNT// /\\\\040}"; exit 0 ;;
  esac
fi
exec "$REAL_CAT" "\$@"
EOF
cat > "$SHIMS/readlink" <<EOF
#!/usr/bin/env bash
[ -n "\${SHIM_NO_PROC:-}" ] && [ "\${1:-}" = /proc/self/cwd ] && exit 1
exec "$REAL_READLINK" "\$@"
EOF
chmod +x "$SHIMS/git" "$SHIMS/cat" "$SHIMS/readlink"

# --- fixture -----------------------------------------------------------------
# setup [PARENT]: a bare remote, a main checkout with cleanup.sh committed, and
# a ticket worktree under .concertino/worktrees whose branch is squash-merged
# into main and recorded in the run log. It holds ignored files, among them a
# symbolic link to a folder of the main checkout and a hard link to one of its
# files. Sets BASE P WT T BRANCH_NAME OUT ERR.
N=0
setup() {
  N=$((N+1))
  T="TICK-$N"
  BASE="$(mktemp -d)"
  if [ -n "${1:-}" ]; then BASE="$BASE/$1"; mkdir -p "$BASE"; fi
  BASE="$(cd -P "$BASE" && pwd -P)"
  P="$BASE/primary"
  WT="$P/.concertino/worktrees/bug/x/$T"
  BRANCH_NAME="bug/x/$T"
  OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
  git init -q --bare "$BASE/remote.git"
  git clone -q "$BASE/remote.git" "$P" 2>/dev/null
  mkdir -p "$P/scripts/concertino/lib" "$P/openspec/changes/done"
  local f
  for f in cleanup.sh emit-event.sh tui-attached.sh lib/git-child-env.sh lib/auditor-lease.sh \
    lib/run-end-status.sh lib/now-ms.sh lib/ticket-state.sh lib/ticket-id.sh lib/ticket-id.cjs; do
    cp "$ROOT/core/scripts/$f" "$P/scripts/concertino/$f"
  done
  chmod +x "$P/scripts/concertino/"*.sh
  printf '.concertino/\nnode_modules/\n' > "$P/.gitignore"
  echo hello > "$P/file.txt"
  echo design > "$P/openspec/changes/done/design.md"
  echo state > "$P/openspec/changes/done/workflow-state.md"
  git -C "$P" add -A
  git -C "$P" config user.email t@t.com
  git -C "$P" config user.name t
  git -C "$P" commit -q -m init
  git -C "$P" branch -M main
  git -C "$P" push -q origin main
  mkdir -p "$P/node_modules/pkg"
  echo "shared contents" > "$P/node_modules/pkg/index.js"

  git -C "$P" worktree add -q -b "$BRANCH_NAME" "$WT" main
  echo "ticket change" >> "$WT/file.txt"
  git -C "$WT" commit -q -am "ticket change"
  git -C "$WT" push -q origin "$BRANCH_NAME"
  git -C "$P" merge -q --squash "$BRANCH_NAME" >/dev/null
  git -C "$P" commit -q -m "squash"
  git -C "$P" push -q origin main
  mkdir -p "$WT/node_modules/.pkg"
  cp -al "$P/node_modules/pkg" "$WT/node_modules/pkg"
  ln -s "$P/node_modules" "$WT/node_modules/link"
  echo left > "$WT/node_modules/.pkg/left"
  record "$T" "$BRANCH_NAME" "$WT"
}

record() {
  ( cd "$P" && CONCERTINO_ROLE=orchestrator bash scripts/concertino/emit-event.sh \
      run.start "ticket=$1" "branch=$2" "worktree=$3" >/dev/null )
}

# behind: local main one commit behind the remote.
behind() {
  local other
  other="$(mktemp -d)"
  git clone -q "$BASE/remote.git" "$other" 2>/dev/null
  git -C "$other" checkout -q main
  git -C "$other" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m "merged PR"
  git -C "$other" push -q origin main
  rm -rf "$other"
}

# run [cleanup.sh flag]: cleanup with the stand-ins first on PATH. Sets RC.
run() {
  ( cd "$P" && PATH="$SHIMS:$PATH" SHIM_STATE="$BASE/removed" CONCERTINO_CLEANUP_SKIP_SYNC=1 \
      bash scripts/concertino/cleanup.sh --phase4 "$@" "$WT" "" "" "$T" ) > "$OUT" 2> "$ERR"
  RC=$?
}

events() { al_grep_count "$P/.concertino/runs/$T/events.jsonl" -F -e "\"kind\":\"$1\""; }
branch_of() { git -C "$P" branch --list "$BRANCH_NAME" | tr -d ' *+'; }

main_intact() {
  check "$1: the main checkout's linked file keeps its contents" \
    "$(cat "$P/node_modules/pkg/index.js")" "shared contents"
}

# kept NAME REASON: the folder stays, with everything the script could have
# deleted, and the run fails naming the path and the unmet condition.
kept() {
  check "$1: exits non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
  check "$1: the ignored leftover is still there" "$(there "$WT/node_modules/.pkg/left")" "present"
  has   "$1: names the reason" "$2" "$ERR"
  has   "$1: names the path" "worktree still present after removal: $WT" "$ERR"
  has   "$1: worktree=fail, no branch deleted" "RESULT worktree=fail branch_local=skipped branch_remote=skipped" "$ERR"
  check "$1: the branch is still there" "$(branch_of)" "$BRANCH_NAME"
  check "$1: no run.end" "$(events run.end)" "0"
  hasnt "$1: no READY line" "READY cleaned" "$OUT"
  main_intact "$1"
}

# removed NAME: the run completes as after a successful removal.
removed() {
  check "$1: exits 0" "$RC" "0"
  check "$1: the folder is gone" "$(there "$WT")" "absent"
  has   "$1: worktree=ok, branch deleted" "RESULT worktree=ok branch_local=ok branch_remote=ok" "$ERR"
  has   "$1: git's error is still printed" "remove worktree: git -C $P worktree remove" "$ERR"
  check "$1: run.end recorded" "$(events run.end)" "1"
  has   "$1: prints READY" "READY cleaned worktree=$WT" "$OUT"
  main_intact "$1"
}

# --- the fallback finishes an unregistered removal ---------------------------
setup
run
removed "ignored leftovers"
has "ignored leftovers: says it is removing them" "removing what is left" "$ERR"
has "ignored leftovers: git's stderr is shown" "Directory not empty" "$ERR"

setup "with space"
run
removed "a path with a space"

# --- git fails but leaves nothing --------------------------------------------
setup
SHIM_REMOVE=gone run
removed "nothing left on disk"
has "nothing left on disk: a note, not a failure" "note: nothing is left on disk" "$ERR"

# --- the folder remains: fast-forward, then fail; a re-run finishes ----------
setup
behind
echo mine > "$WT/untracked.txt"
run
kept "untracked file" "uncommitted change before the removal: ?? untracked.txt"
has "untracked file: the base was brought forward" "base=updated" "$ERR"
check "untracked file: local main equals the remote" \
  "$(git -C "$P" rev-parse main)" "$(git -C "$BASE/remote.git" rev-parse main)"
check "untracked file: the file is still there" "$(cat "$WT/untracked.txt")" "mine"
has "untracked file: says to remove it by hand" "remove it by hand" "$ERR"
check "untracked file: the remote branch is kept" \
  "$(git -C "$BASE/remote.git" branch --list "$BRANCH_NAME" | tr -d ' ')" "$BRANCH_NAME"
rm -rf "$WT"
run
check "re-run after removing by hand: exits 0" "$RC" "0"
check "re-run after removing by hand: run.end recorded" "$(events run.end)" "1"
check "re-run after removing by hand: branch deleted" "$(branch_of)" ""

# --- condition 1 and 2 -------------------------------------------------------
setup
run --force-teardown
kept "--force-teardown" "--force-teardown was given"

setup
git -C "$WT" checkout -q --detach
run
kept "detached HEAD" "git did not list it as a worktree with a branch checked out"

setup
git -C "$P" worktree add -q -b other/nested "$WT/node_modules/nested" main
echo work > "$WT/node_modules/nested/uncommitted.txt"
run
kept "another worktree beneath it" "another worktree lies beneath it: $WT/node_modules/nested"
check "another worktree beneath it: its work survives" \
  "$(cat "$WT/node_modules/nested/uncommitted.txt")" "work"

# Listed only before the removal: the later list alone would not show it.
setup
git -C "$P" worktree add -q -b other/nested-gone "$WT/node_modules/nested" main
SHIM_ON_REMOVE='rm -rf "$("$REAL" -C "$WT/node_modules/nested" rev-parse --absolute-git-dir)"' run
kept "a worktree beneath it only before the removal" "another worktree lies beneath it: $WT/node_modules/nested"

# --- condition 3 -------------------------------------------------------------
setup
rm "$P/.concertino/runs/$T/events.jsonl"
run
check "no run log: the folder is kept" "$(there "$WT/node_modules/.pkg/left")" "present"
has "no run log: names the reason" "does not record exactly one branch" "$ERR"

setup
record "$T" bug/x/elsewhere "$WT"
run
kept "two recorded branches" "does not record exactly one branch"

setup
git -C "$WT" checkout -q -b bug/x/other-branch
run
kept "another branch checked out" "is not the recorded one"

# --- condition 4 -------------------------------------------------------------
setup; echo edit >> "$WT/file.txt"
run
kept "modified tracked file" "uncommitted change before the removal:  M file.txt"

setup; echo edit >> "$WT/openspec/changes/done/design.md"
run
kept "modified tracked file under openspec/changes" "openspec/changes/done/design.md"

setup; echo edit >> "$WT/openspec/changes/done/design.md"
mkdir -p "$P/.concertino/runs/$T/evidence/openspec/changes/done"
cp "$WT/openspec/changes/done/design.md" "$P/.concertino/runs/$T/evidence/openspec/changes/done/design.md"
run
kept "modified tracked file with a persisted copy" " M openspec/changes/done/design.md"

setup; echo edit >> "$WT/file.txt"; git -C "$WT" add file.txt
run
kept "staged change" "uncommitted change before the removal: M  file.txt"

setup; mkdir -p "$WT/openspec/changes/other"; echo draft > "$WT/openspec/changes/other/notes.md"
run
kept "untracked file in another change folder" "?? openspec/changes/other/notes.md"

# What a finished run leaves: its workflow-state.md and a persisted report.
finished_run_leftovers() {
  echo "phase: cleanup" >> "$WT/openspec/changes/done/workflow-state.md"
  mkdir -p "$WT/openspec/changes/mine" "$P/.concertino/runs/$T/evidence/openspec/changes/mine"
  echo state > "$WT/openspec/changes/mine/workflow-state.md"
  echo report > "$WT/openspec/changes/mine/audit.md"
  cp "$WT/openspec/changes/mine/audit.md" "$P/.concertino/runs/$T/evidence/openspec/changes/mine/audit.md"
}

setup; finished_run_leftovers
run
removed "what a finished run leaves uncommitted"

setup; finished_run_leftovers; echo more >> "$WT/openspec/changes/mine/audit.md"
run
kept "report differs from its persisted copy" "?? openspec/changes/mine/audit.md"

setup; finished_run_leftovers
mv "$WT/openspec/changes/mine/audit.md" "$WT/node_modules/audit.md"
ln -s "$WT/node_modules/audit.md" "$WT/openspec/changes/mine/audit.md"
run
kept "report is a symbolic link" "?? openspec/changes/mine/audit.md"

setup; finished_run_leftovers
ln -sf "$WT/openspec/changes/mine/audit.md" "$P/.concertino/runs/$T/evidence/openspec/changes/mine/audit.md"
run
kept "persisted copy is a symbolic link" "?? openspec/changes/mine/audit.md"

setup; git -C "$WT" update-index --assume-unchanged file.txt; echo edit >> "$WT/file.txt"
run
kept "assume-unchanged file" "assume-unchanged or skip-worktree"

setup; git -C "$WT" update-index --skip-worktree file.txt; echo edit >> "$WT/file.txt"
run
kept "skip-worktree file" "assume-unchanged or skip-worktree"

# --- settings that hide changes from a plain `git status` --------------------
plain_status() { git -C "$WT" status --porcelain --untracked-files=all; }

setup; git -C "$P" config core.fileMode false; chmod +x "$WT/file.txt"
check "fileMode setup: a plain status misses the change" "$(plain_status)" ""
run
kept "mode change with core.fileMode=false" " M file.txt"

setup; git -C "$P" config core.ignoreCase true; echo draft > "$WT/FILE.txt"
check "ignoreCase setup: a plain status misses the file" "$(plain_status)" ""
run
kept "untracked file differing in case, core.ignoreCase=true" "?? FILE.txt"

# The other direction: here it is the override that would hide the file.
setup; git -C "$P" config core.ignoreCase true
printf '*.log\n!keep.log\n' >> "$P/.git/info/exclude"; echo draft > "$WT/KEEP.log"
check "ignore negation setup: a status with ignoreCase=false misses the file" \
  "$(git -C "$WT" -c core.ignoreCase=false status --porcelain --untracked-files=all)" ""
run
kept "untracked file only an ignore negation differing in case keeps" "?? KEEP.log"
check "untracked file under an ignore negation: it survives" "$(cat "$WT/KEEP.log")" "draft"

printf '#!/bin/sh\nprintf "token\\0"\n' > "$SHIMS/quiet-fsmonitor"
chmod +x "$SHIMS/quiet-fsmonitor"
setup; git -C "$P" config core.fsmonitor "$SHIMS/quiet-fsmonitor"
plain_status >/dev/null; sleep 1; echo edit >> "$WT/file.txt"
check "fsmonitor setup: a plain status misses the edit" "$(plain_status)" ""
run
kept "edit an fsmonitor does not report" " M file.txt"

setup; git -C "$P" config core.trustctime false
touch -d '2020-01-01 00:00:00' "$WT/file.txt"; git -C "$WT" update-index --refresh >/dev/null
sleep 1   # git compares ctime by the second
printf 'HELLO\nticket change\n' > "$WT/file.txt"
touch -d '2020-01-01 00:00:00' "$WT/file.txt"
check "trustctime setup: a plain status misses the edit" "$(plain_status)" ""
run
kept "same-size edit with its time put back, core.trustctime=false" " M file.txt"

# The edit keeps the file's size: some git versions report a changed size as
# modified without running the clean filter.
setup; git -C "$P" config filter.lower.clean "tr A-Z a-z"
echo 'file.txt filter=lower' > "$P/.git/info/attributes"
printf 'HELLO\nticket change\n' > "$WT/file.txt"
check "filter setup: a plain status misses the edit" "$(plain_status)" ""
run
kept "edit a clean filter drops" "a tracked file has a filter attribute, which can hide edits: file.txt"

# --- submodules --------------------------------------------------------------
LIB="$(mktemp -d)"
git init -q "$LIB"
echo lib > "$LIB/lib.txt"
git -C "$LIB" add -A
git -C "$LIB" -c user.email=t@t.com -c user.name=t commit -q -m lib

# with_submodule: the ticket also added an initialised submodule `sub`, landed
# on main like the rest of its branch.
with_submodule() {
  git -C "$WT" -c protocol.file.allow=always submodule add -q "$LIB" sub 2>/dev/null
  git -C "$WT" commit -q -m "add submodule"
  git -C "$WT" push -q origin "$BRANCH_NAME"
  git -C "$P" checkout -q "$BRANCH_NAME" -- .gitmodules
  git -C "$P" update-index --add --cacheinfo "160000,$(git -C "$WT/sub" rev-parse HEAD),sub"
  git -C "$P" commit -q -m "squash submodule"
  mkdir -p "$P/sub"
  git -C "$P" push -q origin main
}

setup; with_submodule
git -C "$WT/sub" update-index --assume-unchanged lib.txt; echo edit >> "$WT/sub/lib.txt"
check "submodule flag setup: a plain status misses the edit" "$(plain_status)" ""
run
kept "assume-unchanged file in a submodule" "a submodule folder is not empty"
check "assume-unchanged file in a submodule: the edit survives" "$(tail -n 1 "$WT/sub/lib.txt")" "edit"

setup; with_submodule
git -C "$WT/sub" config status.showUntrackedFiles no; echo draft > "$WT/sub/draft"
check "submodule untracked setup: a plain status misses the file" "$(plain_status)" ""
run
kept "untracked file in a submodule, showUntrackedFiles=no" "a submodule folder is not empty"
check "untracked file in a submodule: it survives" "$(cat "$WT/sub/draft")" "draft"

setup; with_submodule
git -C "$WT" submodule deinit -q -f sub; echo draft > "$WT/sub/draft"
check "uninitialised submodule setup: a plain status misses the file" "$(plain_status)" ""
run
kept "file in an uninitialised submodule's folder" "a submodule folder is not empty"

setup; with_submodule
git -C "$WT" submodule deinit -q -f sub
run
removed "an empty, uninitialised submodule folder"

# --- conditions that cannot be evaluated -------------------------------------
setup; SHIM_FAIL=stage run
kept "the submodule list fails" "the submodules could not be listed"
setup; SHIM_FAIL=attr run
kept "git check-attr fails" "the filter attributes could not be read"
setup; SHIM_FAIL=status run
kept "git status fails" "git status failed or warned"
setup; SHIM_FAIL=status-warn run
kept "git status warns" "could not open directory"
setup; SHIM_FAIL=lsfiles run
kept "git ls-files fails" "git ls-files failed"
setup; SHIM_FAIL=list-before run
kept "git worktree list fails before" "git worktree list failed before the removal"
setup; SHIM_FAIL=list-after run
kept "git worktree list fails after" "git worktree list failed after the removal"
setup; SHIM_MOUNT=fail run
kept "mountinfo cannot be read" "/proc/self/mountinfo cannot be read"
setup; SHIM_MOUNT=partial run
kept "mountinfo is read only in part" "/proc/self/mountinfo cannot be read"
setup; SHIM_MOUNT=empty run
kept "mountinfo is empty" "/proc/self/mountinfo cannot be read"
setup; SHIM_NO_PROC=1 run
kept "/proc cwd links cannot be read" "cannot be read from /proc"

# --- conditions 5 to 9 -------------------------------------------------------
setup
git -C "$P" worktree lock "$WT"
SHIM_REMOVE=real run
kept "git refuses a locked worktree" "git still lists it as a worktree"
has "locked worktree: says to resolve git's error first" "resolve what stops" "$ERR"

setup
SHIM_ON_REMOVE='"$REAL" -C "$WT/../../../../.." worktree add -q -b other/late "$WT/node_modules/late" main' run
kept "a worktree appears beneath it" "another worktree lies beneath it: $WT/node_modules/late"

setup
SHIM_ON_REMOVE='mv "$WT" "$WT.real" && ln -s "$WT.real" "$WT"' run
kept "the path became a symbolic link" "not a plain directory"

setup
SHIM_ON_REMOVE='d="$(dirname "$WT")"; mv "$d" "$d.real" && ln -s "$d.real" "$d"' run
kept "a parent became a symbolic link" "does not resolve to itself"

setup
git -C "$P" worktree move "$WT" "$BASE/outside"
WT="$BASE/outside"
rm "$P/.concertino/runs/$T/events.jsonl"
record "$T" "$BRANCH_NAME" "$WT"
run
kept "outside the worktree folder" "does not lie inside the worktree folder"

setup
CONCERTINO_WORKTREE_BASE=.. run
kept "the worktree folder holds the main checkout" "holds the main checkout"

setup
CONCERTINO_WORKTREE_BASE=no/such/folder run
kept "the worktree folder is missing" "cannot be entered"

setup
SHIM_MOUNT="$WT/node_modules" run
kept "a mount point beneath it" "a mount point is at or beneath it: $WT/node_modules"

setup "with space"
SHIM_MOUNT="$WT" run
kept "a mount point at it, octal-escaped" "a mount point is at or beneath it: $WT"

setup
SHIM_ON_REMOVE='cd "$WT/node_modules" && { sleep 120 >/dev/null 2>&1 & echo $! > "$WT/../holder.pid"; }' run
HOLDER_PIDS="$HOLDER_PIDS $(cat "$WT/../holder.pid")"
kept "a process works in it" "a process has its working directory in it"

# --- git reported success: nothing is deleted --------------------------------
setup
SHIM_REMOVE=noop run
kept "git reported success" "git reported success"

# --- real git failures, no stand-in ------------------------------------------
if [ "$(id -u)" -eq 0 ]; then
  echo "  skip real removal failure (running as root)"
else
  setup
  behind
  mkdir -p "$WT/node_modules/sealed"; echo x > "$WT/node_modules/sealed/file"
  chmod 555 "$WT/node_modules/sealed"
  run
  check "real failure: exits non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
  has "real failure: git unregistered it and failed" "remove worktree: git -C $P worktree remove" "$ERR"
  hasnt "real failure: git no longer lists it" "$WT" <(git -C "$P" worktree list --porcelain)
  has "real failure: the fallback ran and could not finish" "rm -rf could not remove everything" "$ERR"
  check "real failure: what cannot be deleted is left" "$(there "$WT/node_modules/sealed/file")" "present"
  check "real failure: its permissions are unchanged" "$(stat -c %a "$WT/node_modules/sealed")" "555"
  has "real failure: worktree=fail, base updated" "RESULT worktree=fail branch_local=skipped branch_remote=skipped base=updated" "$ERR"
  check "real failure: no run.end" "$(events run.end)" "0"
  main_intact "real failure"
  chmod 755 "$WT/node_modules/sealed"
fi

echo
echo "${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
