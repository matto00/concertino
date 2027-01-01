#!/usr/bin/env bash
# cleanup.sh's fast-forward step (CON-25): a clean, unambiguous fast-forward
# proceeds silently — via `git update-ref` when <base> isn't checked out
# anywhere, via `git merge --ff-only` when it is and the tree is clean.
# Anything else (a dirty tree, a diverged base) must change NOTHING and
# escalate instead. Whatever happens, `cleanup.sh --phase4` must still exit 0
# and print its normal `READY cleaned worktree=...` line — a stale base is a
# risk for the NEXT run, never a reason to leave THIS teardown incomplete.
#
# Also covers CON-64: run.end must be emitted (correctly ticket-tagged) even
# when the worktree basename is not ticket-shaped, provided the ticket ID is
# passed as the explicit 4th argument; and the basename-inference fallback
# plus emit-event.sh's loud terminal-event warning when neither resolves.
#
# And CON-66: the post-fast-forward `concertino sync` re-render is skipped
# (with a stderr note) whenever any OTHER run is live — run.start without
# run.end in its events.jsonl, this run's own ticket excluded — and proceeds
# as before when none are.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

# See escalation-loop.test.sh's identical note: some shells export
# FORCE_COLOR, which makes node wrap bare output in ANSI codes even off a TTY.
export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CLEANUP="$ROOT/core/scripts/cleanup.sh"
EMIT="$ROOT/core/scripts/emit-event.sh"
# shellcheck disable=SC1091
source "$ROOT/core/scripts/lib/now-ms.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
hasnt(){ assert_lacks "$@"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

echo "cleanup.sh (fast-forward local main)"

write_answer() {
  # Exercises the actual writer, exactly as the dashboard (or its new banner —
  # CON-25) would after a human answers.
  node -e '
    const store = require(process.argv[1]);
    store.writeAnswer(process.argv[2], process.argv[3], process.argv[4]);
  ' "$ROOT/lib/ui/store.js" "$1" "$2" "$3"
}

wait_for_escalation() {
  local log="$1"
  # CON-320: the bound is a hang guard, not a timing assumption
  for _ in $(seq 1 600); do
    [ -f "$log" ] && grep -q escalation.raised "$log" 2>/dev/null && return 0
    sleep 0.1
  done
  return 1
}

# CON-138: the fast-forward escalation's `--await` call is now gated on
# `tui-attached.sh` — a real, live-owned pid written into a watch.lock
# fixture, exactly as tui-attached.test.sh's own "live owned pid" case does,
# is what makes tui-attached.sh report "attached" so the pre-CON-138
# escalation scenarios below still exercise the --await path.
simulate_tui_attached() {
  # $1 = primary checkout dir
  sleep 60 &
  TUI_LIVE_PID=$!
  mkdir -p "$1/.concertino/cache"
  printf '{"pid":%d}' "$TUI_LIVE_PID" > "$1/.concertino/cache/watch.lock"
}

stop_tui_simulation() {
  [ -n "${TUI_LIVE_PID:-}" ] && kill "$TUI_LIVE_PID" 2>/dev/null
  wait "${TUI_LIVE_PID:-}" 2>/dev/null
  TUI_LIVE_PID=""
}

# A bare "remote" plus a "primary" checkout cloned from it, with cleanup.sh
# and emit-event.sh vendored in and COMMITTED — an uncommitted copy would
# itself register as the "dirty tree" this whole suite exercises.
new_pair() {
  local base="$1"
  local remote="$base/remote.git" primary="$base/primary"
  git init -q --bare "$remote"
  git clone -q "$remote" "$primary" 2>/dev/null
  mkdir -p "$primary/scripts/concertino/lib"
  cp "$CLEANUP" "$primary/scripts/concertino/cleanup.sh"
  cp "$EMIT" "$primary/scripts/concertino/emit-event.sh"
  cp "$ROOT/core/scripts/tui-attached.sh" "$primary/scripts/concertino/tui-attached.sh"
  cp "$ROOT/core/scripts/lib/git-child-env.sh" "$primary/scripts/concertino/lib/git-child-env.sh"
  cp "$ROOT/core/scripts/lib/auditor-lease.sh" "$primary/scripts/concertino/lib/auditor-lease.sh"
  cp "$ROOT/core/scripts/lib/run-end-status.sh" "$primary/scripts/concertino/lib/run-end-status.sh"
  cp "$ROOT/core/scripts/lib/now-ms.sh" "$primary/scripts/concertino/lib/now-ms.sh"
  cp "$ROOT/core/scripts/lib/ticket-state.sh" "$primary/scripts/concertino/lib/ticket-state.sh"
  cp "$ROOT"/core/scripts/lib/ticket-id.{sh,cjs} "$primary/scripts/concertino/lib/"
  chmod +x "$primary/scripts/concertino/"*.sh
  # .concertino/ (the run log emit-event.sh --await writes to) must be
  # gitignored here exactly as it is in the real project — otherwise the
  # escalation this suite itself raises would register as its own "dirty
  # tree", corrupting the very check under test.
  echo ".concertino/" > "$primary/.gitignore"
  echo "hello" > "$primary/file.txt"
  git -C "$primary" add -A
  git -C "$primary" -c user.email=t@t.com -c user.name=t commit -q -m init
  git -C "$primary" branch -M main
  git -C "$primary" push -q origin main
}

# A separate clone pushes one more commit to origin/main — simulating a PR
# merge that landed while the primary checkout wasn't looking.
advance_remote() {
  local remote="$1" other
  other="$(mktemp -d)"
  git clone -q "$remote" "$other" 2>/dev/null
  git -C "$other" checkout -q main
  git -C "$other" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m "merged PR"
  git -C "$other" push -q origin main
  rm -rf "$other"
}

run_cleanup() {
  # $5 (optional) = explicit TICKET_ID — CON-64's 4th positional script arg.
  # Empty exercises the pre-CON-64 basename-inference fallback.
  local primary="$1" wt="$2" out="$3" err="$4" ticket="${5:-}"
  ( cd "$primary" && bash scripts/concertino/cleanup.sh --phase4 "$wt" "" "" "$ticket" ) > "$out" 2> "$err"
}

run_end_ticket() {
  # Prints the ticket field of the run.end event in $1, if any.
  node -e '
    const fs = require("fs");
    const lines = fs.readFileSync(process.argv[1], "utf8").trim().split("\n");
    const line = lines.map(l => JSON.parse(l)).find(e => e.kind === "run.end");
    console.log(line ? `${line.ticket}/${line.status}` : "<no run.end event>");
  ' "$1" 2>/dev/null
}

# ===========================================================================
# CON-131 fixture extensions — ADDITIVE/OPT-IN ONLY. new_pair() above still
# produces exactly the same bare-remote + primary-clone shape it always has
# (no worktree, no ticket branch); the existing 11 "prints READY ..."
# assertions above depend on that default shape. These helpers are called
# explicitly, on top of a new_pair()-built base, only by the new probes
# below.
# ===========================================================================

new_worktree() {
  # Given a new_pair()-built base's primary checkout, adds a REAL linked
  # worktree checked out on a named ticket branch, with one committed,
  # clean change — the shape needed to exercise real worktree removal and
  # branch resolution/deletion at all (new_pair() itself never does this).
  # $1 = primary checkout dir, $2 = branch name, $3 = worktree path.
  local primary="$1" branch="$2" wt="$3"
  git -C "$primary" worktree add -q -b "$branch" "$wt" main
  echo "ticket change on ${branch}" >> "$wt/file.txt"
  git -C "$wt" add -A
  git -C "$wt" -c user.email=t@t.com -c user.name=t commit -q -m "ticket change on ${branch}"
}

squash_merge_into_main() {
  # Given a new_worktree() branch, squash-merges it into the base's main
  # (content-identical, commits NOT ancestors of main) and pushes — the
  # fixture shape design-gate round 1 probed by hand, made reusable. Must
  # be called from a state where $1's working tree is clean (the caller's
  # own worktree, not $primary, holds the branch's changes).
  # $1 = primary checkout dir, $2 = branch name.
  local primary="$1" branch="$2"
  git -C "$primary" checkout -q main
  git -C "$primary" merge -q --squash "$branch" >/dev/null
  git -C "$primary" -c user.email=t@t.com -c user.name=t commit -q -m "squash merge ${branch}"
  git -C "$primary" push -q origin main
}

run_cleanup_streams() {
  # Like run_cleanup, but never merges stdout/stderr — needed to assert
  # which stream RESULT lands on (task 6.1: a regression probe that merges
  # the two streams can't tell a stdout leak from a stderr print).
  local primary="$1" wt="$2" out="$3" err="$4" ticket="${5:-}"
  ( cd "$primary" && bash scripts/concertino/cleanup.sh --phase4 "$wt" "" "" "$ticket" ) > "$out" 2> "$err"
}

new_fakegit_worktree_remove_noop() {
  # A stand-in `git` first on PATH whose ONLY behavior difference from real
  # git is: `[...] worktree remove [...]` is a no-op that exits 0 without
  # actually removing anything — every other invocation delegates to real
  # git unchanged. Simulates HEL-655's own symptom (`git worktree remove`
  # returning 0 while the directory is left behind, e.g. by an immovable
  # file) without depending on filesystem-specific immutable-attribute
  # support, which this sandbox may not have. $1 = a dir to hold the fake
  # bin; prints the dir to prepend to PATH.
  local dir="$1/fakegit"
  mkdir -p "$dir"
  cat > "$dir/git" <<'EOF'
#!/usr/bin/env bash
prev=""
is_worktree_remove=0
for a in "$@"; do
  if [ "$prev" = "worktree" ] && [ "$a" = "remove" ]; then
    is_worktree_remove=1
  fi
  prev="$a"
done
if [ "$is_worktree_remove" = "1" ]; then
  exit 0
fi
exec /usr/bin/git "$@"
EOF
  chmod +x "$dir/git"
  echo "$dir"
}

# --- already current: silent no-op ------------------------------------------
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/primary/.concertino/TICK-1"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
check "exits 0 when already current"        "$?"   "0"
has   "prints READY when already current"   "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
hasnt "no fast-forward note when already current" "note: local" "$ERR"
rm -rf "$BASE"

# --- not checked out anywhere: silent update-ref ----------------------------
BASE="$(mktemp -d)"; new_pair "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse refs/heads/main)"
WT="$BASE/primary/.concertino/TICK-2"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
RC=$?
check "exits 0 (update-ref path)" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse refs/heads/main)"
REMOTE_MAIN="$(git -C "$BASE/primary" rev-parse origin/main)"
check "local main advanced via update-ref to the fetched remote tip" "$AFTER_MAIN" "$REMOTE_MAIN"
[ "$AFTER_MAIN" != "$BEFORE_MAIN" ] && ok "local main actually moved" || bad "local main actually moved" "still $BEFORE_MAIN"
check "the checked-out branch (scratch) is untouched" "$(git -C "$BASE/primary" symbolic-ref --short HEAD)" "scratch"
has "prints READY (update-ref path)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
hasnt "no escalation note (update-ref path)" "note: local" "$ERR"
rm -rf "$BASE"

