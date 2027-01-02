#!/usr/bin/env bash
# CON-242: a gate marked fullRun runs only while run-gate.sh holds one of
# fullRunLimit slots, shared by every worktree of the repository.
# Stand-in commands in scratch repositories only. Every wait is bounded.
# Run: bash test/scripts/full-run-limit.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_ROLE CONCERTINO_PROJECT
unset -v $(compgen -v GIT_) 2>/dev/null || true

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

echo "full-run-limit.test.sh (CON-242)"

S="$(mktemp -d)"
export TRACE="$S/trace" GO="$S/go"
mkdir -p "$GO"
LEFT_PID=""
# Lets every stand-in end, and stops only what this file started.
finish() {
  local n
  for n in A B C D E; do : > "$GO/$n"; done
  [ -z "$LEFT_PID" ] || kill "$LEFT_PID" 2>/dev/null
  wait 2>/dev/null
  con181_cleanup_scratch
}
trap finish EXIT

# The stand-in: records its start and end, and ends when the test says so.
cat > "$S/standin.sh" <<'EOF'
echo "start $LANE" >> "$TRACE"
for _ in $(seq 600); do [ -e "$GO/$LANE" ] && break; sleep 0.1; done
echo "end $LANE" >> "$TRACE"
EOF

P="$S/proj"
mkdir -p "$P"
git -C "$P" init -q -b main
node -e '
  const fs = require("fs");
  const [from, to, standin, left] = process.argv.slice(1);
  const c = JSON.parse(fs.readFileSync(from, "utf8"));
  delete c["$schema"];
  c.fullRunLimit = 1;
  const run = `bash "${standin}"`;
  c.gates = [
    { name: "full", when: "always", command: run, fullRun: true },
    { name: "other", when: "always", command: "echo other-ran", fullRun: true },
    { name: "plain", when: "always", command: "echo plain-ran" },
    { name: "leaves", when: "always", command: `sleep 60 & echo $! > "${left}"`, fullRun: true },
  ];
  fs.writeFileSync(to, JSON.stringify(c, null, 2) + "\n");
' "$ROOT/config/examples/generic.json" "$P/concertino.config.json" "$S/standin.sh" "$S/left.pid"
node "$ROOT/bin/concertino" sync --out="$P" >"$S/sync.log" 2>&1 || { bad "sync" "$(cat "$S/sync.log")"; exit 1; }
printf '.concertino/\n' >> "$P/.gitignore"
commit() { git -C "$1" add -A && git -C "$1" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m "$2"; }
commit "$P" init || { bad "commit" "could not commit the scratch project"; exit 1; }
LIST="$P/scripts/concertino/gates.json"
LOCK="$P/.concertino/locks/full-run.1.lock"

# set_limit <json value>
set_limit() {
  node -e '
    const fs = require("fs");
    const [file, value] = process.argv.slice(1);
    const lines = fs.readFileSync(file, "utf8").split("\n");
    const at = lines.findIndex((l) => l.startsWith("{"));
    const list = JSON.parse(lines.slice(at).join("\n"));
    list.fullRunLimit = JSON.parse(value);
    fs.writeFileSync(file, lines.slice(0, at).concat(JSON.stringify(list)).join("\n"));
  ' "$LIST" "$1"
}
check "sync writes the limit and the marks" "$(node -e '
  const t = require("fs").readFileSync(process.argv[1], "utf8");
  const l = JSON.parse(t.slice(t.indexOf("\n{") + 1));
  console.log(l.fullRunLimit + " " + l.gates.filter((g) => g.fullRun).map((g) => g.id).join(","));
' "$LIST")" "1 full,other,leaves"

# start <lane> <checkout> <ticket> <gate> [run-gate flags]: in the background.
# $S/<lane>.pid is run-gate.sh itself; .out its output; .rc its exit status.
start() {
  local lane="$1" dir="$2" ticket="$3" gate="$4"
  shift 4
  rm -f "$GO/$lane" "$S/$lane.rc" "$S/$lane.pid"
  (
    cd "$dir" || exit 1
    LANE="$lane" timeout 90 bash -c 'echo $$ > "$0"; exec "$@"' "$S/$lane.pid" \
      "$P/scripts/concertino/run-gate.sh" "$@" "$ticket" "$gate" >"$S/$lane.out" 2>&1
    echo $? > "$S/$lane.rc"
  ) &
}
# within <command...>: true once it succeeds, false after 30 s.
within() {
  local i
  for i in $(seq 300); do "$@" && return 0; sleep 0.1; done
  return 1
}
started()  { grep -q -x "start $1" "$TRACE" 2>/dev/null; }
said()     { grep -q -F -e "$2" "$S/$1.out" 2>/dev/null; }
ended()    { [ -s "$S/$1.rc" ]; }
release()  { : > "$GO/$1"; within ended "$1"; }
rc()       { cat "$S/$1.rc" 2>/dev/null || echo none; }
trace()    { tr '\n' ',' < "$TRACE" 2>/dev/null; }
results()  { al_grep_count "$P/.concertino/runs/$1/events.jsonl" -F -e '"gate.result"'; }
result_commit() {
  node -e '
    const e = require("fs").readFileSync(process.argv[1], "utf8").trim().split("\n")
      .map((l) => JSON.parse(l)).filter((x) => x.kind === "gate.result").pop();
    console.log(e ? e.commit : "<none>");
  ' "$P/.concertino/runs/$1/events.jsonl"
}
WAITING="waiting for a full-run slot"

