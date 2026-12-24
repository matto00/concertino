#!/usr/bin/env bash
# CON-234: run-gate.sh records one gate.result per configured gate, `sync`
# writes the gates.json it reads, and the rendered executor and evaluator roles
# of every harness call it.
# Run: bash test/scripts/run-gate.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_ROLE CONCERTINO_PROJECT
unset -v $(compgen -v GIT_) 2>/dev/null || true

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

echo "run-gate.test.sh (CON-234)"

# project <dir> <gates-json>: a git repo synced from a NON-default config path.
# The default-path config beside it names other commands, which must not run.
project() {
  local p="$1"
  mkdir -p "$p"
  git -C "$p" init -q -b main
  git -C "$p" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m init
  node -e '
    const fs = require("fs");
    const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    delete c["$schema"];
    c.harnesses = ["claude-code", "codex", "opencode"];
    c.gates = JSON.parse(process.argv[2]);
    fs.writeFileSync(process.argv[3], JSON.stringify(c, null, 2) + "\n");
    c.gates = c.gates.map((g) => ({ ...g, command: "echo decoy; exit 99" }));
    fs.writeFileSync(process.argv[4], JSON.stringify(c, null, 2) + "\n");
  ' "$ROOT/config/examples/generic.json" "$2" "$p/alt.config.json" "$p/concertino.config.json"
  node "$ROOT/bin/concertino" sync --out="$p" --config="$p/alt.config.json" >"$p/.sync.log" 2>&1 \
    || { bad "sync of $p" "$(cat "$p/.sync.log")"; exit 1; }
}

# field <project> <ticket> <gate> <field>: from the LAST gate.result of that gate.
field() {
  node -e '
    const [file, gate, key] = process.argv.slice(1);
    const events = require("fs").readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l))
      .filter((e) => e.kind === "gate.result" && e.gate === gate);
    const e = events[events.length - 1];
    console.log(!e ? "<none>" : e[key] === undefined ? "<absent>" : String(e[key]));
  ' "$1/.concertino/runs/$2/events.jsonl" "$3" "$4" 2>/dev/null || echo "<no log>"
}
events() { al_grep_count "$1/.concertino/runs/$2/events.jsonl" -F -e '"gate.result"'; }

GATES='[
 {"name":"pass","when":"always","command":"echo out-line; echo err-line >&2"},
 {"name":"fail","when":"always","command":"echo before; echo \"TypeError: boom ghp_$(printf \"a%.0s\" $(seq 36))\"; echo after; exit 7"},
 {"name":"long","when":"always","command":"printf \"FAIL %0600d\\n\" 0; exit 1"},
 {"name":"plain","when":"always","command":"echo first; echo last-words; echo; exit 3"},
 {"name":"silent","when":"always","command":"exit 4"},
 {"name":"bg","when":"always","command":"(sleep 3; : > bg-finished) & echo started"}
]'
P="$(mktemp -d)/proj"
project "$P" "$GATES"
RUN="$P/scripts/concertino/run-gate.sh"

# --- pass --------------------------------------------------------------------
SCRATCH="$(mktemp -d)"
OUT="$(cd "$P" && TMPDIR="$SCRATCH" CONCERTINO_ROLE=evaluator "$RUN" T-1 pass 2>&1)"; RC=$?
check "pass: exit status" "$RC" "0"
assert_str_has "pass: stdout reaches the caller" "out-line" "$OUT"
assert_str_has "pass: stderr reaches the caller" "err-line" "$OUT"
check "pass: status" "$(field "$P" T-1 pass status)" "pass"
assert_str_matches "pass: duration_ms is a number" '^[0-9]+$' "$(field "$P" T-1 pass duration_ms)"
check "pass: no first_error" "$(field "$P" T-1 pass first_error)" "<absent>"
check "pass: the caller's role is kept" "$(field "$P" T-1 pass role)" "evaluator"
check "pass: exactly one event" "$(events "$P" T-1)" "1"
check "pass: no temporary file left" "$(ls -A "$SCRATCH" | wc -l | tr -d ' ')" "0"