# --- checked out and clean: silent merge --ff-only --------------------------
BASE="$(mktemp -d)"; new_pair "$BASE"
advance_remote "$BASE/remote.git"
WT="$BASE/primary/.concertino/TICK-3"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
RC=$?
check "exits 0 (merge --ff-only path)" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
REMOTE_MAIN="$(git -C "$BASE/primary" rev-parse origin/main)"
check "local main fast-forwarded via merge --ff-only" "$AFTER_MAIN" "$REMOTE_MAIN"
has "prints READY (merge --ff-only path)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
hasnt "no escalation note (merge --ff-only path)" "note: local" "$ERR"
rm -rf "$BASE"

# --- dirty tree: escalates, changes nothing, skip leaves it untouched -------
BASE="$(mktemp -d)"; new_pair "$BASE"
simulate_tui_attached "$BASE/primary"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
WT="$BASE/primary/.concertino/TICK-4"
LOG="$BASE/primary/.concertino/runs/TICK-4/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" &
CPID=$!
wait_for_escalation "$LOG" && ok "dirty tree raises an escalation" || bad "dirty tree raises an escalation" "escalation.raised never landed"
write_answer "$BASE/primary" TICK-4 skip
wait "$CPID"; RC=$?
check "exits 0 after a dirty-tree escalation is skipped" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
check "local main is untouched (dirty tree)" "$AFTER_MAIN" "$BEFORE_MAIN"
grep -q "uncommitted local edit" "$BASE/primary/file.txt" && ok "the uncommitted edit itself is untouched" || bad "the uncommitted edit itself is untouched" "edit vanished"
has "prints READY despite a dirty-tree escalation" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
[ -f "$LOG" ] && grep -q escalation.answered "$LOG" && ok "the answered escalation is logged" || bad "the answered escalation is logged" "no escalation.answered"
hasnt "no gate.warning on a skip (no retry attempted)" "gate.warning" "$LOG"
stop_tui_simulation
rm -rf "$BASE"

# --- diverged base: escalates, changes nothing -------------------------------
BASE="$(mktemp -d)"; new_pair "$BASE"
simulate_tui_attached "$BASE/primary"
git -C "$BASE/primary" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m "a local commit origin doesn't have"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
WT="$BASE/primary/.concertino/TICK-5"
LOG="$BASE/primary/.concertino/runs/TICK-5/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" &
CPID=$!
wait_for_escalation "$LOG" && ok "a diverged base raises an escalation" || bad "a diverged base raises an escalation" "escalation.raised never landed"
write_answer "$BASE/primary" TICK-5 skip
wait "$CPID"; RC=$?
check "exits 0 after a diverged-base escalation is skipped" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
check "local main is untouched (diverged)" "$AFTER_MAIN" "$BEFORE_MAIN"
has "prints READY despite a diverged-base escalation" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
hasnt "no gate.warning on a diverged-base skip (no retry attempted)" "gate.warning" "$LOG"
stop_tui_simulation
rm -rf "$BASE"

# --- retry: a second attempt that now resolves cleanly succeeds -------------
BASE="$(mktemp -d)"; new_pair "$BASE"
simulate_tui_attached "$BASE/primary"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
WT="$BASE/primary/.concertino/TICK-6"
LOG="$BASE/primary/.concertino/runs/TICK-6/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" &
CPID=$!
wait_for_escalation "$LOG" && ok "retry scenario: the first attempt raises an escalation" \
  || bad "retry scenario: the first attempt raises an escalation" "escalation.raised never landed"
# The human "stashes" the offending edit out of band, then answers retry.
git -C "$BASE/primary" checkout -q -- file.txt
write_answer "$BASE/primary" TICK-6 retry
wait "$CPID"; RC=$?
check "exits 0 after a successful retry" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
REMOTE_MAIN="$(git -C "$BASE/primary" rev-parse origin/main)"
check "local main fast-forwarded on the retried attempt" "$AFTER_MAIN" "$REMOTE_MAIN"
has "prints READY after a successful retry" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
hasnt "no 'remains behind' note after a successful retry" "remains behind" "$ERR"
hasnt "no gate.warning after a successful retry" "gate.warning" "$LOG"
stop_tui_simulation
rm -rf "$BASE"

# --- retry exhaustion, confirmed still-dirty: keeps "remains behind" wording -
BASE="$(mktemp -d)"; new_pair "$BASE"
simulate_tui_attached "$BASE/primary"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
WT="$BASE/primary/.concertino/TICK-7"
LOG="$BASE/primary/.concertino/runs/TICK-7/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" &
CPID=$!
wait_for_escalation "$LOG" && ok "still-dirty retry: the first attempt raises an escalation" \
  || bad "still-dirty retry: the first attempt raises an escalation" "escalation.raised never landed"
# Answer retry WITHOUT clearing the uncommitted edit — the retry itself
# completes its comparison and still finds the tree dirty.
write_answer "$BASE/primary" TICK-7 retry
wait "$CPID"; RC=$?
check "exits 0 after a still-dirty retry exhaustion" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
check "local main is untouched (still-dirty retry)" "$AFTER_MAIN" "$BEFORE_MAIN"
has "prints READY despite a still-dirty retry exhaustion" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
has "'remains behind' note after a still-dirty retry" "remains behind" "$ERR"
hasnt "no 'could not determine' note after a still-dirty retry" "could not determine" "$ERR"
has "gate.warning event emitted after a still-dirty retry exhaustion" "gate.warning" "$LOG"
check "gate.warning gate=phase:cleanup (still-dirty retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.gate)' "$LOG")" \
  "phase:cleanup"
check "gate.warning resolved=false (still-dirty retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.resolved)' "$LOG")" \
  "false"
check "gate.warning reason names main as still behind (still-dirty retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(/remains behind/.test(l.reason))' "$LOG")" \
  "true"
check "gate.warning ticket tagged (still-dirty retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.ticket)' "$LOG")" \
  "TICK-7"
check "run.end still status=delivered alongside the gate.warning (still-dirty retry)" \
  "$(run_end_ticket "$LOG")" "TICK-7/delivered"
stop_tui_simulation
rm -rf "$BASE"

# --- retry exhaustion, retry's own fetch fails: reports unknown state -------
BASE="$(mktemp -d)"; new_pair "$BASE"
simulate_tui_attached "$BASE/primary"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
WT="$BASE/primary/.concertino/TICK-8"
LOG="$BASE/primary/.concertino/runs/TICK-8/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" &
CPID=$!
wait_for_escalation "$LOG" && ok "fetch-failed retry: the first attempt raises an escalation" \
  || bad "fetch-failed retry: the first attempt raises an escalation" "escalation.raised never landed"
# Point origin at an unreachable path so the RETRIED attempt's own `git
# fetch` fails — it never reaches a local-vs-remote comparison.
git -C "$BASE/primary" remote set-url origin "$BASE/no-such-remote.git"
write_answer "$BASE/primary" TICK-8 retry
wait "$CPID"; RC=$?
check "exits 0 after a fetch-failed retry exhaustion" "$RC" "0"
has "prints READY despite a fetch-failed retry exhaustion" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
has "'could not determine' note after a fetch-failed retry" "could not determine" "$ERR"
hasnt "no 'remains behind' note after a fetch-failed retry" "remains behind" "$ERR"
has "gate.warning event emitted after a fetch-failed retry exhaustion" "gate.warning" "$LOG"
check "gate.warning gate=phase:cleanup (fetch-failed retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.gate)' "$LOG")" \
  "phase:cleanup"
check "gate.warning resolved=false (fetch-failed retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.resolved)' "$LOG")" \
  "false"
check "gate.warning reason names the base state as unknown, not behind (fetch-failed retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(/could not determine/.test(l.reason) && !/remains behind/.test(l.reason))' "$LOG")" \
  "true"
check "gate.warning ticket tagged (fetch-failed retry)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.ticket)' "$LOG")" \
  "TICK-8"
check "run.end still status=delivered alongside the gate.warning (fetch-failed retry)" \
  "$(run_end_ticket "$LOG")" "TICK-8/delivered"
stop_tui_simulation
rm -rf "$BASE"

# ===========================================================================
# CON-138 — no TUI attached: never block on --await, skip straight to the
# existing skip/timeout outcome, and emit exactly one gate.warning instead of
# raising an escalation. No watch.lock fixture here at all, so
# tui-attached.sh reports "not attached" exactly as it would with no real
# dashboard running.
# ===========================================================================

# --- dirty tree, no TUI: skips immediately, no escalation, one gate.warning
BASE="$(mktemp -d)"; new_pair "$BASE"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
WT="$BASE/primary/.concertino/TICK-9"
LOG="$BASE/primary/.concertino/runs/TICK-9/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-9
RC=$?
check "exits 0 with no TUI attached (dirty tree)" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
check "local main is untouched (no TUI, dirty tree)" "$AFTER_MAIN" "$BEFORE_MAIN"
grep -q "uncommitted local edit" "$BASE/primary/file.txt" && ok "the uncommitted edit itself is untouched (no TUI)" || bad "the uncommitted edit itself is untouched (no TUI)" "edit vanished"
has "prints READY with no TUI attached (dirty tree)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
[ -f "$LOG" ] && grep -q escalation.raised "$LOG" && bad "no escalation.raised with no TUI attached" "escalation.raised was written" || ok "no escalation.raised with no TUI attached"
has "gate.warning event emitted with no TUI attached (dirty tree)" "gate.warning" "$LOG"
check "exactly one gate.warning with no TUI attached (dirty tree)" \
  "$(grep -c '"kind":"gate.warning"' "$LOG" 2>/dev/null)" "1"
check "gate.warning gate=phase:cleanup (no TUI, dirty tree)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.gate)' "$LOG")" \
  "phase:cleanup"
check "gate.warning resolved=false (no TUI, dirty tree)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(l.resolved)' "$LOG")" \
  "false"
check "gate.warning reason names no TUI attached (no TUI, dirty tree)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(/no TUI attached/.test(l.reason))' "$LOG")" \
  "true"
check "gate.warning reason names the underlying dirty state (no TUI, dirty tree)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(/dirty/.test(l.reason))' "$LOG")" \
  "true"
rm -rf "$BASE"

# --- diverged base, no TUI: skips immediately, no escalation, one gate.warning
BASE="$(mktemp -d)"; new_pair "$BASE"
git -C "$BASE/primary" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m "a local commit origin doesn't have"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
WT="$BASE/primary/.concertino/TICK-10"
LOG="$BASE/primary/.concertino/runs/TICK-10/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-10
RC=$?
check "exits 0 with no TUI attached (diverged)" "$RC" "0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
check "local main is untouched (no TUI, diverged)" "$AFTER_MAIN" "$BEFORE_MAIN"
has "prints READY with no TUI attached (diverged)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
[ -f "$LOG" ] && grep -q escalation.raised "$LOG" && bad "no escalation.raised with no TUI attached (diverged)" "escalation.raised was written" || ok "no escalation.raised with no TUI attached (diverged)"
has "gate.warning event emitted with no TUI attached (diverged)" "gate.warning" "$LOG"
check "gate.warning reason names no TUI attached (no TUI, diverged)" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="gate.warning");console.log(/no TUI attached/.test(l.reason))' "$LOG")" \
  "true"
rm -rf "$BASE"

