#!/usr/bin/env bash
# CON-264: run-gate.sh reuses a stored pass only when nothing it can see could
# have changed the result, spot-checks a gate it chooses itself, and reports the
# run's gate executions. Every "not reused" case is preceded by a reuse on the
# same ticket (the control), so it cannot pass because reuse never works.
# Run: bash test/scripts/gate-reuse.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_ROLE CONCERTINO_PROJECT
# Adds a field to every event; CI has none, so no run here has one either.
unset CLAUDE_CODE_SESSION_ID
unset -v $(compgen -v GIT_) $(compgen -e | grep SHARD) MY_VAR 2>/dev/null || true

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

echo "gate-reuse.test.sh (CON-264)"

# Outside every fixture repo: what a gate does is steered from here, so the code
# under test does not change.
export CTL="$(mktemp -d)"

sgit() { git -C "$P" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null "$@"; }

# write_list <reuse-json|none>
write_list() {
  node -e '
    const fs = require("fs");
    const [file, reuse] = process.argv.slice(1);
    const gate = (id, command, extra) => Object.assign({ id, name: id, when: "always", command }, extra);
    const count = (id, body) => "echo " + id + " >> \"$CTL/ran\"; " + body;
    const gates = [
      gate("unit", count("unit", "echo unit-output; [ ! -e \"$CTL/fail\" ]")),
      gate("42", count("42", "echo forty-two")),
      gate("opted", count("opted", "echo opted"), { reuse: false }),
      gate("leaves", count("leaves", "if [ -e \"$CTL/leave\" ]; then : > leftover; exit 1; fi")),
      gate("sig", count("sig", "if [ -e \"$CTL/int\" ]; then kill -TERM $PPID; exit 1; fi; echo sig")),
      gate("writes", count("writes", "echo more >> src/a.txt")),
      // Told to stop, and exits 0 all the same.
      gate("graceful", count("graceful", "if [ -e \"$CTL/int\" ]; then kill -TERM $PPID; echo stopping-early; exit 0; fi; echo whole-run")),
      // The same, signalled as a whole process group. It signals only when the
      // script leads its own group, so it can never reach the test.
      gate("group", count("group", "trap \"exit 0\" INT TERM; if [ -e \"$CTL/group\" ] && [ \"$(ps -o pgid= $$ | tr -d \" \")\" = \"$PPID\" ]; then kill -$(cat \"$CTL/group\") 0; sleep 1; fi; echo group-done")),
      // Token-shaped strings, one in the command and one only in the output.
      gate("leak", count("leak", ": AIza" + "b".repeat(35) + "; echo sk-ant-$(printf \"a%.0s\" $(seq 30))")),
      gate("long", count("long", "[ ! -e \"$CTL/fail\" ] # " + "é".repeat(3000))),
    ];
    const list = { gates };
    if (reuse !== "none") list.reuse = JSON.parse(reuse);
    fs.writeFileSync(file, JSON.stringify(list));
  ' "$P/scripts/concertino/gates.json" "$1"
}
REUSE='{"enabled":true,"ignorePaths":["openspec/changes"],"env":["MY_*"],"maxAgeHours":24}'