# --- fail --------------------------------------------------------------------
SCRATCH="$(mktemp -d)"
OUT="$(cd "$P" && TMPDIR="$SCRATCH" "$RUN" T-1 fail 2>&1)"; RC=$?
check "fail: exit status is the command's" "$RC" "7"
assert_str_has "fail: output reaches the caller" "after" "$OUT"
check "fail: status" "$(field "$P" T-1 fail status)" "fail"
check "fail: role defaults to script" "$(field "$P" T-1 fail role)" "script"
check "fail: first_error is the error line, redacted" "$(field "$P" T-1 fail first_error)" "TypeError: boom [REDACTED:github-token]"
check "fail: no temporary file left" "$(ls -A "$SCRATCH" | wc -l | tr -d ' ')" "0"

(cd "$P" && "$RUN" T-1 long >/dev/null 2>&1)
FE="$(field "$P" T-1 long first_error)"
check "long: first_error is cut to 300 characters" "${#FE}" "300"
(cd "$P" && "$RUN" T-1 plain >/dev/null 2>&1)
check "plain: else the last non-empty line" "$(field "$P" T-1 plain first_error)" "last-words"
(cd "$P" && "$RUN" T-1 silent >/dev/null 2>&1)
check "silent: else exit <n>" "$(field "$P" T-1 silent first_error)" "exit 4"

OUT="$(cd "$P" && "$RUN" T-1 bg 2>&1)"; RC=$?
check "bg: a process the gate leaves behind does not hold the script" "$RC/$([ -e "$P/bg-finished" ] && echo waited || echo returned)" "0/returned"

# --- nothing run -------------------------------------------------------------
BEFORE="$(events "$P" T-1)"
OUT="$(cd "$P" && "$RUN" T-1 nope 2>&1)"; RC=$?
check "unknown id: exit 2" "$RC" "2"
assert_str_has "unknown id: says so" "no gate with id 'nope'" "$OUT"
assert_str_lacks "unknown id: ran nothing" "decoy" "$OUT"
OUT="$(cd "$P" && "$RUN" T-1 'echo pwned' 2>&1)"; RC=$?
check "a command as the id is not run" "$RC/$(al_grep_count_str "$OUT" -x -e pwned)" "2/0"
(cd "$P" && "$RUN" T-1 >/dev/null 2>&1); check "missing gate id: exit 2" "$?" "2"
check "nothing run records nothing" "$(events "$P" T-1)" "$BEFORE"

# --- emit failure never decides the gate --------------------------------------
OUT="$(cd "$P" && "$RUN" not-a-ticket pass 2>&1)"; RC=$?
check "emit failure: a passing gate still exits 0" "$RC" "0"
assert_str_has "emit failure: reported" "was not recorded" "$OUT"
(cd "$P" && "$RUN" not-a-ticket fail >/dev/null 2>&1); check "emit failure: a failing gate keeps its status" "$?" "7"

# --- worktrees ----------------------------------------------------------------
# A plain worktree, as the evaluator's clean one: no scripts/concertino in it.
CLEAN="$(mktemp -d)/clean"
git -C "$P" worktree add -q --detach "$CLEAN" HEAD
check "clean worktree has no scripts/concertino" "$([ -e "$CLEAN/scripts/concertino" ] && echo yes || echo no)" "no"
printf '%s\n' "here" > "$CLEAN/marker-file"
OUT="$(cd "$CLEAN" && "$RUN" T-2 pass 2>&1)"; RC=$?
check "clean worktree: run by absolute path" "$RC/$(field "$P" T-2 pass status)" "0/pass"