# --- no TUI attached: the no-TUI branch resolves fast (sub-second), not on
# the escalation timeout — CON-138 task 4.1's wall-clock demonstration,
# following CON-126's own precedent of measuring actual elapsed time.
BASE="$(mktemp -d)"; new_pair "$BASE"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
WT="$BASE/primary/.concertino/TICK-11"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
START_MS=$(now_ms)
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-11
RC=$?
END_MS=$(now_ms)
ELAPSED_MS=$(( END_MS - START_MS ))
check "exits 0 with no TUI attached (timing run)" "$RC" "0"
echo "  .... no-TUI dirty-tree path elapsed: ${ELAPSED_MS}ms" >&2
[ "$ELAPSED_MS" -lt 5000 ] && ok "no-TUI path resolves in well under a second-scale escalation timeout (${ELAPSED_MS}ms)" \
  || bad "no-TUI path resolves in well under a second-scale escalation timeout" "took ${ELAPSED_MS}ms"
rm -rf "$BASE"

# --- TUI attached (stubbed): the --await call is still reached — task 4.2's
# demonstration that the TUI-attached branch is not silently short-circuited.
# tui-attached.sh is stubbed to exit 0 (a real live-pid watch.lock, exactly
# as simulate_tui_attached() above does) and the escalation is answered
# `skip` as soon as it lands, so the call is confirmed reached without
# actually depending on a live dashboard process to answer it.
BASE="$(mktemp -d)"; new_pair "$BASE"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
WT="$BASE/primary/.concertino/TICK-12"
LOG="$BASE/primary/.concertino/runs/TICK-12/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
simulate_tui_attached "$BASE/primary"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-12 &
CPID=$!
wait_for_escalation "$LOG" && ok "TUI attached: the --await call is reached" \
  || bad "TUI attached: the --await call is reached" "escalation.raised never landed"
write_answer "$BASE/primary" TICK-12 skip
wait "$CPID"
stop_tui_simulation
rm -rf "$BASE"

# CON-342: CONCERTINO_CLEANUP_NO_ASK=1 asks nothing although a TUI is attached.
# The one-minute deadline keeps a failing run from waiting for an hour.
BASE="$(mktemp -d)"; new_pair "$BASE"
advance_remote "$BASE/remote.git"
echo "uncommitted local edit" >> "$BASE/primary/file.txt"
WT="$BASE/primary/.concertino/TICK-13"
LOG="$BASE/primary/.concertino/runs/TICK-13/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
simulate_tui_attached "$BASE/primary"
CONCERTINO_CLEANUP_NO_ASK=1 CONCERTINO_ESCALATION_TIMEOUT_MIN=1 run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-13
check "NO_ASK: exits 0 with a TUI attached" "$?" "0"
stop_tui_simulation
has "NO_ASK: a gate.warning names the switch and the reason" "CONCERTINO_CLEANUP_NO_ASK is set (dirty" "$LOG"
check "NO_ASK: no escalation is raised" "$(grep -c '"kind":"escalation.raised"' "$LOG" 2>/dev/null)" "0"
rm -rf "$BASE"

# ===========================================================================
# CON-66 — the end-of-run `concertino sync` re-render must be skipped while
# any OTHER run is live: it rewrites every rendered artifact at the repo root
# with no coordination, so a pending concertino.config.json edit would land
# under live runs at an arbitrary moment. "Live" = run.start without run.end
# in that run's events.jsonl, excluding this run's own ticket.
# ===========================================================================

new_fakebin() {
  # A stand-in `concertino` first on PATH that records each invocation
  # instead of rendering — the observable marker for whether cleanup.sh
  # actually invoked sync.
  mkdir -p "$1/fakebin"
  cat > "$1/fakebin/concertino" <<EOF
#!/usr/bin/env bash
echo "\$@" >> "$1/sync-invocations.txt"
EOF
  chmod +x "$1/fakebin/concertino"
}

run_cleanup_fakebin() {
  local primary="$1" wt="$2" out="$3" err="$4" ticket="$5" fakebin="$6"
  ( cd "$primary" && PATH="$fakebin:$PATH" bash scripts/concertino/cleanup.sh --phase4 "$wt" "" "" "$ticket" ) > "$out" 2> "$err"
}

fake_event() {
  # $1 = repo, $2 = ticket, $3 = kind, $4 = optional "t" (epoch ms, defaults
  # to now) — appends one event line shaped exactly as emit-event.sh writes
  # it (the fields cleanup.sh's liveness grep/staleness check read). CON-121:
  # defaulting to "now" (not the old hardcoded 1970 "t":1) is what keeps
  # every pre-CON-121 liveness case passing for the reason it always did —
  # recency — not by accident of the staleness check never having existed.
  local repo="$1" ticket="$2" kind="$3" ts="${4:-$(($(date +%s) * 1000))}"
  mkdir -p "$repo/.concertino/runs/$ticket"
  printf '{"t":%s,"kind":"%s","project":"p","ticket":"%s","role":"script"}\n' "$ts" "$kind" "$ticket" \
    >> "$repo/.concertino/runs/$ticket/events.jsonl"
}

# --- another live run present: sync skipped, fast-forward itself unaffected -
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
fake_event "$BASE/primary" TICK-88 run.start
WT="$BASE/primary/.concertino/TICK-30"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-30 "$BASE/fakebin"
check "exits 0 (sync skipped for a live run)" "$?" "0"
check "local main still fast-forwarded (skip affects only the render)" \
  "$(git -C "$BASE/primary" rev-parse refs/heads/main)" "$(git -C "$BASE/primary" rev-parse origin/main)"
check "sync was NOT invoked while another run is live" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has  "stderr notes the skip and names the live run" "skipping \`concertino sync\`: run TICK-88 is still live" "$ERR"
has  "prints READY (sync skipped)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
rm -rf "$BASE"

# --- other runs all terminal, own run.start excluded: sync proceeds ---------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
fake_event "$BASE/primary" TICK-88 run.start
fake_event "$BASE/primary" TICK-88 run.end
# This run's OWN log legitimately has run.start without run.end at this point
# (cleanup.sh is what writes its run.end, later) — it must never count itself
# as "another live run" and self-block the render.
fake_event "$BASE/primary" TICK-31 run.start
WT="$BASE/primary/.concertino/TICK-31"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-31 "$BASE/fakebin"
check "exits 0 (sync proceeds)" "$?" "0"
check "sync WAS invoked when no other run is live" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
has  "sync invoked with --out= at the repo root" "sync --out=" "$BASE/sync-invocations.txt"
hasnt "no skip note when no other run is live" "skipping \`concertino sync\`" "$ERR"
check "this run's own run.end still lands afterwards" \
  "$(run_end_ticket "$BASE/primary/.concertino/runs/TICK-31/events.jsonl")" "TICK-31/delivered"
rm -rf "$BASE"

# ===========================================================================
# CON-121 — other_runs_live()'s false-positive window must be bounded by a
# staleness check on the last logged event's timestamp, not indefinite via
# run.start-with-no-run.end alone. This is the HEL-560/HEL-395 shape: an
# orchestrator's final turn ends on an unresolved Phase-4 escalation, run.end
# never lands, and (pre-fix) that run is reported "live" forever.
# ===========================================================================

# --- stale run (run.start, no run.end, last event past the staleness
# --- window): sync proceeds — this is the HEL-560 shape ---------------------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
STALE_TS=$(( ($(date +%s) - 7 * 3600) * 1000 ))  # 7h old > default 6h window
fake_event "$BASE/primary" TICK-88 run.start "$STALE_TS"
WT="$BASE/primary/.concertino/TICK-32"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-32 "$BASE/fakebin"
check "exits 0 (stale run, sync proceeds)" "$?" "0"
check "sync WAS invoked once the other run's last event is past the staleness window" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
hasnt "no skip note once the other run is stale" "skipping \`concertino sync\`" "$ERR"
rm -rf "$BASE"

# --- recent run (run.start, no run.end, last event within the staleness
# --- window): sync still skipped — the no-false-negative case --------------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
RECENT_TS=$(( ($(date +%s) - 5 * 3600) * 1000 ))  # 5h old < default 6h window
fake_event "$BASE/primary" TICK-88 run.start "$RECENT_TS"
WT="$BASE/primary/.concertino/TICK-33"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-33 "$BASE/fakebin"
check "exits 0 (recent run, sync skipped)" "$?" "0"
check "sync NOT invoked while the other run's last event is still within the staleness window" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has "stderr notes the skip and names the still-live run" "skipping \`concertino sync\`: run TICK-88 is still live" "$ERR"
rm -rf "$BASE"

# --- run.end present with an old t: sync still proceeds, unchanged from
# --- today (regression guard — staleness must never override a completed
# --- run.end into "live") ---------------------------------------------------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
OLD_TS=$(( ($(date +%s) - 100 * 3600) * 1000 ))  # far in the past
fake_event "$BASE/primary" TICK-88 run.start "$OLD_TS"
fake_event "$BASE/primary" TICK-88 run.end "$OLD_TS"
WT="$BASE/primary/.concertino/TICK-34"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-34 "$BASE/fakebin"
check "exits 0 (completed run with old t, sync proceeds)" "$?" "0"
check "sync WAS invoked for a completed (run.end present) run regardless of its age" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
hasnt "no skip note for a completed run" "skipping \`concertino sync\`" "$ERR"
rm -rf "$BASE"

# --- CON-182: a run.end with status "escalated" marks an orchestrator
# --- PAUSING on a circuit-breaker escalation, not the run ending — it must
# --- NOT be treated the same as a real (status=delivered) run.end here.
# --- Without this fix, other_runs_live()'s `grep -q '"kind":"run.end"'`
# --- treated the mere presence of the escalated run.end as "this other run
# --- is done", letting `concertino sync` proceed and rewrite shared
# --- rendered artifacts out from under a run that is still live and about
# --- to resume (the HEL-1080 field incident, 2026-09-11: the fix in
# --- watchdog.sh's test suite replays the actual event sequence; this test
# --- exercises the same rule in cleanup.sh). Recent timestamp, so the
# --- CON-121 staleness bound alone cannot be what makes this pass.
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
fake_event "$BASE/primary" TICK-88 run.start
mkdir -p "$BASE/primary/.concertino/runs/TICK-88"
printf '{"t":%s,"kind":"run.end","project":"p","ticket":"TICK-88","role":"orchestrator","status":"escalated"}\n' \
  "$(($(date +%s) * 1000))" >> "$BASE/primary/.concertino/runs/TICK-88/events.jsonl"
WT="$BASE/primary/.concertino/TICK-36"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-36 "$BASE/fakebin"
check "exits 0 (escalated-but-live run, sync still skipped)" "$?" "0"
check "sync NOT invoked while the other run's run.end is only status=escalated" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has "stderr notes the skip and names the still-live (escalated) run" "skipping \`concertino sync\`: run TICK-88 is still live" "$ERR"
rm -rf "$BASE"

# Converse: once that same run later lands a REAL (status=delivered) run.end
# after the escalated one, it is genuinely terminal and no longer blocks sync.
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
fake_event "$BASE/primary" TICK-89 run.start
mkdir -p "$BASE/primary/.concertino/runs/TICK-89"
printf '{"t":%s,"kind":"run.end","project":"p","ticket":"TICK-89","role":"orchestrator","status":"escalated"}\n' \
  "$(($(date +%s) * 1000))" >> "$BASE/primary/.concertino/runs/TICK-89/events.jsonl"
printf '{"t":%s,"kind":"run.end","project":"p","ticket":"TICK-89","role":"script","status":"delivered"}\n' \
  "$(($(date +%s) * 1000 + 1))" >> "$BASE/primary/.concertino/runs/TICK-89/events.jsonl"