# project <dir>: a repo with the core scripts in place of a render.
project() {
  P="$1"
  mkdir -p "$P/scripts/concertino" "$P/src" "$P/openspec/changes/x"
  cp -r "$ROOT/core/scripts/." "$P/scripts/concertino/"
  chmod +x "$P"/scripts/concertino/*.sh
  printf '/.concertino/\n/scripts/\n' > "$P/.gitignore"
  echo one > "$P/src/a.txt"
  echo plan > "$P/openspec/changes/x/plan.md"
  git -C "$P" init -q -b main
  sgit add -A && sgit commit -qm init
  write_list "$REUSE"
  RUN="$P/scripts/concertino/run-gate.sh"
  DIR="$P"
}

N=0
# ticket [speed|none]: a new run, so no case sees another's records.
ticket() {
  N=$((N+1)); T="T-$N"
  rm -f "$CTL/fail" "$CTL/leave" "$CTL/int" "$CTL/group" "$CTL/ran"
  [ "${1:-default}" = none ] && return 0
  start "${1:-default}"
}
start() { (cd "$P" && "$P/scripts/concertino/emit-event.sh" run.start "ticket=$T" "speed=$1" >/dev/null) || bad "run.start" "$T"; }

call() { OUT="$(cd "$DIR" && "$RUN" "$@" 2>"$CTL/err")"; RC=$?; ERR="$(cat "$CTL/err")"; }
ran() { al_grep_count "$CTL/ran" -x -e "$1"; }
runs_of() { [ -e "$CTL/ran" ] && ran "$1" || echo 0; }
# gate <id>: run it and say what happened: "ran" or "reused", plus the status.
gate() {
  local before after how
  before="$(runs_of "$1")"
  call "$T" "$1"
  after="$(runs_of "$1")"
  if [ "$after" = "$before" ]; then how=reused; case "$OUT" in "REUSED $1: "*) ;; *) how=nothing ;; esac
  else how=ran; fi
  WHAT="$how/$RC"
}
expect() { gate "$2"; check "$1" "$WHAT" "$3"; }
# primed <id>: a recorded pass that is being reused.
primed() {
  gate "$1"
  gate "$1"
  [ "$WHAT" = reused/0 ] || bad "control: $1 is reused on $T" "$WHAT: $ERR"
}

events() { echo "$P/.concertino/runs/$T/events.jsonl"; }
# field <kind> <gate> <field>: from the LAST such event.
field() {
  node -e '
    const [file, kind, gate, key] = process.argv.slice(1);
    const all = require("fs").readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l))
      .filter((e) => e.kind === kind && (e.truncated || String(e.gate) === gate));
    const e = all[all.length - 1];
    console.log(!e ? "<none>" : e[key] === undefined ? "<absent>" : String(e[key]));
  ' "$(events)" "$1" "$2" "$3"
}
count_kind() { al_grep_count "$(events)" -F -e "\"kind\":\"$1\""; }
# rewrite_events <js over e>: edit every event in place.
rewrite_events() {
  node -e '
    const fs = require("fs");
    const [file, stmt] = process.argv.slice(1);
    const edit = new Function("e", stmt);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").trim().split("\n")
      .map((l) => { const e = JSON.parse(l); edit(e); return JSON.stringify(e); }).join("\n") + "\n");
  ' "$(events)" "$1"
}
last_line() { printf '%s\n' "$1" | tail -n 1; }

project "$(mktemp -d)/proj"

# --- reuse on the same code ---------------------------------------------------
ticket
expect "first call runs" unit ran/0
assert_str_has "first call: says it is reusable" "(reusable on this code)" "$ERR"
LOG="$(field gate.result unit log)"
assert_str_matches "record: key" '^v1:[0-9a-f]{64}$' "$(field gate.result unit key)"
check "record: exit code" "$(field gate.result unit exit_code)" "0"
check "record: commit" "$(field gate.result unit commit)" "$(sgit rev-parse HEAD)"
check "record: worktree" "$(field gate.result unit worktree)" "$P"
assert_str_has "record: command" 'echo unit-output' "$(field gate.result unit command)"
assert_str_has "record: log is in the ticket's gate-logs" "/.concertino/runs/$T/gate-logs/unit-" "$LOG"
check "log: private file and folder" "$(stat -c %a "$LOG")/$(stat -c %a "$(dirname "$LOG")")" "600/700"
assert_has "log: the output" "unit-output" "$LOG"
assert_has "log: the exit status" "exit status: 0" "$LOG"
expect "second call is answered from the record" unit reused/0
assert_str_has "reused: names the log" "log: $LOG" "$OUT"
assert_str_has "reused: shows the log's end" "exit status: 0" "$OUT"
check "reused: one gate.result, one gate.reused" "$(count_kind gate.result)/$(count_kind gate.reused)" "1/1"
check "reused: saved time is the recorded run's" "$(field gate.reused unit saved_ms)" "$(field gate.result unit duration_ms)"
call --fresh "$T" unit
check "--fresh runs although a pass is stored" "$(runs_of unit)/$RC" "2/0"
primed 42
ok "a gate id of 42 is found again"

# --- the code -------------------------------------------------------------------
ticket; primed unit
echo two >> "$P/src/a.txt"
expect "uncommitted change: runs" unit ran/0
check "uncommitted change: recorded without a key" "$(field gate.result unit key)" "<absent>"
assert_str_has "uncommitted change: says why" "uncommitted or untracked changes (src/a.txt)" "$ERR"
sgit commit -qam change
expect "committed change: runs" unit ran/0
expect "committed change: then reused" unit reused/0
: > "$P/src/new.txt"
expect "untracked file: runs" unit ran/0
rm "$P/src/new.txt"
expect "untracked file gone: reused" unit reused/0
for flag in skip-worktree assume-unchanged; do
  sgit update-index "--$flag" src/a.txt
  echo hidden >> "$P/src/a.txt"
  check "$flag: git status shows nothing" "$(sgit status --porcelain)" ""
  expect "$flag: runs" unit ran/0
  assert_str_has "$flag: says why" "skip-worktree or assume-unchanged" "$ERR"
  sgit update-index "--no-$flag" src/a.txt
  sgit checkout -q -- src/a.txt
  expect "$flag cleared: reused" unit reused/0
done
sgit commit -q --amend -m "another message"
expect "amended message: reused" unit reused/0

echo report > "$P/openspec/changes/x/report.md"
expect "uncommitted file in an ignored folder: reused" unit reused/0
sgit add -A && sgit commit -qm report
expect "commit in an ignored folder only: reused" unit reused/0
mkdir -p "$P/openspec/changes-x" && echo n > "$P/openspec/changes-x/n.md"
expect "neighbour with the same prefix, untracked: runs" unit ran/0
sgit add -A && sgit commit -qm neighbour
expect "neighbour with the same prefix, committed: runs" unit ran/0

DIR="$P/src"
primed unit
ok "from a subfolder: its own result is reused"
echo root > "$P/root.txt" && sgit add -A && sgit commit -qm root
expect "from a subfolder: a change elsewhere stops reuse" unit ran/0
DIR="$P"

# --- command and settings -------------------------------------------------------
ticket; primed unit
sed 's/unit-output/unit-output-2/' "$P/scripts/concertino/gates.json" > "$CTL/list" && cp "$CTL/list" "$P/scripts/concertino/gates.json"
expect "changed command: runs" unit ran/0
write_list "$REUSE"

ticket
JEST_SHARD=1 gate unit
JEST_SHARD=1 gate unit
check "with a shard variable: reused with the same value" "$WHAT" "reused/0"
expect "without the shard variable: runs" unit ran/0
ticket; primed unit
MY_VAR=canary-env-value gate unit
check "configured variable: runs" "$WHAT" "ran/0"
JEST_SHARD_KEY=canary-secret-a gate unit
check "a secret-named variable is not part of the key" "$WHAT" "reused/0"
MY_API_TOKEN=canary-secret-b gate unit
check "a configured secret-named variable is not read" "$WHAT" "reused/0"
RECORDS="$(cat "$(events)" "$(dirname "$(events)")"/gate-logs/*)"
assert_str_has "control: the events and logs are searched" "unit-output" "$RECORDS"
assert_str_lacks "no environment value in events or logs" "canary-" "$RECORDS"

write_list '{"enabled":true,"ignorePaths":[],"env":[],"maxAgeHours":24,"versionCommand":"cat \"$CTL/version\""}'
echo 1.0 > "$CTL/version"
ticket; primed unit
echo 2.0 > "$CTL/version"
expect "version output changed: runs" unit ran/0
rm "$CTL/version"
expect "version command fails: runs" unit ran/0
assert_str_has "version command fails: says why" "versionCommand failed" "$ERR"
check "version command fails: no key" "$(field gate.result unit key)" "<absent>"
write_list "$REUSE"

# --- failures -----------------------------------------------------------------------
ticket; : > "$CTL/fail"
expect "failing gate keeps its status" unit ran/1
check "failure: recorded with its key" "$(field gate.result unit status)/$(field gate.result unit key | cut -c1-3)" "fail/v1:"
rm "$CTL/fail"
expect "pass after a failure: runs" unit ran/0
check "pass after a failure: marked" "$(field gate.result unit after_failure)" "true"
assert_str_has "pass after a failure: says so" "has failed on this code" "$ERR"
expect "pass after a failure: not reused" unit ran/0

ticket; : > "$CTL/leave"
expect "failure that leaves files behind" leaves ran/1
check "it left a file" "$([ -e "$P/leftover" ] && echo yes)" "yes"
rm "$CTL/leave" "$P/leftover"
expect "after removing them: runs" leaves ran/0
check "after removing them: marked after_failure" "$(field gate.result leaves after_failure)" "true"
expect "after removing them: not reused" leaves ran/0

ticket; : > "$CTL/fail"
expect "long non-ASCII command: fails" long ran/1
check "long command: the event kept gate, status and key" \
  "$(field gate.result long status)/$(field gate.result long key | cut -c1-3)" "fail/v1:"
BYTES="$(field gate.result long command | wc -c)"
check "long command: cut to the byte limit" "$([ "$BYTES" -le 1201 ] && [ "$BYTES" -gt 1000 ] && echo yes || echo "$BYTES")" "yes"
rm "$CTL/fail"
expect "long command: the failure is found later" long ran/0
check "long command: the pass is marked" "$(field gate.result long after_failure)" "true"

ticket; : > "$CTL/int"
expect "interrupted run fails" sig ran/1
check "interrupted: marked" "$(field gate.result sig interrupted)" "true"
rm "$CTL/int"
expect "after an interrupt: runs" sig ran/0
check "after an interrupt: not after_failure" "$(field gate.result sig after_failure)" "<absent>"
expect "after an interrupt: reused" sig reused/0

# A run told to stop that exits 0 may not have finished.
ticket; : > "$CTL/int"
expect "told to stop, exit 0: status kept" graceful ran/0
check "told to stop: marked, without a key" \
  "$(field gate.result graceful interrupted)/$(field gate.result graceful key)" "true/<absent>"
assert_str_has "told to stop: says why" "not reusable: the run was told to stop" "$ERR"
call --spot-check "$T"
check "told to stop: nothing for a spot check to compare with" "$(last_line "$OUT")" "SPOT-CHECK NONE"
rm "$CTL/int"
expect "after a stopped run: runs" graceful ran/0
expect "after a stopped run: then reused" graceful reused/0

ticket; primed graceful
call --spot-check "$T"
check "control: a whole spot check passes" "$(last_line "$OUT")" "SPOT-CHECK PASS graceful"
: > "$CTL/int"
call --spot-check "$T"
check "stopped spot check: the gate ran and exited 0" "$RC/$(al_grep_count_str "$OUT" -x -e stopping-early)" "0/1"
check "stopped spot check: no SPOT-CHECK line" "$(al_grep_count_str "$OUT" -e '^SPOT-CHECK')" "0"
assert_str_has "stopped spot check: says why" "spot check not done" "$ERR"

if command -v setsid >/dev/null && env --default-signal=INT,TERM true 2>/dev/null; then
  for signal in INT TERM; do
    ticket; echo "$signal" > "$CTL/group"
    OUT="$(cd "$P" && env --default-signal=INT,TERM setsid -w "$RUN" "$T" group 2>&1)"; RC=$?
    check "$signal to the group, exit 0: marked, without a key" \
      "$RC/$(field gate.result group interrupted)/$(field gate.result group key)" "0/true/<absent>"
    rm "$CTL/group"
    expect "$signal to the group: the next call runs" group ran/0
  done
else
  echo "  skip process-group signals (needs setsid and env --default-signal)"
fi

# --- a failure from an earlier start, and a start without a speed -----------------------
ticket; primed unit
start default
gate unit
expect "control: a new start, then reused" unit reused/0
ticket; : > "$CTL/fail"
expect "failure before a new start" unit ran/1
rm "$CTL/fail"
start default
expect "failure before a new start: the pass runs" unit ran/0
expect "failure before the last run.start still blocks reuse" unit ran/0

ticket; primed unit
(cd "$P" && "$P/scripts/concertino/emit-event.sh" run.start "ticket=$T" >/dev/null) || bad "run.start" "$T"
gate unit
expect "run.start without a speed: runs" unit ran/0
assert_str_has "run.start without a speed: says why" "names no speed" "$ERR"

# --- what else is in the key ------------------------------------------------------------
ticket; primed unit
DIR="$P/src"
expect "a pass from the root is not reused from src/" unit ran/0
expect "control: it is reused from src/ afterwards" unit reused/0
DIR="$P"

ticket; primed unit
sgit mv openspec/changes/x/plan.md openspec/changes/x/plan-2.md
expect "control: a rename inside an ignored folder is reused" unit reused/0
sgit mv openspec/changes/x/plan-2.md openspec/changes/x/plan.md
sgit mv src/a.txt openspec/changes/x/a.txt
assert_str_matches "it is a staged rename" '^R ' "$(sgit status --porcelain)"
expect "rename from outside into an ignored folder: runs" unit ran/0
sgit mv openspec/changes/x/a.txt src/a.txt
expect "control: renamed back, reused" unit reused/0

ticket
for pair in "CI a-1 a-2" "NODE_OPTIONS --max-old-space-size=3000 --max-old-space-size=3001"; do
  read -r name first second <<< "$pair"
  export "$name=$first"
  gate unit
  expect "$name: control, reused with the same value" unit reused/0
  export "$name=$second"
  expect "$name changed: runs" unit ran/0
  unset "$name"
done

ticket; primed unit
assert_str_has "control: plain git reads another index differently" "src/a.txt" \
  "$(GIT_INDEX_FILE="$CTL/other-index" git -C "$P" status --porcelain --untracked-files=all)"
GIT_INDEX_FILE="$CTL/other-index" gate unit
check "an inherited GIT_INDEX_FILE does not change the answer" "$WHAT" "reused/0"

# --- redaction --------------------------------------------------------------------------
ticket
OUTPUT_TOKEN="sk-ant-$(printf 'a%.0s' $(seq 30))"
COMMAND_TOKEN="AIza$(printf 'b%.0s' $(seq 35))"
expect "token gate runs" leak ran/0
assert_str_has "control: the live output holds the token" "$OUTPUT_TOKEN" "$OUT"
LOG="$(field gate.result leak log)"
assert_has "log: the output's token is masked" "[REDACTED:anthropic-key]" "$LOG"
assert_has "log: the command's token is masked" "[REDACTED:google-api-key]" "$LOG"
assert_str_lacks "log: no token from the output" "$OUTPUT_TOKEN" "$(cat "$LOG")"
assert_str_lacks "log: no token from the command" "$COMMAND_TOKEN" "$(cat "$LOG")"
assert_str_has "event: the command's token is masked" "[REDACTED:google-api-key]" "$(field gate.result leak command)"
assert_str_lacks "event: no token" "$COMMAND_TOKEN" "$(cat "$(events)")"

# --- a sync between the two reads of the list ---------------------------------------------
# A node shim swaps the list right after the shell has read the command.
mkdir -p "$CTL/bin"
export REAL_NODE="$(command -v node)"
cat > "$CTL/bin/node" <<'EOF'
#!/usr/bin/env bash
"$REAL_NODE" "$@"; rc=$?
if [ "$1" = -e ] && [ -e "$CTL/swap" ]; then
  case "${3:-}" in */gates.json) mv "$CTL/swap" "$3" ;; esac