# The rendered call itself, taken from the evaluator role, run in that worktree.
CALL="$(grep -F "run-gate.sh" "$P/.claude/agents/concertino-evaluator.md" | grep -F "'pass'" | sed 's/^  - `//; s/` (runs .*//')"
assert_str_has "rendered call was found" "run-gate.sh" "$CALL"
(cd "$CLEAN" && WORKTREE_PATH="$P" TICKET_ID=T-3 bash -c "$CALL" >/dev/null 2>&1); RC=$?
check "rendered call runs the gate from a clean worktree" "$RC/$(field "$P" T-3 pass status)" "0/pass"

# A lane worktree holding its own, stale, copy: the main checkout's list wins.
LANE="$(mktemp -d)/lane"
git -C "$P" worktree add -q --detach "$LANE" HEAD
mkdir -p "$LANE/scripts"; cp -r "$P/scripts/concertino" "$LANE/scripts/concertino"
printf '{"gates":[{"id":"pass","command":"exit 55"}]}\n' > "$LANE/scripts/concertino/gates.json"
(cd "$LANE" && scripts/concertino/run-gate.sh T-4 pass >/dev/null 2>&1); check "worktree copy: the main checkout's list is read" "$?" "0"
mv "$P/scripts/concertino/gates.json" "$P/gates.json.moved"
(cd "$LANE" && scripts/concertino/run-gate.sh T-4 pass >/dev/null 2>&1); check "no list in the main checkout: the one beside the script" "$?" "55"
OUT="$(cd "$P" && "$RUN" T-4 pass 2>&1)"; RC=$?
check "no list at all: exit 2" "$RC" "2"
assert_str_has "no list at all: says so" "no gate list" "$OUT"
printf 'not json\n' > "$P/scripts/concertino/gates.json"
OUT="$(cd "$P" && "$RUN" T-4 pass 2>&1)"; RC=$?
check "unreadable list: exit 2" "$RC" "2"
assert_str_has "unreadable list: says so" "cannot read the gate list" "$OUT"

# --- gates that share a name ----------------------------------------------------
D="$(mktemp -d)/dup"
project "$D" '[{"name":"test","when":"always","command":"echo one; exit 1"},{"name":"test","when":"always","command":"echo two"}]'
(cd "$D" && scripts/concertino/run-gate.sh T-5 test >/dev/null 2>&1)
(cd "$D" && scripts/concertino/run-gate.sh T-5 test-2 >/dev/null 2>&1)
check "two test gates: the fail keeps its own id" "$(field "$D" T-5 test status)/$(field "$D" T-5 test first_error)" "fail/one"
check "two test gates: the second runs its own command" "$(field "$D" T-5 test-2 status)" "pass"

C="$(mktemp -d)/collide"
project "$C" '[{"name":"test","when":"always","command":"echo A"},{"name":"test","when":"src/**","command":"echo B"},{"name":"test-2","when":"always","command":"echo C"}]'
for pair in test:A test-3:B test-2:C; do
  OUT="$(cd "$C" && scripts/concertino/run-gate.sh T-6 "${pair%:*}" 2>&1)"
  check "collision: ${pair%:*} runs ${pair#*:}" "$(al_grep_count_str "$OUT" -x -e "${pair#*:}")" "1"
done

# --- the rendered roles, every harness ------------------------------------------
for role in executor evaluator; do
  for f in ".claude/agents/concertino-$role.md" ".codex/roles/concertino-$role.md" ".opencode/agents/concertino-$role.md"; do
    for id in test test-3 test-2; do
      assert_has "$f calls $id" "\"\$WORKTREE_PATH/scripts/concertino/run-gate.sh\" \"\$TICKET_ID\" '$id'" "$C/$f"
    done
    check "$f has one call per gate" "$(al_grep_count "$C/$f" -F -e 'run-gate.sh" "$TICKET_ID"')" "3"
    check "$f lists no bare command" "$(al_grep_count "$C/$f" -x -e '  - `echo [ABC]`')" "0"
  done
done

echo
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