WT="$BASE/primary/.concertino/TICK-37"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-37 "$BASE/fakebin"
check "exits 0 (resumed run later delivered, sync proceeds)" "$?" "0"
check "sync WAS invoked once the LAST run.end for that ticket is status=delivered" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
hasnt "no skip note once the other run's last run.end is terminal" "skipping \`concertino sync\`" "$ERR"
rm -rf "$BASE"

# Cold review (cycle 2): a run.start emitted AFTER a real terminal run.end
# means that ticket's events.jsonl (append-only, shared across its whole
# history) was genuinely re-run — treating it as permanently complete from
# its FIRST delivery would let sync proceed out from under a second,
# currently-active delivery of the same ticket.
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
fake_event "$BASE/primary" TICK-90 run.start
fake_event "$BASE/primary" TICK-90 run.end
fake_event "$BASE/primary" TICK-90 run.start
WT="$BASE/primary/.concertino/TICK-38"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-38 "$BASE/fakebin"
check "exits 0 (re-run of an already-delivered ticket, sync still skipped)" "$?" "0"
check "sync NOT invoked once a run.start follows that ticket's terminal run.end" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has "stderr notes the skip and names the re-run ticket as still-live" "skipping \`concertino sync\`: run TICK-90 is still live" "$ERR"
rm -rf "$BASE"

# --- CONCERTINO_LIVE_RUN_STALE_HOURS override is honoured: a run just
# --- outside a shortened custom window is treated as not-live --------------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
JUST_OUTSIDE_1H_TS=$(( ($(date +%s) - 90 * 60) * 1000 ))  # 1.5h old
fake_event "$BASE/primary" TICK-88 run.start "$JUST_OUTSIDE_1H_TS"
WT="$BASE/primary/.concertino/TICK-35"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
( cd "$BASE/primary" && PATH="$BASE/fakebin:$PATH" CONCERTINO_LIVE_RUN_STALE_HOURS=1 \
  bash scripts/concertino/cleanup.sh --phase4 "$WT" "" "" TICK-35 ) > "$OUT" 2> "$ERR"
check "exits 0 (custom 1h window, run just outside it, sync proceeds)" "$?" "0"
check "CONCERTINO_LIVE_RUN_STALE_HOURS=1 treats a 1.5h-old run as not-live" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
rm -rf "$BASE"

# --- unparsable/missing t on the last line: fails closed to live -----------
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
git -C "$BASE/primary" checkout -q -b scratch
advance_remote "$BASE/remote.git"
mkdir -p "$BASE/primary/.concertino/runs/TICK-88"
# Every line here is missing a numeric "t" field entirely (not just the last
# one) — a backward scan that stopped only at the first non-matching line
# and gave up would already fail closed correctly here; the real regression
# risk is a scan that keeps looking past a torn line and finds a stale "t"
# further back, so this fixture must contain NO parseable "t" anywhere.
printf '{"kind":"run.start","project":"p","ticket":"TICK-88","role":"script"}\n' \
  >> "$BASE/primary/.concertino/runs/TICK-88/events.jsonl"
printf '{"kind":"run.progress","project":"p","ticket":"TICK-88"\n' \
  >> "$BASE/primary/.concertino/runs/TICK-88/events.jsonl"  # torn/unparsable trailing line, no "t"
WT="$BASE/primary/.concertino/TICK-36"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-36 "$BASE/fakebin"
check "exits 0 (unparsable last t, fails closed to live)" "$?" "0"
check "sync NOT invoked when the last line's t is unparsable (fail closed to LIVE)" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has "stderr notes the skip for the unparsable-timestamp run" "skipping \`concertino sync\`: run TICK-88 is still live" "$ERR"
rm -rf "$BASE"

# ===========================================================================
# CON-64 — run.end must be emitted for a worktree whose basename is NOT a
# ticket shape (doesn't end in a digit), when the ticket ID is passed
# explicitly. This is the exact regression the ticket exists to close: CON-63
# ran on branch `feature/local-llm-harnesses`, the basename inference silently
# failed the ticket regex, and the run never terminated on the dashboard.
# ===========================================================================

# --- explicit ticket + non-ticket basename: run.end lands, correctly tagged -
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/primary/.concertino/local-llm-harnesses"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-9
check "exits 0 (explicit ticket, non-ticket basename)" "$?" "0"
has   "prints READY (explicit ticket, non-ticket basename)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
check "run.end is tagged with the explicit ticket, status delivered" \
  "$(run_end_ticket "$BASE/primary/.concertino/runs/TICK-9/events.jsonl")" "TICK-9/delivered"
rm -rf "$BASE"

# --- no explicit ticket, ticket-shaped basename: inference fallback holds ---
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/primary/.concertino/TICK-10"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
check "exits 0 (basename-inference fallback)" "$?" "0"
check "run.end via basename inference still lands" \
  "$(run_end_ticket "$BASE/primary/.concertino/runs/TICK-10/events.jsonl")" "TICK-10/delivered"
rm -rf "$BASE"

# --- no explicit ticket, non-ticket basename: no silent drop — loud warning -
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/primary/.concertino/local-llm-harnesses"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
check "still exits 0 when run.end cannot be tagged" "$?" "0"
has   "prints READY even when run.end cannot be tagged" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
check "no run dir created for the malformed ticket" \
  "$([ -e "$BASE/primary/.concertino/runs/local-llm-harnesses" ] && echo present || echo absent)" "absent"
has   "emit-event.sh warns loudly about the untaggable run.end" "WARNING: run.end" "$ERR"
rm -rf "$BASE"

# ===========================================================================
# CON-131 — cleanup.sh must not exit 0 having swallowed a git failure, must
# verify its own postconditions by result, and must delete the ticket
# branch via content-equality (not ancestry) once the worktree using it is
# gone. See tasks.md §6 for the full enumeration this section implements.
# ===========================================================================

echo "cleanup.sh (CON-131: failure visibility + branch deletion)"

# --- 6.1: forced git failure (the incident's own trigger) exits non-zero, ---
# --- names the failing command + isolated stderr, never prints READY, and --
# --- puts RESULT on stderr specifically (never stdout).                   --
BASE="$(mktemp -d)"; new_pair "$BASE"
git -C "$BASE/primary" config core.bare true
WT="$BASE/primary/.concertino/nonexistent-worktree"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_streams "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1311
RC=$?
[ "$RC" -ne 0 ] && ok "forced git failure exits non-zero" || bad "forced git failure exits non-zero" "got exit 0"
has   "names the failing step" "cannot derive the repository root from" "$ERR"
has   "names the failing command" "rev-parse --show-toplevel" "$ERR"
has   "isolates the git stderr" "this operation must be run in a work tree" "$ERR"
hasnt "never prints READY on a forced git failure" "READY cleaned worktree=" "$OUT"
hasnt "RESULT never leaks onto stdout" "RESULT " "$OUT"
has   "RESULT lands on stderr" "RESULT worktree=" "$ERR"
has   "RESULT reports worktree=not-attempted (failed before the removal block)" \
  "RESULT worktree=not-attempted" "$ERR"
rm -rf "$BASE"

# --- 6.2: a squash-merged branch (content-identical, commits NOT ancestors)-
# --- deletes cleanly via two-dot content-equality, even though `git       --
# --- branch -d` would refuse it.                                          --
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-squash"
new_worktree "$BASE/primary" "bug/x/TICK-1312" "$WT"
squash_merge_into_main "$BASE/primary" "bug/x/TICK-1312"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1312
check "exits 0 (squash-merged branch deletes cleanly)" "$?" "0"
has  "prints READY (squash-merge branch deletion)" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
has  "RESULT branch_local=ok (squash-merge branch deletion)" "branch_local=ok" "$ERR"
check "the squash-merged branch is actually gone" \
  "$(git -C "$BASE/primary" branch --list "bug/x/TICK-1312" | tr -d ' ')" ""
rm -rf "$BASE"

# --- 6.3: a branch with genuinely unmerged content is left alone -----------
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-unmerged"
new_worktree "$BASE/primary" "bug/x/TICK-1313" "$WT"
# Deliberately do NOT merge bug/x/TICK-1313 into main — its content diff
# against origin/main stays non-empty.
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1313
check "exits 0 (unmerged branch left alone)" "$?" "0"
has  "RESULT branch_local=skipped (unmerged branch)" "branch_local=skipped" "$ERR"
check "the unmerged branch still exists" \
  "$(git -C "$BASE/primary" branch --list "bug/x/TICK-1313" | tr -d ' *+')" "bug/x/TICK-1313"
rm -rf "$BASE"

# --- CON-205: worktree already absent. Only the exact branch recorded by the
# --- run's run.start events may be deleted; anything else declines.       --

record_start() {
  # $1=repo $2=ticket $3=branch $4=worktree path: the run's own record,
  # written by the real emitter, as setup-worktree.sh does.
  ( cd "$1" && CONCERTINO_ROLE=script bash scripts/concertino/emit-event.sh \
      run.start "ticket=$2" "branch=$3" "worktree=$4" >/dev/null )
}

drop_worktree() {
  # Removes a worktree out-of-band, leaving its branch behind.
  rm -rf "$2"
  git -C "$1" worktree prune
}

branch_in() {
  # $1=repository (checkout or bare remote) $2=branch: prints it if present.
  # Full refname stripped here, so a same-named tag cannot lengthen it.
  al_run git -C "$1" for-each-ref --format='%(refname:lstrip=2)' "refs/heads/$2"
}

new_gone() {
  # $1=base $2=ticket. A squash-merged, pushed branch bug/x/$2 whose worktree
  # is gone. Sets P, WT, OUT, ERR.
  new_pair "$1"
  P="$1/primary"; WT="$P/.concertino/wt-$2"; OUT="$1/out.txt"; ERR="$1/err.txt"
  new_worktree "$P" "bug/x/$2" "$WT"
  git -C "$P" push -q origin "bug/x/$2"
  squash_merge_into_main "$P" "bug/x/$2"
  drop_worktree "$P" "$WT"
}

add_lookalike() {
  # $1=repo $2=branch. Identical to main (passes the content guard), pushed.
  git -C "$1" branch "$2" main
  git -C "$1" push -q origin "$2"
}

declined() {
  # $1=label $2=rc $3=reason. The look-alike task/b/$T must survive.
  check "$1: exits 0" "$2" "0"
  has "$1: branch skipped" "branch_local=skipped branch_remote=skipped" "$ERR"
  has "$1: reason printed" "cleanup.sh: note: not deleting a branch for ${T}: $3" "$ERR"
  check "$1: look-alike kept locally" "$(branch_in "$P" "task/b/$T")" "task/b/$T"
  check "$1: look-alike kept on the remote" \
    "$(branch_in "${P%/primary}/remote.git" "task/b/$T")" "task/b/$T"
}

