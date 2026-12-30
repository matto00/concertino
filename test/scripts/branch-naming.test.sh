#!/usr/bin/env bash
# CON-364: a project's own branch naming rule gives deeper names than the
# built-in format, and the `docs/` and `rc/` prefixes. Every case runs the real
# setup-worktree.sh, squash-branch.sh and cleanup.sh --phase4 from a throwaway
# project's own scripts/concertino/, with a throwaway bare remote.
#
# Run: bash test/scripts/branch-naming.test.sh
set -uo pipefail

# CON-181: scope every mktemp call in this file to a scratch TMPDIR.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR
unset $(compgen -v CONCERTINO_) $(compgen -v GIT_) 2>/dev/null

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
echo "branch-naming.test.sh (CON-364: branch names from a project's own rule)"

W="$(mktemp -d)"; MAIN="$W/main"; REMOTE="$W/remote.git"
git init -q --bare "$REMOTE"
git clone -q "$REMOTE" "$MAIN" 2>/dev/null
g() { git -C "$MAIN" -c user.email=t@t.test -c user.name=t "$@"; }
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t.test
printf '.concertino/\nscripts/\n' > "$MAIN/.gitignore"
S="$MAIN/scripts/concertino"; mkdir -p "$S"
cp -r "$ROOT/core/scripts/." "$S/"
printf '{"rendered":[]}\n' > "$S/.instrumentation-manifest.json"
cat > "$S/speeds.json" <<'EOF'
{ "budgets": { "executionCycles": 1, "skepticDesignRounds": 1, "skepticFinalRounds": 1, "debugAttempts": 1 },
  "speeds": { "default": { "budgets": {}, "roleTiers": { "orchestrator": "s", "executor": "s", "evaluator": "s", "skeptic": "s", "auditor": "s" } } },
  "modelTiers": { "claude-code": { "s": "sonnet" } }, "models": { "claude-code": {} } }
EOF
g add -A; g commit -q -m init; g branch -M main; g push -q origin main

setup() { # <ticket> <branch>: sets RC, WT
  WT="$MAIN/.concertino/worktrees/$2"
  OUT="$(cd "$MAIN" && CLAUDECODE=1 "$S/setup-worktree.sh" "$1" "$2" 2>&1)"; RC=$?
}
branches() { git -C "$MAIN" for-each-ref --format='%(refname:short)' "refs/heads/$1"; }
there() { if [ -e "$1" ]; then echo there; else echo absent; fi; }

N=0
for branch in feature/some-description task/frontend/other-description docs/a-description rc/1.2.3; do
  N=$((N+1)); T="T-$N"; branch="$branch/$T"
  setup "$T" "$branch"
  check "$branch: setup" "$RC:$(git -C "$WT" branch --show-current)" "0:$branch"
  [ "$RC" = 0 ] || { echo "$OUT"; continue; }

  C="openspec/changes/c$N"; mkdir -p "$WT/$C"
  printf -- '- `file-%s.txt` - work\n' "$N" > "$WT/$C/changed-files.md"
  git -C "$WT" add -A; git -C "$WT" commit -q -m one
  echo work > "$WT/file-$N.txt"; git -C "$WT" add -A; git -C "$WT" commit -q -m two
  OUT="$("$S/squash-branch.sh" "$WT" origin main "$T squash" "$C" 2>&1)"; RC=$?
  check "$branch: squash" "$RC:$(git -C "$WT" rev-list --count origin/main..HEAD)" "0:1"
  [ "$RC" = 0 ] || echo "$OUT"

  g merge -q --squash "$branch" >/dev/null; g commit -q -m "merge $T"; g push -q origin main
  check "$branch: control, both are there before cleanup" "$(there "$WT"):$(branches "$branch")" "there:$branch"
  OUT="$(cd "$MAIN" && "$S/cleanup.sh" --phase4 "$WT" "" "" "$T" 2>&1)"; RC=$?
  check "$branch: cleanup removes the worktree and the branch" "$RC:$(there "$WT"):$(branches "$branch")" "0:absent:"
  [ "$(there "$WT")" = absent ] || echo "$OUT"
done

setup T-9 rc/../T-9
check "rc/../T-9: setup refuses it" "$([ "$RC" -ne 0 ] && echo refused || echo "exit 0")" "refused"
check "rc/../T-9: no worktree and no branch" \
  "$(git -C "$MAIN" worktree list | wc -l | tr -d ' '):$(there "$MAIN/.concertino/worktrees/T-9"):$(branches rc)" "1:absent:"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