fi
exit "$rc"
EOF
chmod +x "$CTL/bin/node"
bare_list() { printf '{"gates":[{"id":"bare","command":"echo %s-command"}],"reuse":%s}' "$1" "$REUSE"; }
ticket
bare_list old > "$P/scripts/concertino/gates.json"
bare_list new > "$CTL/swap"
PATH="$CTL/bin:$PATH" call "$T" bare
check "control: the old command ran and the list was swapped" \
  "$(al_grep_count_str "$OUT" -x -e old-command)/$([ -e "$CTL/swap" ] && echo kept || echo swapped)" "1/swapped"
call "$T" bare
check "a sync during the call: the new command is run, not answered by the old pass" \
  "$(al_grep_count_str "$OUT" -x -e new-command)/$(al_grep_count_str "$OUT" -e '^REUSED')" "1/0"
call "$T" bare
assert_str_has "control: the new command's pass is reused" "REUSED bare" "$OUT"
write_list "$REUSE"

# --- the log --------------------------------------------------------------------------
ticket; primed unit
LOG="$(field gate.result unit log)"; echo edited >> "$LOG"
expect "altered log: runs" unit ran/0
assert_str_has "altered log: says why" "does not match its hash" "$ERR"
primed unit
rm "$(field gate.result unit log)"
expect "missing log: runs" unit ran/0
primed unit
LOG="$(field gate.result unit log)"; cp "$LOG" "$CTL/copy.log"; rm "$LOG"; ln -s "$CTL/copy.log" "$LOG"
expect "linked log: runs" unit ran/0
assert_str_has "linked log: says why" "not a regular file" "$ERR"
primed unit
cp "$(field gate.result unit log)" "$CTL/copy.log"
rewrite_events "if (e.log) e.log = '$CTL/copy.log';"
expect "log somewhere else: runs" unit ran/0
assert_str_has "log somewhere else: says why" "not in this ticket" "$ERR"