# Recorded branch plus a similarly named one: only the recorded one goes. The
# recorded path carries a trailing slash, which must still match.
BASE="$(mktemp -d)"; T=TICK-1314; new_gone "$BASE" "$T"
add_lookalike "$P" "task/b/$T"
record_start "$P" "$T" "bug/x/$T" "$WT/"
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
check "recorded branch: exits 0" "$?" "0"
has  "recorded branch: worktree=ok (already absent)" "worktree=ok" "$ERR"
has  "recorded branch: deleted locally and remotely" "branch_local=ok branch_remote=ok" "$ERR"
check "recorded branch: gone locally" "$(branch_in "$P" "bug/x/$T")" ""
check "recorded branch: gone on the remote" "$(branch_in "$BASE/remote.git" "bug/x/$T")" ""
check "similar branch: kept locally" "$(branch_in "$P" "task/b/$T")" "task/b/$T"
check "similar branch: kept on the remote" "$(branch_in "$BASE/remote.git" "task/b/$T")" "task/b/$T"
rm -rf "$BASE"

# Recorded branch already gone, one look-alike left.
BASE="$(mktemp -d)"; T=TICK-1315; new_gone "$BASE" "$T"
add_lookalike "$P" "task/b/$T"
record_start "$P" "$T" "bug/x/$T" "$WT"
git -C "$P" branch -q -D "bug/x/$T"
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
declined "recorded branch gone" "$?" "recorded branch does not exist locally: bug/x/$T"
rm -rf "$BASE"

# No run log at all.
BASE="$(mktemp -d)"; T=TICK-1321; new_gone "$BASE" "$T"
git -C "$P" branch -q -D "bug/x/$T"
add_lookalike "$P" "task/b/$T"
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
declined "no run log" "$?" "no run log at"
rm -rf "$BASE"

# A run.start only for a different worktree path.
BASE="$(mktemp -d)"; T=TICK-1322; new_gone "$BASE" "$T"
add_lookalike "$P" "task/b/$T"
record_start "$P" "$T" "task/b/$T" "$P/.concertino/elsewhere"
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
declined "record for another worktree" "$?" "no run.start in"
check "record for another worktree: ticket branch kept" "$(branch_in "$P" "bug/x/$T")" "bug/x/$T"
rm -rf "$BASE"

# Two different branches recorded for this worktree.
BASE="$(mktemp -d)"; T=TICK-1323; new_gone "$BASE" "$T"
add_lookalike "$P" "task/b/$T"
record_start "$P" "$T" "bug/x/$T" "$WT"
record_start "$P" "$T" "task/b/$T" "$WT"
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
declined "conflicting records" "$?" "$P/.concertino/runs/$T/events.jsonl records more than one branch"
check "conflicting records: other recorded branch kept" "$(branch_in "$P" "bug/x/$T")" "bug/x/$T"
rm -rf "$BASE"

# The recorded branch still has unmerged content: the content guard holds. A
# same-named tag on main must not be what gets compared.
BASE="$(mktemp -d)"; new_pair "$BASE"
P="$BASE/primary"; T=TICK-1324; WT="$P/.concertino/wt-$T"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
new_worktree "$P" "bug/x/$T" "$WT"
drop_worktree "$P" "$WT"
record_start "$P" "$T" "bug/x/$T" "$WT"
git -C "$P" tag "bug/x/$T" main
run_cleanup "$P" "$WT" "$OUT" "$ERR" "$T"
check "unmerged recorded branch: exits 0" "$?" "0"
has  "unmerged recorded branch: skipped" "branch_local=skipped branch_remote=skipped" "$ERR"
check "unmerged recorded branch: still exists" \
  "$(git -C "$P" show-ref --verify --quiet "refs/heads/bug/x/$T" && echo present || echo absent)" "present"
rm -rf "$BASE"

# --- 6.6: local main diverged/dirty still exits 0 (the deliberately       --
# --- tolerated fast-forward outcome, unchanged) while worktree removal    --
# --- and branch deletion both still succeed and report ok.                --
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-diverged"
new_worktree "$BASE/primary" "bug/x/TICK-1316" "$WT"
squash_merge_into_main "$BASE/primary" "bug/x/TICK-1316"
# Give local main a commit origin doesn't have — diverged base, same as the
# existing "diverged base: escalates" scenario above, but combined here with
# a real worktree/branch to delete.
git -C "$BASE/primary" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m "local-only commit"
LOG="$BASE/primary/.concertino/runs/TICK-1316/events.jsonl"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
simulate_tui_attached "$BASE/primary"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1316 &
CPID=$!
wait_for_escalation "$LOG" && ok "diverged base + real branch deletion: escalation still raised" \
  || bad "diverged base + real branch deletion: escalation still raised" "escalation.raised never landed"
write_answer "$BASE/primary" TICK-1316 skip
wait "$CPID"; RC=$?
stop_tui_simulation
check "exits 0 (diverged base tolerated, worktree/branch still cleaned up)" "$RC" "0"
has  "RESULT worktree=ok despite a diverged/skipped base" "worktree=ok" "$ERR"
has  "RESULT branch_local=ok despite a diverged/skipped base" "branch_local=ok" "$ERR"
has  "RESULT base=diverged (unresolved fast-forward, tolerated)" "base=diverged" "$ERR"
rm -rf "$BASE"

# --- 6.7: worktree removal that leaves the directory behind despite       --
# --- `git worktree remove` returning 0 (simulated) exits non-zero          --
# --- IMMEDIATELY with RESULT worktree=fail — never exit 0.                --
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-stuck"
new_worktree "$BASE/primary" "bug/x/TICK-1317" "$WT"
FAKEBIN="$(new_fakegit_worktree_remove_noop "$BASE")"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
( cd "$BASE/primary" && PATH="$FAKEBIN:$PATH" bash scripts/concertino/cleanup.sh --phase4 "$WT" "" "" TICK-1317 ) \
  > "$OUT" 2> "$ERR"
RC=$?
[ "$RC" -ne 0 ] && ok "stuck worktree removal exits non-zero" || bad "stuck worktree removal exits non-zero" "got exit 0"
hasnt "never prints READY when the worktree removal didn't actually work" "READY cleaned worktree=" "$OUT"
has  "RESULT worktree=fail (stuck removal)" "worktree=fail" "$ERR"
has  "names the postcondition failure" "still present after removal" "$ERR"
rm -rf "$BASE"

# --- 6.8: the fast-forward's own tolerance never masks an unrelated hard --
# --- git failure elsewhere — exits non-zero even though a fast-forward   --
# --- would otherwise resolve cleanly (remote was advanced beforehand).    --
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-stuck2"
new_worktree "$BASE/primary" "bug/x/TICK-1318" "$WT"
git -C "$BASE/primary" checkout -q main
advance_remote "$BASE/remote.git"
BEFORE_MAIN="$(git -C "$BASE/primary" rev-parse main)"
FAKEBIN="$(new_fakegit_worktree_remove_noop "$BASE")"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
( cd "$BASE/primary" && PATH="$FAKEBIN:$PATH" bash scripts/concertino/cleanup.sh --phase4 "$WT" "" "" TICK-1318 ) \
  > "$OUT" 2> "$ERR"
RC=$?
[ "$RC" -ne 0 ] && ok "unrelated hard failure exits non-zero even with a clean fast-forward available" \
  || bad "unrelated hard failure exits non-zero even with a clean fast-forward available" "got exit 0"
AFTER_MAIN="$(git -C "$BASE/primary" rev-parse main)"
# CON-274: a folder left behind no longer stops the fast-forward.
[ "$AFTER_MAIN" != "$BEFORE_MAIN" ] && ok "main is fast-forwarded although the folder remains" \
  || bad "main is fast-forwarded although the folder remains" "still $BEFORE_MAIN"
has  "RESULT worktree=fail (unrelated failure, ff never masks it)" "worktree=fail" "$ERR"
rm -rf "$BASE"

# --- 6.9: cleanup scoped to its own run — a second, unrelated live         -
# --- worktree/branch in the same base is left completely untouched.       -
BASE="$(mktemp -d)"; new_pair "$BASE"
WT="$BASE/wt-target"
OTHER_WT="$BASE/wt-other"
new_worktree "$BASE/primary" "bug/x/TICK-1319" "$WT"
git -C "$BASE/primary" worktree add -q -b "bug/y/TICK-1320" "$OTHER_WT" main
squash_merge_into_main "$BASE/primary" "bug/x/TICK-1319"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1319
check "exits 0 (scoped cleanup, unrelated worktree present)" "$?" "0"
check "the target worktree is gone" "$([ -d "$WT" ] && echo present || echo absent)" "absent"
check "the target branch is gone" \
  "$(git -C "$BASE/primary" branch --list "bug/x/TICK-1319" | tr -d ' ')" ""
check "the UNRELATED worktree directory is untouched" "$([ -d "$OTHER_WT" ] && echo present || echo absent)" "present"
check "the UNRELATED branch is untouched" \
  "$(git -C "$BASE/primary" branch --list "bug/y/TICK-1320" | tr -d ' *+')" "bug/y/TICK-1320"
git -C "$OTHER_WT" worktree remove --force "$OTHER_WT" 2>/dev/null || true
rm -rf "$BASE"


# ===========================================================================
# CON-150 — `.concertino.env` is sourced once at startup, BEFORE the
# fast-forward. So on the very run whose fast-forward introduces an
# env-derived gate, that gate was previously evaluated against the pre-merge
# snapshot and took effect one run late.
#
# Real incident: helio's HEL-812 merge added CONCERTINO_CLEANUP_SKIP_SYNC=1 to
# the rendered env, and the cleanup for that very ticket auto-synced anyway —
# harmless only because the render happened to be idempotent. With any version
# skew it would have left uncommitted changes under a newly-TRACKED
# scripts/concertino/, the exact corruption the setting exists to prevent.
# ===========================================================================

advance_remote_adding_env() {
  # Like advance_remote, but the landed commit is what INTRODUCES the env
  # file carrying the gate — reproducing the HEL-812 shape exactly.
  local remote="$1" line="$2" other
  other="$(mktemp -d)"
  git clone -q "$remote" "$other" 2>/dev/null
  git -C "$other" checkout -q main
  mkdir -p "$other/scripts/concertino"
  printf '%s\n' "$line" > "$other/scripts/concertino/.concertino.env"
  git -C "$other" add -A
  git -C "$other" -c user.email=t@t.com -c user.name=t commit -q -m "add env gate"
  git -C "$other" push -q origin main
  rm -rf "$other"
}

# --- the fast-forward itself introduces the gate: it must take effect NOW ---
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
# Primary stays ON main deliberately: with base checked out, cleanup.sh
# fast-forwards via `git merge --ff-only`, which updates the WORKING TREE and
# so actually delivers the new .concertino.env to disk. The `update-ref` path
# taken when base is not checked out moves the ref only, leaving the file
# unchanged — that shape cannot exercise this bug at all.
advance_remote_adding_env "$BASE/remote.git" "CONCERTINO_CLEANUP_SKIP_SYNC=1"
WT="$BASE/primary/.concertino/TICK-40"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-40 "$BASE/fakebin"
check "exits 0 (gate arrived via the fast-forward)" "$?" "0"
check "local main still fast-forwarded" \
  "$(git -C "$BASE/primary" rev-parse refs/heads/main)" "$(git -C "$BASE/primary" rev-parse origin/main)"
check "sync NOT invoked — the just-merged gate is honoured on this same run" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "not-invoked"
has  "stderr prints the skip note" "CONCERTINO_CLEANUP_SKIP_SYNC set" "$ERR"
has  "prints READY" "READY cleaned worktree=" "$OUT"
hasnt "no RECORDED line on stdout (CON-215)" "RECORDED" "$OUT"
rm -rf "$BASE"