LANE_DIR="$S/lane"
git -C "$P" worktree add -q --detach "$LANE_DIR" HEAD

# --- a holder that has not written its line yet ---------------------------------
# The stub holds the holder between its lock and its line for half a second.
mkdir "$S/slow"
cat > "$S/slow/date" <<EOF
#!/bin/sh
case "\$*" in *+%Y-%m-%dT*) : > "$S/locked"; sleep 0.5 ;; esac
PATH="$PATH" exec date "\$@"
EOF
chmod +x "$S/slow/date"
: > "$TRACE"
OLD_PATH="$PATH"; PATH="$S/slow:$PATH"
start A "$P" T-1 full --fresh
PATH="$OLD_PATH"
within test -e "$S/locked"
start B "$LANE_DIR" T-2 full --fresh
within said B "$WAITING"
assert_has "a holder just taking the slot is still named" "Held by: ticket=T-1 gate=full" "$S/B.out"
release A; within started B; release B

# --- the same moment, two worktrees, limit 1 ---------------------------------
: > "$TRACE"
start A "$P" T-1 full --fresh
start B "$LANE_DIR" T-2 full --fresh
one_started() { started A || started B; }
within one_started
if started A; then FIRST=A; SECOND=B; FIRST_T=T-1; else FIRST=B; SECOND=A; FIRST_T=T-2; fi
within said "$SECOND" "$WAITING"
check "limit 1: one command runs, the other has not started" "$(trace)" "start $FIRST,"
check "waiting: says nothing has run" "$(al_grep_count "$S/$SECOND.out" -F -e 'nothing has run yet')" "1"
assert_has "waiting: names the holder" "Held by: ticket=$FIRST_T gate=full pid=$(cat "$S/$FIRST.pid") since=" "$S/$SECOND.out"
release "$FIRST"
within started "$SECOND"
check "limit 1: the second starts after the first ended" "$(trace)" "start $FIRST,end $FIRST,start $SECOND,"
assert_has "after a wait: says the slot is taken" "run-gate: slot taken, running now" "$S/$SECOND.out"
release "$SECOND"
check "both pass" "$(rc A)/$(rc B)" "0/0"
check "the lock file holds one line, the last holder's" "$(wc -l < "$LOCK" | tr -d ' ')" "1"

# --- limit 2 -----------------------------------------------------------------
set_limit 2
: > "$TRACE"
start A "$P" T-1 full --fresh
within started A
start B "$LANE_DIR" T-2 full --fresh
within started B
start C "$P" T-3 full --fresh
within said C "$WAITING"
check "limit 2: two run, the third waits" "$(trace)" "start A,start B,"
assert_has "limit 2: both holders are named" "ticket=T-1 gate=full" "$S/C.out"
assert_has "limit 2: both holders are named (second)" "ticket=T-2 gate=full" "$S/C.out"
release A
within started C
check "limit 2: the third starts when one ends" "$(trace)" "start A,start B,end A,start C,"
release B; release C
check "limit 2: all pass" "$(rc A)/$(rc B)/$(rc C)" "0/0/0"

set_limit '"many"'
: > "$TRACE"
start A "$P" T-1 full --fresh
within started A
start B "$P" T-2 full --fresh
within said B "(limit 1)"
check "a limit that is not a number reads as 1" "$(trace)" "start A,"
release A; within started B; release B
set_limit 1
commit "$P" limit # a changed tracked file would leave no key to reuse by

# --- what never waits ----------------------------------------------------------
run_start() { (cd "$P" && "$P/scripts/concertino/emit-event.sh" run.start "ticket=$1" speed=default >/dev/null) || bad "run.start" "$1"; }
run_start T-9; run_start T-11
(cd "$P" && "$P/scripts/concertino/run-gate.sh" T-9 other >/dev/null 2>&1)
: > "$TRACE"
start A "$P" T-1 full --fresh
within started A
OUT="$(cd "$P" && timeout 30 "$P/scripts/concertino/run-gate.sh" T-4 plain 2>&1)"; RC=$?
check "unmarked gate: runs while the slot is held" "$RC/$(al_grep_count_str "$OUT" -x -e plain-ran)" "0/1"
assert_str_lacks "unmarked gate: does not wait" "$WAITING" "$OUT"
OUT="$(cd "$P" && timeout 30 "$P/scripts/concertino/run-gate.sh" T-9 other 2>&1)"; RC=$?
check "reused pass: answered while the slot is held" "$RC/$(al_grep_count_str "$OUT" -e '^REUSED other')" "0/1"
assert_str_lacks "reused pass: does not wait" "$WAITING" "$OUT"