# --- where the record counts --------------------------------------------------------
ticket; primed unit
WT="$(mktemp -d)/wt"; sgit worktree add -q --detach "$WT" HEAD
DIR="$WT"
expect "other worktree: runs" unit ran/0
assert_str_has "other worktree: says why" "another worktree" "$ERR"
DIR="$P"
sgit worktree remove --force "$WT"

ticket; primed unit
FIRST="$T"
ticket
expect "other ticket: runs" unit ran/0

ticket; primed unit
start default
expect "before the last run.start: runs" unit ran/0

ticket none
gate unit
expect "no run.start: runs" unit ran/0
assert_str_has "no run.start: says why" "no run.start" "$ERR"

ticket; primed unit
rewrite_events "e.t -= 25 * 3600 * 1000;"
expect "older than the limit: runs" unit ran/0
assert_str_has "older than the limit: says why" "too old" "$ERR"

ticket slow
gate unit
expect "slow: every call runs" unit ran/0
assert_str_has "slow: says why" "speed slow" "$ERR"

ticket
gate opted
expect "opted-out gate: runs" opted ran/0
assert_str_has "opted-out gate: says why" "reuse: false" "$ERR"

ticket; primed unit
write_list '{"enabled":false,"ignorePaths":["openspec/changes"],"env":["MY_*"],"maxAgeHours":24}'
expect "reuse switched off: runs" unit ran/0
assert_str_has "reuse switched off: says why" "switched off" "$ERR"
write_list none
expect "old gate list without reuse: runs" unit ran/0
assert_str_has "old gate list: says why" "no reuse settings" "$ERR"
write_list "$REUSE"