# --- control: same shape, gate absent from the landed commit -> sync runs ---
# Without this the case above could pass for the wrong reason (e.g. sync never
# invoked at all in this fixture shape).
BASE="$(mktemp -d)"; new_pair "$BASE"; new_fakebin "$BASE"
advance_remote_adding_env "$BASE/remote.git" "CONCERTINO_BASE_BRANCH='main'"
WT="$BASE/primary/.concertino/TICK-41"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup_fakebin "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-41 "$BASE/fakebin"
check "control: sync IS invoked when the landed env carries no gate" \
  "$([ -e "$BASE/sync-invocations.txt" ] && echo invoked || echo not-invoked)" "invoked"
hasnt "control: no skip note" "CONCERTINO_CLEANUP_SKIP_SYNC set" "$ERR"
rm -rf "$BASE"

# ===========================================================================
# CON-157: the fixture teardown runs before anything destructive, refuses while
# it fails, and reports itself in the RESULT line. The "datastore" is a file.
# ===========================================================================

# $1 = base, $2 = ticket, $3 = the devData delete command
fixture_project() {
  local primary="$1/primary"
  cp "$ROOT/core/scripts/fixtures.sh" "$primary/scripts/concertino/fixtures.sh"
  cp "$ROOT/core/scripts/lib/fixtures-ledger.cjs" "$primary/scripts/concertino/lib/fixtures-ledger.cjs"
  git -C "$primary" add -A
  git -C "$primary" -c user.email=t@t.com -c user.name=t commit -q -m fixtures
  git -C "$primary" push -q origin main
  echo "scripts/concertino/.concertino.env" >> "$primary/.git/info/exclude"
  ROW="$1/row"; : > "$ROW"
  {
    printf 'CONCERTINO_DEVDATA_DELETE=%q\n' "$3"
    printf 'CONCERTINO_DEVDATA_EXISTS=%q\n' "if [ -e '$ROW' ]; then echo present; else echo absent; fi"
  } > "$primary/scripts/concertino/.concertino.env"
  (cd "$primary" && bash scripts/concertino/fixtures.sh record "$2" created user u1)
}

BASE="$(mktemp -d)"; new_pair "$BASE"; fixture_project "$BASE" TICK-1571 true
WT="$BASE/TICK-1571"
new_worktree "$BASE/primary" "bug/x/TICK-1571" "$WT"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1571
[ "$?" -ne 0 ] && ok "a failed fixture teardown refuses" || bad "a failed fixture teardown refuses" "got exit 0"
check "the worktree is not removed" "$([ -d "$WT" ] && echo kept || echo removed)" "kept"
has   "RESULT reports fixtures=fail" "fixtures=fail" "$ERR"
has   "the left id is printed" "fixtures: REMAINING user u1" "$ERR"
check "exactly one line starts with RESULT" "$(al_grep_count "$ERR" -e '^RESULT ')" "1"
hasnt "no READY" "READY cleaned worktree=" "$OUT"

( cd "$BASE/primary" && bash scripts/concertino/cleanup.sh --phase4 --force-teardown "$WT" "" "" TICK-1571 ) > "$OUT" 2> "$ERR"
check "--force-teardown proceeds" "$?" "0"
has   "and says what it overrode" "force-teardown overriding a failed fixture teardown" "$ERR"
has   "and still reports fixtures=fail" "fixtures=fail" "$ERR"
check "the row was never removed" "$([ -e "$ROW" ] && echo there || echo gone)" "there"
rm -rf "$BASE"

BASE="$(mktemp -d)"; new_pair "$BASE"; fixture_project "$BASE" TICK-1572 "rm -f '$BASE/row'"
WT="$BASE/TICK-1572"
new_worktree "$BASE/primary" "bug/x/TICK-1572" "$WT"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
# No TICKET_ID argument: the worktree basename is ticket-shaped.
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
check "a clean fixture teardown lets cleanup succeed" "$?" "0"
has   "RESULT reports fixtures=pass" "fixtures=pass" "$ERR"
check "the row is removed" "$([ -e "$ROW" ] && echo there || echo gone)" "gone"
check "the worktree is removed" "$([ -d "$WT" ] && echo kept || echo removed)" "removed"
rm -rf "$BASE"

BASE="$(mktemp -d)"; new_pair "$BASE"; fixture_project "$BASE" TICK-1573 true
WT="$BASE/not-a-ticket-dir"
new_worktree "$BASE/primary" "bug/x/odd" "$WT"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR"
check "no TICKET_ID and a non-ticket basename still cleans up" "$?" "0"
has   "and says no ledger was checked" "no fixture ledger was checked" "$ERR"
has   "RESULT reports fixtures=unchecked" "fixtures=unchecked" "$ERR"
rm -rf "$BASE"

BASE="$(mktemp -d)"; new_pair "$BASE"
mkdir -p "$BASE/primary/.concertino/runs/TICK-1574"
printf 'created\tuser\tu1\tx\tx\t\n' > "$BASE/primary/.concertino/runs/TICK-1574/fixtures.tsv"
WT="$BASE/TICK-1574"
new_worktree "$BASE/primary" "bug/x/TICK-1574" "$WT"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
run_cleanup "$BASE/primary" "$WT" "$OUT" "$ERR" TICK-1574
[ "$?" -ne 0 ] && ok "a ledger with no fixtures.sh refuses" || bad "a ledger with no fixtures.sh refuses" "got exit 0"
check "and keeps the worktree" "$([ -d "$WT" ] && echo kept || echo removed)" "kept"
rm -rf "$BASE"

# ===========================================================================
# CON-211 — the repository is derived from the WORKTREE_PATH argument, never
# from the caller's cwd. Every repository below is a throwaway in the scratch
# TMPDIR.
# ===========================================================================

echo "cleanup.sh (CON-211: target resolution)"

new_two_repos() {
  # $1 = base. Creates $1/a and $1/b, each a new_pair(); sets A and B.
  mkdir -p "$1/a" "$1/b"
  new_pair "$1/a"; new_pair "$1/b"
  A="$(cd "$1/a/primary" && pwd -P)"; B="$(cd "$1/b/primary" && pwd -P)"
}

run_from() {
  # $1=cwd $2=script $3=worktree $4=ticket $5=out $6=err
  ( cd "$1" && bash "$2" --phase4 "$3" "" "" "$4" ) > "$5" 2> "$6"
}

repo_state() {
  # Everything cleanup could change in a repository.
  # A failed read prints a new token each time, so before never equals after.
  al_run git -C "$1" for-each-ref
  al_run git -C "$1" worktree list --porcelain
  al_run git -C "$1" status --porcelain
  [ ! -e "$1/.concertino/runs" ] || al_run ls "$1/.concertino/runs"
}

hold_lease() {
  # $1=repo $2=ticket $3=worktree path
  mkdir -p "$1/.concertino/runs/$2/locks"
  printf 'script=check-merge-readiness.sh\nticket=%s\nworktree=%s\npid=1\nts=2026-01-01T00:00:00Z\n' "$2" "$3" \
    > "$1/.concertino/runs/$2/locks/auditor.lease"
}

refused_untouched() {
  # $1=label $2=rc $3=out $4=err
  [ "$2" -ne 0 ] && ok "$1: exits non-zero" || bad "$1: exits non-zero" "got exit 0"
  has "$1: clear message" "cannot derive the repository root from" "$4"
  has "$1: every RESULT field not-attempted" \
    "RESULT worktree=not-attempted branch_local=not-attempted branch_remote=not-attempted base=not-attempted" "$4"
  hasnt "$1: no READY" "READY cleaned worktree=" "$3"
}

# --- 2.1: cwd in repo A, worktree of repo B ---------------------------------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
WT="$B/.concertino/wt-cross"
new_worktree "$B" "bug/x/TICK-2111" "$WT"
squash_merge_into_main "$B" "bug/x/TICK-2111"
advance_remote "$BASE/b/remote.git"
# Same branch name in A: a run that targets A would be able to delete it.
git -C "$A" branch "bug/x/TICK-2111" main
advance_remote "$BASE/a/remote.git"
A_BEFORE="$(repo_state "$A")"
run_from "$A" "$B/scripts/concertino/cleanup.sh" "$WT" TICK-2111 "$OUT" "$ERR"
check "cross-repo: exits 0" "$?" "0"
check "cross-repo: B's worktree is gone" "$([ -e "$WT" ] && echo present || echo absent)" "absent"
check "cross-repo: B's branch is gone" "$(git -C "$B" branch --list "bug/x/TICK-2111" | tr -d ' ')" ""
check "cross-repo: run.end lands under B" \
  "$(run_end_ticket "$B/.concertino/runs/TICK-2111/events.jsonl")" "TICK-2111/delivered"
check "cross-repo: B's main is fast-forwarded" \
  "$(git -C "$B" rev-parse main)" "$(git -C "$BASE/b/remote.git" rev-parse main)"
check "cross-repo: A is unchanged" "$(repo_state "$A")" "$A_BEFORE"
rm -rf "$BASE"

# --- 2.2: cwd outside any repository; relative path; absent worktree --------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
mkdir -p "$BASE/outside"
WT="$B/.concertino/wt-out"
new_worktree "$B" "bug/x/TICK-2112" "$WT"
run_from "$BASE/outside" "$B/scripts/concertino/cleanup.sh" "$WT" TICK-2112 "$OUT" "$ERR"
check "cwd outside any repo: exits 0" "$?" "0"
check "cwd outside any repo: worktree is gone" "$([ -e "$WT" ] && echo present || echo absent)" "absent"
run_from "$A" "$B/scripts/concertino/cleanup.sh" "$WT" TICK-2112 "$OUT" "$ERR"
check "absent worktree, cwd elsewhere: exits 0" "$?" "0"
has "absent worktree, cwd elsewhere: worktree=ok" "worktree=ok" "$ERR"
check "absent worktree, cwd elsewhere: nothing written to A" \
  "$([ -e "$A/.concertino/runs/TICK-2112" ] && echo present || echo absent)" "absent"
new_worktree "$B" "bug/x/TICK-2113" "$B/.concertino/wt-rel"
run_from "$B/.concertino" "$B/scripts/concertino/cleanup.sh" "wt-rel/" TICK-2113 "$OUT" "$ERR"
check "relative path with trailing slash: exits 0" "$?" "0"
check "relative path with trailing slash: worktree is gone" \
  "$([ -e "$B/.concertino/wt-rel" ] && echo present || echo absent)" "absent"
rm -rf "$BASE"

# --- 2.3: underivable root, non-top-level and main-checkout arguments -------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
mkdir -p "$BASE/outside/plain-dir" "$B/subdir"
new_worktree "$B" "bug/x/TICK-2114" "$B/.concertino/wt-keep"
A_BEFORE="$(repo_state "$A")"; B_BEFORE="$(repo_state "$B")"
for case_ in \
  "plain directory|$BASE/outside/plain-dir" \
  "absent path outside any repo|$BASE/outside/nope" \
  "subdirectory of a checkout|$B/subdir" \
  "main checkout|$B" \
  "absent path with ..|$B/.concertino/nope/../wt-keep"; do
  label="${case_%%|*}"; arg="${case_#*|}"
  run_from "$A" "$A/scripts/concertino/cleanup.sh" "$arg" TICK-2114 "$OUT" "$ERR"
  refused_untouched "$label" "$?" "$OUT" "$ERR"