# --- told to stop while waiting ------------------------------------------------
start B "$P" T-5 full --fresh
within said B "$WAITING"
kill -TERM "$(cat "$S/B.pid")"
within ended B
check "TERM while waiting: it ends, not as a pass" "$([ "$(rc B)" != 0 ] && [ "$(rc B)" != none ] && echo stopped)" "stopped"
check "TERM while waiting: the command never started" "$(trace)" "start A,"
check "TERM while waiting: no gate.result" "$([ -e "$P/.concertino/runs/T-5/events.jsonl" ] && results T-5 || echo 0)" "0"

# --- the holder is killed -------------------------------------------------------
start B "$P" T-6 full --fresh
within said B "$WAITING"
kill -KILL "$(cat "$S/A.pid")"
within started B
check "SIGKILL of the holder: the waiter takes the slot" "$(trace)" "start A,start B,"
: > "$GO/A"
release B
check "SIGKILL of the holder: the waiter passes" "$(rc B)" "0"

# --- a process the gate leaves behind -------------------------------------------
(cd "$P" && timeout 30 "$P/scripts/concertino/run-gate.sh" --fresh T-7 leaves >/dev/null 2>&1); RC=$?
LEFT_PID="$(cat "$S/left.pid")"
check "leftover: the gate passed and left a process" "$RC/$(kill -0 "$LEFT_PID" 2>/dev/null && echo alive)" "0/alive"
OUT="$(cd "$P" && timeout 30 "$P/scripts/concertino/run-gate.sh" --fresh T-8 other 2>&1)"; RC=$?
check "leftover: the slot is free" "$RC/$(al_grep_count_str "$OUT" -F -e "$WAITING")" "0/0"
kill "$LEFT_PID" 2>/dev/null; LEFT_PID=""

# --- the code changes during the wait --------------------------------------------
: > "$TRACE"
start A "$P" T-1 full --fresh
within started A
start B "$LANE_DIR" T-10 full
within said B "$WAITING"
BEFORE="$(git -C "$LANE_DIR" rev-parse HEAD)"
echo change > "$LANE_DIR/during-the-wait.txt"
commit "$LANE_DIR" during
AFTER="$(git -C "$LANE_DIR" rev-parse HEAD)"
release A
within started B
release B
check "commit during the wait: HEAD moved" "$([ "$BEFORE" != "$AFTER" ] && echo moved)" "moved"
check "commit during the wait: gate.result names the new commit" "$(result_commit T-10)" "$AFTER"

# --- a pass that appears during the wait ------------------------------------------
: > "$TRACE"
start A "$P" T-11 full
within started A
start B "$P" T-11 full
within said B "$WAITING"
release A
within ended B
check "pass recorded during the wait: reused, not run again" "$(rc B)/$(al_grep_count "$S/B.out" -e '^REUSED full')/$(trace)" "0/1/start A,end A,"

# --- the lock cannot be used ------------------------------------------------------
: > "$TRACE"
rm -f "$LOCK"; mkdir "$LOCK"
: > "$GO/C"
OUT="$(cd "$P" && LANE=C timeout 30 "$P/scripts/concertino/run-gate.sh" --fresh T-12 full 2>&1)"; RC=$?
check "lock cannot be opened: exit 2" "$RC" "2"
assert_str_has "lock cannot be opened: nothing run" "nothing run: cannot open the slot lock" "$OUT"
check "lock cannot be opened: the command never started" "$(trace)" ""
check "lock cannot be opened: no gate.result" "$([ -e "$P/.concertino/runs/T-12/events.jsonl" ] && results T-12 || echo 0)" "0"
rmdir "$LOCK"

mkdir "$S/stub"
printf '#!/bin/sh\nexit 2\n' > "$S/stub/perl"; chmod +x "$S/stub/perl"
OUT="$(cd "$P" && LANE=C PATH="$S/stub:$PATH" timeout 30 "$P/scripts/concertino/run-gate.sh" --fresh T-12 full 2>&1)"; RC=$?
check "flock fails: exit 2" "$RC" "2"
assert_str_has "flock fails: nothing run" "nothing run: cannot lock" "$OUT"
check "flock fails: the command never started" "$(trace)" ""
(cd "$P" && LANE=C timeout 30 "$P/scripts/concertino/run-gate.sh" --fresh T-12 full >/dev/null 2>&1)
check "control: the same call runs once the lock works" "$?/$(trace)" "0/start C,end C,"

echo
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