ticket
expect "gate that changes the tree: passes" writes ran/0
check "gate that changes the tree: no key" "$(field gate.result writes key)" "<absent>"
assert_str_has "gate that changes the tree: says why" "not reusable: uncommitted" "$ERR"
sgit checkout -q -- src/a.txt
expect "gate that changes the tree: not reused" writes ran/0
sgit checkout -q -- src/a.txt

# --- status ---------------------------------------------------------------------------
ticket
gate unit; gate unit; gate unit
(cd "$P" && "$P/scripts/concertino/emit-event.sh" gate.result "ticket=$T" gate=phase:setup status=pass >/dev/null)
rewrite_events "if (e.kind === 'gate.result' && e.gate === 'unit') e.duration_ms = 4000; if (e.kind === 'gate.reused') e.saved_ms = 4000;"
BEFORE="$(cat "$(events)")"
call --status "$T"
check "status: exit 0" "$RC" "0"
assert_str_has "status: one run, two reuses, time saved" "| unit | 1 | 2 | 0 | 4.0 s | 8.0 s | yes |" "$OUT"
assert_str_has "status: a gate never run" "| 42 | 0 | 0 | 0 |" "$OUT"
assert_str_has "status: runs without reuse" "without reuse: 3 runs" "$OUT"
assert_str_has "status: net time" "net time saved: 8.0 s" "$OUT"
assert_str_lacks "status: other gate results are not counted" "phase:setup" "$OUT"
check "status: writes nothing" "$(cat "$(events)")" "$BEFORE"
T_LOWER="t-$N"
call --status "$T_LOWER"
assert_str_has "status: a lower-case ticket id finds the run" "without reuse: 3 runs" "$OUT"