done
check "refusals: the cwd repository is unchanged (no run.end either)" "$(repo_state "$A")" "$A_BEFORE"
check "refusals: the other repository is unchanged" "$(repo_state "$B")" "$B_BEFORE"
rm -rf "$BASE"

# --- 2.4: B's lease is honoured from A; B's helpers and config apply --------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
for pair in "$A|repo-a" "$B|repo-b"; do
  repo="${pair%%|*}"; name="${pair#*|}"
  printf "CONCERTINO_PROJECT='%s'\n" "$name" > "$repo/scripts/concertino/.concertino.env"
  git -C "$repo" add -A
  git -C "$repo" -c user.email=t@t.com -c user.name=t commit -q -m "project name"
  git -C "$repo" push -q origin main
done
WT="$B/.concertino/wt-lease"
new_worktree "$B" "bug/x/TICK-2115" "$WT"
hold_lease "$B" TICK-2115 "$WT"
run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2115 "$OUT" "$ERR"
[ "$?" -ne 0 ] && ok "lease in B, cwd A: refuses" || bad "lease in B, cwd A: refuses" "got exit 0"
has "lease in B, cwd A: names the lease" "auditor lease held" "$ERR"
check "lease in B, cwd A: worktree remains" "$([ -d "$WT" ] && echo present || echo absent)" "present"
rm "$B/.concertino/runs/TICK-2115/locks/auditor.lease"
run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2115 "$OUT" "$ERR"
check "A's script against B: exits 0" "$?" "0"
check "A's script against B: run.end carries B's project" \
  "$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).find(e=>e.kind==="run.end");console.log(l.project)' "$B/.concertino/runs/TICK-2115/events.jsonl" 2>/dev/null)" \
  "repo-b"
rm -rf "$BASE"

# --- 2.5: GIT_DIR / GIT_COMMON_DIR naming A must not redirect anything ------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
WT="$B/.concertino/wt-poison"
new_worktree "$B" "bug/x/TICK-2116" "$WT"
hold_lease "$B" TICK-2116 "$WT"
A_BEFORE="$(repo_state "$A")"
( export GIT_DIR="$A/.git" GIT_COMMON_DIR="$A/.git"
  run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2116 "$OUT" "$ERR" )
[ "$?" -ne 0 ] && ok "poisoned GIT_*: B's lease still honoured" || bad "poisoned GIT_*: B's lease still honoured" "got exit 0"
has "poisoned GIT_*: names the lease" "auditor lease held" "$ERR"
rm "$B/.concertino/runs/TICK-2116/locks/auditor.lease"
( export GIT_DIR="$A/.git" GIT_COMMON_DIR="$A/.git"
  run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2116 "$OUT" "$ERR" )
check "poisoned GIT_*: exits 0" "$?" "0"
check "poisoned GIT_*: run.end lands under B" \
  "$(run_end_ticket "$B/.concertino/runs/TICK-2116/events.jsonl")" "TICK-2116/delivered"
check "poisoned GIT_*: A is unchanged" "$(repo_state "$A")" "$A_BEFORE"
rm -rf "$BASE"

# --- 2.6: submodule and --separate-git-dir arguments ------------------------
BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
git -C "$B" -c protocol.file.allow=always submodule add -q "$BASE/a/remote.git" sub >/dev/null 2>&1
git -C "$B" -c user.email=t@t.com -c user.name=t commit -q -m "add submodule"
mkdir -p "$B/.concertino"
git init -q --separate-git-dir="$B/.concertino/sepgit" "$BASE/separate"
check "fixture: separate-git-dir checkout exists" "$([ -f "$BASE/separate/.git" ] && echo present || echo absent)" "present"
B_BEFORE="$(repo_state "$B")"
for case_ in "submodule|$B/sub" "separate git dir|$BASE/separate"; do
  label="${case_%%|*}"; arg="${case_#*|}"
  run_from "$B" "$B/scripts/concertino/cleanup.sh" "$arg" TICK-2117 "$OUT" "$ERR"
  refused_untouched "$label" "$?" "$OUT" "$ERR"
  check "$label: the argument remains" "$([ -e "$arg/.git" ] && echo present || echo absent)" "present"
done
check "submodule / separate git dir: the enclosing repository is unchanged" "$(repo_state "$B")" "$B_BEFORE"
rm -rf "$BASE"

# ===========================================================================
# CON-157 with CON-211: the fixture teardown follows the target repository too,
# whichever repository's cleanup.sh is run.
# ===========================================================================

BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
# A's delete command does nothing; only B's removes B's row.
fixture_project "$BASE/a" TICK-2121 true
fixture_project "$BASE/b" TICK-2121 "rm -f '$BASE/b/row'"
WT="$B/.concertino/wt-fixtures"
new_worktree "$B" "bug/x/TICK-2121" "$WT"
run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2121 "$OUT" "$ERR"
check "cross-repo fixtures: exits 0" "$?" "0"
has   "cross-repo fixtures: RESULT reports fixtures=pass" "fixtures=pass" "$ERR"
check "cross-repo fixtures: B's row is removed" "$([ -e "$BASE/b/row" ] && echo there || echo gone)" "gone"
check "cross-repo fixtures: A's row is untouched" "$([ -e "$BASE/a/row" ] && echo there || echo gone)" "there"
rm -rf "$BASE"

BASE="$(mktemp -d)"; new_two_repos "$BASE"; OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
fixture_project "$BASE/a" TICK-2122 true
mkdir -p "$B/.concertino/runs/TICK-2122"
printf 'created\tuser\tu1\tx\tx\t\n' > "$B/.concertino/runs/TICK-2122/fixtures.tsv"
WT="$B/.concertino/wt-no-fixtures-sh"
new_worktree "$B" "bug/x/TICK-2122" "$WT"
run_from "$A" "$A/scripts/concertino/cleanup.sh" "$WT" TICK-2122 "$OUT" "$ERR"
[ "$?" -ne 0 ] && ok "target without fixtures.sh: another repository's is not used" \
  || bad "target without fixtures.sh: another repository's is not used" "got exit 0"
has   "target without fixtures.sh: says it is missing" "has a fixture ledger but $B/scripts/concertino/fixtures.sh is missing" "$ERR"
check "target without fixtures.sh: the worktree remains" "$([ -d "$WT" ] && echo present || echo absent)" "present"
rm -rf "$BASE"

# ===========================================================================
# CON-232: unpushed ticket-state commits on <base> are not a divergence. No
# TUI is attached here, so anything that still diverges returns at once.
# ===========================================================================
echo "cleanup.sh (CON-232: local ticket-state commits)"

SET_STATE="$ROOT/core/scripts/set-ticket-state.sh"

# A new_pair() with two committed, pushed tickets and an identity of its own.
new_ticket_pair() {
  new_pair "$1"
  local primary="$1/primary" id
  git -C "$primary" config user.email t@t.com
  git -C "$primary" config user.name t
  mkdir -p "$primary/tickets"
  for id in TK-1 TK-2; do
    printf '%s\n' '---' "title: $id" 'state: unstarted' 'priority: 2' '---' '' 'body' > "$primary/tickets/$id.md"
  done
  git -C "$primary" add -- tickets
  git -C "$primary" commit -q -m "add tickets"
  git -C "$primary" push -q origin main
}

# The real script makes the local-only commits.
set_state() {
  ( cd "$1" && env -u CONCERTINO_TICKET_STATE_PUSH -u CONCERTINO_BASE_BRANCH bash "$SET_STATE" tickets "$2" "$3" >/dev/null )
}

# $1 = base dir, $2 = run ticket. Sets RC, OUT, ERR, LOG.
ticket_cleanup() {
  OUT="$1/out.txt"; ERR="$1/err.txt"
  LOG="$1/primary/.concertino/runs/$2/events.jsonl"
  CONCERTINO_CLEANUP_SKIP_SYNC=1 run_cleanup "$1/primary" "$1/primary/.concertino/$2" "$OUT" "$ERR" "$2"
  RC=$?
}

remote_tip() { git --git-dir="$1/remote.git" rev-parse main; }

# --- strictly ahead: current, nothing rewritten, even with a dirty tree ------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
set_state "$P" TK-1 completed
echo "uncommitted" >> "$P/file.txt"
BEFORE="$(git -C "$P" rev-parse main)"
check "strictly ahead: fixture holds two unpushed state commits" "$(git -C "$P" rev-list --count origin/main..main)" "2"
: > "$P/.git/concertino-ticket-state.lock"   # no lock is needed here
ticket_cleanup "$BASE" TK-1
check "strictly ahead: exit 0" "$RC" "0"
has "strictly ahead: base reported current" "base=current" "$ERR"
check "strictly ahead: local tip unchanged" "$(git -C "$P" rev-parse main)" "$BEFORE"
grep -q uncommitted "$P/file.txt" && ok "strictly ahead: the uncommitted edit stays" || bad "strictly ahead: the uncommitted edit stays" "gone"
hasnt "strictly ahead: no warning" "gate.warning" "$LOG"
rm -rf "$BASE"

# --- both moved: replayed onto the remote tip --------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
set_state "$P" TK-2 started
AUTHOR="$(git -C "$P" log -1 --format='%an|%ae|%ad|%s')"
advance_remote "$BASE/remote.git"
REMOTE="$(remote_tip "$BASE")"
printf 'mine\n' > "$P/untracked.txt"
ticket_cleanup "$BASE" TK-1
check "both moved: exit 0" "$RC" "0"
has "both moved: base reported updated" "base=updated" "$ERR"
check "both moved: two commits on top of the remote tip" "$(git -C "$P" rev-parse main~2)" "$REMOTE"
check "both moved: author and message kept" "$(git -C "$P" log -1 --format='%an|%ae|%ad|%s')" "$AUTHOR"
check "both moved: states kept" "$(cat "$P"/tickets/TK-*.md | grep -c '^state: started$')" "2"
check "both moved: the tree is clean but for the untracked file" "$(git -C "$P" status --porcelain)" "?? untracked.txt"
check "both moved: the untracked file is untouched" "$(cat "$P/untracked.txt")" "mine"
check "both moved: the remote is unchanged" "$(remote_tip "$BASE")" "$REMOTE"
hasnt "both moved: no warning" "gate.warning" "$LOG"
[ -e "$P/.git/concertino-ticket-state.lock" ] && bad "both moved: lock released" "still held" || ok "both moved: lock released"
rm -rf "$BASE"

# --- both moved, a pending (skipped) state write is carried across ------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
git -C "$P" checkout -q -b elsewhere
set_state "$P" TK-2 started 2>/dev/null
git -C "$P" checkout -q main
advance_remote "$BASE/remote.git"
ticket_cleanup "$BASE" TK-1
has "pending write: base reported updated" "base=updated" "$ERR"
check "pending write: still pending" "$(git -C "$P" status --porcelain)" " M tickets/TK-2.md"
rm -rf "$BASE"

# --- already upstream: the commit is dropped ---------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
OTHER="$BASE/other"; git clone -q "$BASE/remote.git" "$OTHER" 2>/dev/null
git -C "$OTHER" checkout -q main
sed 's/^state: unstarted$/state: started/' "$OTHER/tickets/TK-1.md" > "$OTHER/t" && mv "$OTHER/t" "$OTHER/tickets/TK-1.md"
git -C "$OTHER" -c user.email=t@t.com -c user.name=t commit -q -am "started upstream"
git -C "$OTHER" push -q origin main
set_state "$P" TK-1 started
ticket_cleanup "$BASE" TK-1
has "already upstream: base reported updated" "base=updated" "$ERR"
check "already upstream: local equals the remote" "$(git -C "$P" rev-parse main)" "$(remote_tip "$BASE")"
rm -rf "$BASE"

