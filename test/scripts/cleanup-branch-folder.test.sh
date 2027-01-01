#!/usr/bin/env bash
# CON-119: after cleanup.sh removes a worktree, the folder that held it is gone
# when it is empty and lies inside the worktree folder. Every other folder
# stays. Every case builds its own repositories under a scratch TMPDIR.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_WORKTREE_BASE

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
there(){ if [ -e "$1" ] || [ -L "$1" ]; then echo present; else echo absent; fi; }

echo "cleanup.sh (the folder that held the worktree)"

# repo: a bare remote and a main checkout with cleanup.sh committed.
# Sets BASE P T TREES OUT ERR.
N=0
repo() {
  N=$((N+1))
  T="TICK-$N"
  BASE="$(mktemp -d)"
  BASE="$(cd -P "$BASE" && pwd -P)"
  P="$BASE/primary"
  TREES="$P/.concertino/worktrees"
  OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
  git init -q --bare "$BASE/remote.git"
  git clone -q "$BASE/remote.git" "$P" 2>/dev/null
  mkdir -p "$P/scripts/concertino/lib"
  local f
  for f in cleanup.sh emit-event.sh tui-attached.sh lib/git-child-env.sh lib/auditor-lease.sh \
    lib/run-end-status.sh lib/now-ms.sh lib/ticket-state.sh lib/ticket-id.sh lib/ticket-id.cjs; do
    cp "$ROOT/core/scripts/$f" "$P/scripts/concertino/$f"
  done
  chmod +x "$P/scripts/concertino/"*.sh
  printf '.concertino/\n' > "$P/.gitignore"
  git -C "$P" add -A
  git -C "$P" config user.email t@t.com
  git -C "$P" config user.name t
  git -C "$P" commit -q -m init
  git -C "$P" branch -M main
  git -C "$P" push -q origin main
}

# worktree PATH BRANCH: a worktree on a new branch at main, recorded in the run
# log. Sets WT.
worktree() {
  WT="$1"
  git -C "$P" worktree add -q -b "$2" "$WT" main
  ( cd "$P" && CONCERTINO_ROLE=orchestrator bash scripts/concertino/emit-event.sh \
      run.start "ticket=$T" "branch=$2" "worktree=$WT" >/dev/null )
}

run() {
  ( cd "$P" && CONCERTINO_CLEANUP_SKIP_SYNC=1 \
      bash scripts/concertino/cleanup.sh --phase4 "$WT" "" "" "$T" ) > "$OUT" 2> "$ERR"
  RC=$?
}

# succeeded NAME: the run is a complete, successful cleanup.
succeeded() {
  check "$1: exits 0" "$RC" "0"
  check "$1: the worktree is gone" "$(there "$WT")" "absent"
  has   "$1: worktree=ok" "RESULT worktree=ok" "$ERR"
  has   "$1: prints READY" "READY cleaned worktree=" "$OUT"
}

repo
worktree "$TREES/bug/x/$T" "bug/x/$T"
run
succeeded "empty folder"
check "empty folder: it is removed" "$(there "$TREES/bug/x")" "absent"
check "empty folder: the level above stays" "$(there "$TREES/bug")" "present"

repo
worktree "$TREES/bug/x/OTHER" "bug/x/OTHER"
OTHER="$WT"
worktree "$TREES/bug/x/$T" "bug/x/$T"
run
succeeded "another worktree beside it"
check "another worktree beside it: it stays" "$(there "$OTHER/.git")" "present"

repo
worktree "$TREES/bug/x/$T" "bug/x/$T"
echo keep > "$TREES/bug/x/.note"
run
succeeded "a hidden file beside it"
check "a hidden file beside it: it stays" "$(cat "$TREES/bug/x/.note" 2>/dev/null)" "keep"

repo
worktree "$TREES/solo-$T" "solo-$T"
run
succeeded "one-part branch"
check "one-part branch: the empty worktree folder stays" "$(there "$TREES")" "present"

# A sibling whose name starts like the worktree folder's is not inside it.
repo
mkdir -p "$TREES"
worktree "$TREES-other/x/$T" "bug/x/$T"
run
succeeded "outside the worktree folder"
check "outside the worktree folder: the empty folder stays" "$(there "$TREES-other/x")" "present"

repo
mkdir -p "$BASE/elsewhere" "$P/.concertino"
ln -s "$BASE/elsewhere" "$TREES"
worktree "$TREES/bug/x/$T" "bug/x/$T"
run
succeeded "worktree folder is a symbolic link"
check "worktree folder is a symbolic link: the empty folder is removed" "$(there "$BASE/elsewhere/bug/x")" "absent"
check "worktree folder is a symbolic link: the link stays" "$(there "$TREES")" "present"

repo
worktree "$TREES/bug/x/$T" "bug/x/$T"
git -C "$P" worktree remove "$WT"
check "already absent: the folder is there before the run" "$(there "$TREES/bug/x")" "present"
run
succeeded "already absent"
check "already absent: the empty folder is removed" "$(there "$TREES/bug/x")" "absent"

echo
echo "passed: $PASS  failed: $FAIL"
[ "$FAIL" -eq 0 ]