# --- spot check ----------------------------------------------------------------------
ticket
call --spot-check "$T"
check "nothing recorded: NONE, exit 2" "$(last_line "$OUT")/$RC" "SPOT-CHECK NONE/2"
check "nothing recorded: nothing run" "$([ -e "$CTL/ran" ] && echo ran || echo none)" "none"

ticket slow
gate unit
call --spot-check "$T"
check "slow: SKIPPED, exit 0" "$(last_line "$OUT")/$RC" "SPOT-CHECK SKIPPED/0"
check "slow: nothing run" "$(runs_of unit)" "1"

ticket; primed unit
call --spot-check "$T"
check "spot check: runs the recorded gate" "$(last_line "$OUT")/$RC/$(runs_of unit)" "SPOT-CHECK PASS unit/0/2"
check "spot check: marked in the record" "$(field gate.result unit spot_check)" "true"
assert_str_has "spot check: the gate's output" "unit-output" "$OUT"
call --status "$T"
assert_str_has "spot check: not counted as a run without reuse" "without reuse: 2 runs" "$OUT"
# A gate that itself exits 2 is not the same answer as NONE.
sed 's/\[ ! -e \\"$CTL\/fail\\" \]/if [ -e \\"$CTL\/fail\\" ]; then exit 2; fi/' "$P/scripts/concertino/gates.json" > "$CTL/list"
cp "$CTL/list" "$P/scripts/concertino/gates.json"
assert_has "control: the gate now exits 2" 'exit 2' "$P/scripts/concertino/gates.json"
ticket; primed unit
: > "$CTL/fail"
call --spot-check "$T"
check "contradicted pass: FAIL, the gate's status" "$(last_line "$OUT")/$RC" \
  "SPOT-CHECK FAIL unit contradicts the pass recorded on this code/2"