# --- base checked out nowhere: the ref moves ----------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
git -C "$P" checkout -q -b scratch
echo "uncommitted" >> "$P/file.txt"
advance_remote "$BASE/remote.git"
ticket_cleanup "$BASE" TK-1
has "base not checked out: base reported updated" "base=updated" "$ERR"
check "base not checked out: one commit on the remote tip" "$(git -C "$P" rev-parse main~1)" "$(remote_tip "$BASE")"
check "base not checked out: the state commit is there" "$(git -C "$P" log -1 --format=%s main)" "tickets: TK-1 -> started"
check "base not checked out: the checkout is untouched" \
  "$(git -C "$P" symbolic-ref --short HEAD)/$(git -C "$P" status --porcelain)" "scratch/ M file.txt"
rm -rf "$BASE"

# Each case below must change nothing and report diverged as before.
# $1 = label; the fixture is in $BASE, both sides already moved.
expect_diverged() {
  local before status
  before="$(git -C "$P" rev-parse main)"
  status="$(git -C "$P" status --porcelain)"
  ticket_cleanup "$BASE" TK-1
  check "$1: exit 0" "$RC" "0"
  has "$1: base reported diverged" "base=diverged" "$ERR"
  check "$1: local tip unchanged" "$(git -C "$P" rev-parse main)" "$before"
  check "$1: files unchanged" "$(git -C "$P" status --porcelain)" "$status"
}

# --- a non-ticket commit is also local ----------------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
echo "work" >> "$P/file.txt"; git -C "$P" commit -q -am "real work"
advance_remote "$BASE/remote.git"
expect_diverged "mixed commits"
rm -rf "$BASE"

# Also when the remote has not moved.
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
git -C "$P" commit -q --allow-empty -m "real work"
expect_diverged "mixed commits, strictly ahead"
rm -rf "$BASE"

# The subject alone does not make a ticket-state commit.
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
printf 'more body\n' >> "$P/tickets/TK-1.md"
git -C "$P" commit -q -am "tickets: TK-1 -> started"
advance_remote "$BASE/remote.git"
expect_diverged "ticket subject, body change"
rm -rf "$BASE"

# --- replay conflicts ---------------------------------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
OTHER="$BASE/other"; git clone -q "$BASE/remote.git" "$OTHER" 2>/dev/null
git -C "$OTHER" checkout -q main
sed 's/^state: unstarted$/state: canceled/' "$OTHER/tickets/TK-1.md" > "$OTHER/t" && mv "$OTHER/t" "$OTHER/tickets/TK-1.md"
git -C "$OTHER" -c user.email=t@t.com -c user.name=t commit -q -am "canceled upstream"
git -C "$OTHER" push -q origin main
set_state "$P" TK-1 started
expect_diverged "replay conflict"
has "replay conflict: says why" "replay conflicts at tickets/TK-1.md" "$ERR"
rm -rf "$BASE"

# --- an unclean base worktree --------------------------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
echo "uncommitted" >> "$P/file.txt"
advance_remote "$BASE/remote.git"
expect_diverged "dirty base"
rm -rf "$BASE"

# --- an untracked file the replay would overwrite ------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
OTHER="$BASE/other"; git clone -q "$BASE/remote.git" "$OTHER" 2>/dev/null
git -C "$OTHER" checkout -q main
echo "upstream" > "$OTHER/new.txt"; git -C "$OTHER" add new.txt
git -C "$OTHER" -c user.email=t@t.com -c user.name=t commit -q -m "add new.txt"
git -C "$OTHER" push -q origin main
echo "mine" > "$P/new.txt"
expect_diverged "untracked file in the way"
check "untracked file in the way: kept" "$(cat "$P/new.txt")" "mine"
rm -rf "$BASE"

# --- the lock stays held -------------------------------------------------------
BASE="$(mktemp -d)"; new_ticket_pair "$BASE"; P="$BASE/primary"
set_state "$P" TK-1 started
advance_remote "$BASE/remote.git"
: > "$P/.git/concertino-ticket-state.lock"
CONCERTINO_TICKET_LOCK_WAIT_SEC=1 expect_diverged "lock held"
has "lock held: names the lock" "concertino-ticket-state.lock" "$ERR"
[ -e "$P/.git/concertino-ticket-state.lock" ] && ok "lock held: not stolen" || bad "lock held: not stolen" "removed"
rm -rf "$BASE"

# ===========================================================================
# CON-273 — a lease whose auditor the run log records as returned is set aside.
# ===========================================================================

echo "cleanup.sh (CON-273: returned auditor)"

T0=1767225600000 # hold_lease's ts (2026-01-01T00:00:00Z) in ms

start_ev()  { printf '{"t":%s,"kind":"%s","agent":"auditor"}' "$((T0 + $1))" "${2:-agent.spawn}"; }
return_ev() { # $1=ms after the lease $2=agent_id ("" omits it) $3=outcome
  printf '{"t":%s,"kind":"agent.return","agent":"auditor",%s"outcome":"%s"}' \
    "$((T0 + $1))" "${2:+\"agent_id\":\"$2\",}" "${3:-finished}"
}

BASE="$(mktemp -d)"; new_pair "$BASE"; P="$(cd "$BASE/primary" && pwd -P)"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
WT="$P/.concertino/wt-returned"
new_worktree "$P" "bug/x/TICK-2730" "$WT"
squash_merge_into_main "$P" "bug/x/TICK-2730"
hold_lease "$P" TICK-2730 "$WT"
LOG="$P/.concertino/runs/TICK-2730/events.jsonl"
LEASE="$P/.concertino/runs/TICK-2730/locks/auditor.lease"

still_blocks() { # $1=label, then the log's lines (none: no log)
  local label="$1"; shift
  rm -f "$LOG"
  [ "$#" -eq 0 ] || printf '%s\n' "$@" > "$LOG"
  run_cleanup "$P" "$WT" "$OUT" "$ERR" TICK-2730
  [ "$?" -ne 0 ] && ok "$label: refuses" || bad "$label: refuses" "got exit 0"
  has "$label: names the held lease" "auditor lease held" "$ERR"
  check "$label: worktree and lease kept" "$([ -d "$WT" ] && [ -f "$LEASE" ] && echo kept || echo gone)" "kept"
}

still_blocks "no log"
still_blocks "unparseable line" "$(start_ev -100)" "$(return_ev 5000 a1)" '{"t":'
still_blocks "line that is not an object" "$(start_ev -100)" "$(return_ev 5000 a1)" '[]'
still_blocks "no start" "$(return_ev 5000 a1)"
still_blocks "no return" "$(start_ev -100)"
still_blocks "return before the lease" "$(start_ev -9000)" "$(return_ev -5000 a1)"
still_blocks "return in the lease's second" "$(start_ev -100)" "$(return_ev 999 a1)"
still_blocks "outcome=empty" "$(start_ev -100)" "$(return_ev 5000 a1 empty)"
still_blocks "outcome=error" "$(start_ev -100)" "$(return_ev 5000 a1 error)"
still_blocks "started again, no new return" \
  "$(start_ev -100)" "$(return_ev 5000 a1)" "$(start_ev 6000)"
still_blocks "resumed, no new return" \
  "$(start_ev -100)" "$(return_ev 5000 a1)" "$(start_ev 6000 agent.resume)"
still_blocks "started again, late duplicate of the earlier return" \
  "$(start_ev -100)" "$(return_ev 5000 a1)" "$(start_ev 6000)" "$(return_ev 7000 a1)"
still_blocks "earlier auditor ends after the second start" \
  "$(start_ev -100)" "$(start_ev 6000)" "$(return_ev 7000 a1)"
still_blocks "earlier auditor empty, ends after the second start" \
  "$(start_ev -100)" "$(return_ev 5000 "" empty)" "$(start_ev 6000)" "$(return_ev 7000 a1)"
still_blocks "two starts, one return without an id" \
  "$(start_ev -100)" "$(return_ev 5000 a1)" "$(start_ev 6000)" "$(return_ev 7000 "")"
still_blocks "start marker with no agent field" \
  "$(start_ev -100)" "$(return_ev 5000 a1)" '{"t":1767225606000,"kind":"agent.spawn"}'

# Two leases on one worktree: the returned one goes, the other still blocks.
hold_lease "$P" TICK-2731 "$WT"
printf '%s\n' "$(start_ev -100)" "$(return_ev 5000 a1)" > "$LOG"
run_cleanup "$P" "$WT" "$OUT" "$ERR" TICK-2730
[ "$?" -ne 0 ] && ok "two leases: refuses" || bad "two leases: refuses" "got exit 0"
has "two leases: names the one still held" "auditor lease held: $P/.concertino/runs/TICK-2731/" "$ERR"
check "two leases: worktree kept" "$([ -d "$WT" ] && echo kept || echo gone)" "kept"
check "two leases: returned lease removed" "$([ -e "$LEASE" ] && echo present || echo absent)" "absent"
rm -f "$P/.concertino/runs/TICK-2731/locks/auditor.lease"

# Started again and returned under a new agent id.
hold_lease "$P" TICK-2730 "$WT"
printf '%s\n' "$(start_ev -9000)" "$(return_ev -5000 a1)" "$(start_ev -100)" "$(return_ev 5000 a2)" > "$LOG"
run_cleanup "$P" "$WT" "$OUT" "$ERR" TICK-2730
check "second auditor returned: exits 0" "$?" "0"
check "second auditor returned: worktree is gone" "$([ -e "$WT" ] && echo present || echo absent)" "absent"
rm -rf "$BASE"

# The log as emit-event.sh writes it, with the return recorded twice.
BASE="$(mktemp -d)"; new_pair "$BASE"; P="$(cd "$BASE/primary" && pwd -P)"
OUT="$BASE/out.txt"; ERR="$BASE/err.txt"
WT="$P/.concertino/wt-returned"
new_worktree "$P" "bug/x/TICK-2732" "$WT"
squash_merge_into_main "$P" "bug/x/TICK-2732"
hold_lease "$P" TICK-2732 "$WT"
LEASE="$P/.concertino/runs/TICK-2732/locks/auditor.lease"
( cd "$P" && bash "$EMIT" agent.spawn ticket=TICK-2732 role=orchestrator agent=auditor \
  && bash "$EMIT" agent.return ticket=TICK-2732 role=script agent=auditor agent_id=a1 outcome=finished \
  && bash "$EMIT" agent.return ticket=TICK-2732 role=orchestrator agent=auditor agent_id=a1 outcome=finished )
run_cleanup "$P" "$WT" "$OUT" "$ERR" TICK-2732
check "returned auditor: exits 0" "$?" "0"
has "returned auditor: says it set the lease aside" "set aside auditor lease $LEASE" "$ERR"
has "returned auditor: says why" "records the auditor as returned after the lease was taken" "$ERR"
check "returned auditor: worktree is gone" "$([ -e "$WT" ] && echo present || echo absent)" "absent"
check "returned auditor: lease is gone" "$([ -e "$LEASE" ] && echo present || echo absent)" "absent"
rm -rf "$BASE"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
