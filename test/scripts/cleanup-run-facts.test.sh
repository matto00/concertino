#!/usr/bin/env bash
# CON-361: cleanup.sh names the run's missing facts before run.end, whether it
# runs from the main checkout's copy or from the copy inside the worktree it has
# just removed.
set -uo pipefail

# CON-181: scope every mktemp in this file to a scratch TMPDIR removed on exit.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

echo "cleanup.sh (missing run facts)"

GIT=(git -c user.email=t@t.test -c user.name=t)

# A clone with the scripts committed, one ticket worktree and a run log whose
# only spawn states no gate.
new_run() {
  local base="$1" primary="$1/primary" f
  git init -q --bare -b main "$base/remote.git"
  git clone -q "$base/remote.git" "$primary" 2>/dev/null
  mkdir -p "$primary/scripts/concertino/lib"
  for f in cleanup.sh emit-event.sh tui-attached.sh stop-servers.sh; do
    cp "$ROOT/core/scripts/$f" "$primary/scripts/concertino/$f"
  done
  for f in git-child-env.sh auditor-lease.sh run-end-status.sh now-ms.sh ticket-state.sh run-facts.cjs ticket-id.sh ticket-id.cjs; do
    cp "$ROOT/core/scripts/lib/$f" "$primary/scripts/concertino/lib/$f"
  done
  chmod +x "$primary/scripts/concertino/"*.sh
  echo ".concertino/" > "$primary/.gitignore"
  "${GIT[@]}" -C "$primary" add -A
  "${GIT[@]}" -C "$primary" commit -q -m init
  git -C "$primary" branch -M main
  git -C "$primary" push -q origin main
  git -C "$primary" worktree add -q "$primary/.concertino/worktrees/CON-1" -b task/x/CON-1
  mkdir -p "$primary/.concertino/runs/CON-1"
  echo '{"t":1,"kind":"agent.spawn","ticket":"CON-1","role":"orchestrator","agent":"executor"}' \
    > "$primary/.concertino/runs/CON-1/events.jsonl"
}

for copy in main worktree; do
  BASE="$(mktemp -d)"
  new_run "$BASE"
  PRIMARY="$BASE/primary"
  WT="$PRIMARY/.concertino/worktrees/CON-1"
  if [ "$copy" = main ]; then SCRIPT="$PRIMARY/scripts/concertino/cleanup.sh"; else SCRIPT="$WT/scripts/concertino/cleanup.sh"; fi
  ( cd "$PRIMARY" && bash "$SCRIPT" --phase4 "$WT" "" "" CON-1 ) > "$BASE/out" 2> "$BASE/err"
  check "$copy copy: exits 0" "$?" "0"
  LOG="$PRIMARY/.concertino/runs/CON-1/events.jsonl"
  assert_has "$copy copy: names the missing gate" "RUN-FACT missing: gate on agent.spawn of executor" "$BASE/err"
  assert_has "$copy copy: records one warning" '"gate":"run-facts"' "$LOG"
  assert_has "$copy copy: still writes run.end" '"kind":"run.end"' "$LOG"
done

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