rm "$CTL/fail"
expect "contradicted pass: not reused again" unit ran/0
write_list "$REUSE"

ticket; primed unit
echo later >> "$P/src/a.txt" && sgit commit -qam later
call --spot-check "$T"
check "code moved on: the recorded gate is still checked" "$(last_line "$OUT")/$RC" "SPOT-CHECK PASS unit/0"
ticket; primed unit
echo later >> "$P/src/a.txt" && sgit commit -qam later-2
: > "$CTL/fail"
call --spot-check "$T"
check "code moved on: a failure is not called a contradiction" "$(last_line "$OUT")" \
  "SPOT-CHECK FAIL unit no reusable pass on this code"

ticket; primed unit
node -e '
  const fs = require("fs");
  const list = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  list.gates = list.gates.filter((g) => g.id !== "unit");
  fs.writeFileSync(process.argv[1], JSON.stringify(list));
' "$P/scripts/concertino/gates.json"
call --spot-check "$T"
check "a gate no longer listed is not a candidate" "$(last_line "$OUT")" "SPOT-CHECK NONE"
write_list "$REUSE"

printf '{"gates":[{"id":"bare","command":"printf no-newline"}],"reuse":%s}' "$REUSE" > "$P/scripts/concertino/gates.json"
ticket
call "$T" bare
call --spot-check "$T"
check "output without a newline: the outcome is on its own line" "$(last_line "$OUT")" "SPOT-CHECK PASS bare"
write_list "$REUSE"

# --- usage ------------------------------------------------------------------------------
for args in "--nope T-1 unit" "--fresh T-1" "--spot-check" "--status T-1 unit"; do
  # shellcheck disable=SC2086
  call $args
  check "usage: '$args' is refused" "$RC" "2"
  assert_str_has "usage: '$args' says how" "usage:" "$ERR"
done

# --- an event too long for its fields ------------------------------------------------------
# The record holds the worktree and the log path, so a repository path of a set
# length puts the event over 4000 bytes whatever TMPDIR is (1200 bytes of
# command + 2 x 1600 is over on its own).
TARGET=1600
DEEP="$(mktemp -d)"
while [ $((TARGET - ${#DEEP})) -gt 210 ]; do DEEP="$DEEP/$(printf 'd%.0s' $(seq 200))"; done
DEEP="$DEEP/$(printf 'd%.0s' $(seq $((TARGET - ${#DEEP} - 1))))"
project "$DEEP"
check "control: the repository path has the set length" "${#P}" "$TARGET"
ticket; : > "$CTL/fail"
expect "over-long event: the gate still fails as itself" long ran/1
assert_str_has "over-long event: the fields were lost once" "written WITHOUT its fields" "$ERR"
check "over-long event: the failure is recorded anyway" \
  "$(field gate.result long status)/$(field gate.result long key | cut -c1-3)/$(field gate.result long log)" "fail/v1:/<absent>"
rm "$CTL/fail"
expect "over-long event: the later pass runs" long ran/0
expect "over-long event: and is not reused" long ran/0

echo
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
