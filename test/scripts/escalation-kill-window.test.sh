#!/usr/bin/env bash
# CON-309: a killed `emit-event.sh escalation --await` closes exactly the
# question it raised. A kill before the raise line is in the log writes
# nothing; a kill from then on writes one escalation.timeout (or, once the call
# polls and an answer is stored, records that answer); an answer already in the
# log is never followed by a timeout.
#
# No result here depends on a sleep. The script is stopped at chosen commands:
#   - "held" cases: a `node`/`awk` wrapper on PATH holds one child process of
#     the script until the test releases it, so a signal lands in a window the
#     test controls (the window of the bug).
#   - "sweep" cases: a DEBUG trap (BASH_ENV, only in the script's own process)
#     sends the signal to the script before a chosen source line. The set of
#     lines is recorded from a real run, never hard-coded.
# Every wait is bounded and fails loudly when it runs out.
#
# The script under test is $EMIT_SCRIPT (default: core/scripts/emit-event.sh),
# so a mutated copy can be run through the same checks.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
cleanup() { local p; for p in $(jobs -p); do kill -KILL "$p" 2>/dev/null; done; con181_cleanup_scratch; }
trap cleanup EXIT
set -m

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
EMIT_SCRIPT="${EMIT_SCRIPT:-$ROOT/core/scripts/emit-event.sh}"
BIN="$ROOT/bin/concertino"
REAL_NODE="$(command -v node)"
REAL_AWK="$(command -v awk)"
PASS=0; FAIL=0; TN=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

BIG="$(node -e 'process.stdout.write("q".repeat(5000))')"
SUBS='[{"question":"a?","options":["y","n"]},{"question":"b?","options":["y","n"]}]'
SUBANS='{"complete":true,"subAnswers":["y","n"]}'

# --- the files the held cases and the sweeps use (written once) ------------
TOOLS="$(mktemp -d)"
mkdir -p "$TOOLS/bin"
cat > "$TOOLS/hold.js" <<'EOF'
// Preloaded into a node child of the script under test. Holds ONE call (the
// first one after the arming condition) until $HOLD_DIR/release exists.
const fs = require('fs');
const d = process.env.HOLD_DIR;
if (d && process.env.HOLD_NODE === '1') {
  let armed = fs.existsSync(d + '/armed');
  if (!armed && process.env.HOLD_LOG) {
    try { armed = fs.readFileSync(process.env.HOLD_LOG, 'utf8').split('"kind":"escalation.raised"').length - 1 >= Number(process.env.HOLD_RAISES || 1); } catch { armed = false; }
  }
  let mine = false;
  if (armed) {
    let k = 0;
    for (k = 1; k < 100; k++) { try { fs.mkdirSync(d + '/n' + k); break; } catch { /* taken */ } }
    mine = k === Number(process.env.HOLD_NTH || 1);
  }
  if (mine) {
    fs.writeFileSync(d + '/reached.tmp', String(process.pid));
    fs.renameSync(d + '/reached.tmp', d + '/reached');
    const sab = new Int32Array(new SharedArrayBuffer(4));
    for (let i = 0; i < 3000 && !fs.existsSync(d + '/release'); i++) Atomics.wait(sab, 0, 0, 10);
  }
}
EOF
cat > "$TOOLS/bin/node" <<EOF
#!/bin/bash
exec "$REAL_NODE" --require "$TOOLS/hold.js" "\$@"
EOF
cat > "$TOOLS/bin/awk" <<EOF
#!/bin/bash
if [ "\${HOLD_AWK:-}" = 1 ] && [ -e "\$HOLD_DIR/armed" ] && mkdir "\$HOLD_DIR/n1" 2>/dev/null; then
  printf awk > "\$HOLD_DIR/reached.tmp" && mv "\$HOLD_DIR/reached.tmp" "\$HOLD_DIR/reached"
  i=0; while [ ! -e "\$HOLD_DIR/release" ] && [ \$i -lt 1500 ]; do sleep 0.02; i=\$((i+1)); done
  : > "\$HOLD_DIR/survived"
fi
exec "$REAL_AWK" "\$@"
EOF
chmod +x "$TOOLS/bin/node" "$TOOLS/bin/awk"
cat > "$TOOLS/debug.sh" <<'EOF'
# BASH_ENV file: a DEBUG trap in the script's own process only.
case "$0" in */emit-event.sh) ;; *) return 0 ;; esac
set -T
__sw_armed=0
__sw_dbg() {
  [ "$BASHPID" = "$$" ] || return 0
  local l="$1" i=0
  if [ "$__sw_armed" = 0 ]; then
    [ "$l" = "$SW_START" ] || return 0
    __sw_armed=1
    : > "$SW_DIR/armed"
    if [ "${SW_PAUSE:-0}" = 1 ]; then
      : > "$SW_DIR/paused"
      while [ ! -e "$SW_DIR/go" ] && [ "$i" -lt 1500 ]; do sleep 0.02; i=$((i+1)); done
    fi
  fi
  if [ "$__sw_armed" = 1 ]; then
    if [ -n "${SW_STOP:-}" ] && [ "$l" = "$SW_STOP" ]; then
      __sw_armed=2; : > "$SW_DIR/stop"; return 0
    fi
    if [ "$SW_MODE" = record ]; then
      echo "$l" >> "$SW_DIR/lines"
    elif [ "$l" = "$SW_LINE" ]; then
      __sw_armed=2; : > "$SW_DIR/fired"; kill -s "$SW_SIG" $$
    fi
  fi
}
trap '__sw_dbg "$LINENO"' DEBUG
EOF

# --- anchors in the script under test --------------------------------------
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
# No match is empty; a failed search is the library's token, never empty.
anchor() {
  local m; m="$(al_grep_out "$EMIT_SCRIPT" -n -E -e "$1")" || { printf '%s\n' "$m"; return 2; }
  printf '%s' "$m" | head -1 | cut -d: -f1
}
A_ID="$(anchor '^ESCALATION_ID="\$\{TICKET\}-')"
# CON-320: the leftover answer is moved aside and recorded inside append_raise
A_WRITE="$(anchor '^  set_stale_answer_aside$')"
A_ASIDE="$(anchor '^  mv -f "\$ANSWER_FILE" "\$aside"')"
A_RECORD="$(anchor '^  record_discarded_answer "\$line"')"
A_OWN="$(anchor '^read -r OWN_RAISE_N OWN_ID_LOGGED')"
A_AWAIT="$(anchor '^AWAIT_OWN=1$')"
A_LOOP="$(anchor '^while \[ "\$\(date \+%s\)" -lt "\$DEADLINE" \]')"
A_AFTER="$(awk -v s="${A_LOOP:-0}" 'NR>s && /^done$/ {f=1; next} f && NR>s && !/^[[:space:]]*(#|$)/ {print NR; exit}' "$EMIT_SCRIPT")"
A_TRAP="$(anchor '^ *trap on_kill TERM INT')"
A_WER="$(anchor '^if ! write_escalation_raised; then')"
APPEND_LINES=" $(grep -n -F '>> "$LOG"' "$EMIT_SCRIPT" | cut -d: -f1 | tr '\n' ' ')"
echo "emit-event.sh --await: a kill closes exactly the question it raised (CON-309)"
for a in A_ID A_WRITE A_ASIDE A_RECORD A_OWN A_AWAIT A_LOOP A_AFTER A_TRAP A_WER; do
  [ -n "${!a}" ] && [ "${!a}" -gt 0 ] || { bad "anchor $a is found in $EMIT_SCRIPT" "empty"; echo "  $PASS passed, $FAIL failed"; exit 1; }
done
A_POLL=$((A_LOOP + 1)) # only after every anchor is known to be a number
A_SLEEP=$((A_POLL + 3))
check "anchor: the poll loop ends with its sleep" "$(sed -n "${A_SLEEP}p" "$EMIT_SCRIPT" | tr -d ' ')" "sleep1"
check "anchor: the poll step is the try_resolve call" "$(sed -n "${A_POLL}p" "$EMIT_SCRIPT" | tr -d ' ')" "iftry_resolve;then"

# --- fixtures and helpers --------------------------------------------------
new_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q
  git -C "$d" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
  mkdir -p "$d/scripts/concertino/lib" "$d/sw"
  cp "$EMIT_SCRIPT" "$d/scripts/concertino/emit-event.sh"
  cp "$ROOT/core/scripts/lib/now-ms.sh" "$ROOT/core/scripts/lib/auditor-lease.sh" "$d/scripts/concertino/lib/"
  printf '%s' "$d"
}
WENV=()
start_waiter() { # <repo> <ticket> <single|big|sub>  (env from WENV, TMO)
  local repo="$1" t="$2" qk="$3" args=()
  case "$qk" in
    single) args=(question=hello options=a,b) ;;
    big)    args=(question="$BIG" options=a,b) ;;
    sub)    args=(question=multi options=a,b "sub_questions=$SUBS") ;;
  esac
  ( cd "$repo" && exec env "${WENV[@]}" CONCERTINO_ESCALATION_TIMEOUT_MIN="${TMO:-60}" \
      "$repo/scripts/concertino/emit-event.sh" escalation --await ticket="$t" role=orchestrator "${args[@]}" ) \
    > "$repo/out.txt" 2> "$repo/err.txt" &
  WPID=$!
}
# wait_file <path> [steps of 0.02 s, default 1500]: bounded; 1 when it ran out
wait_file() { local i; for (( i = 0; i < ${2:-1500}; i++ )); do [ -e "$1" ] && return 0; sleep 0.02; done; return 1; }
# wait_gone <pid> [steps]: bounded; sets RC from the exit status; 1 when it ran out
wait_gone() {
  local i
  for (( i = 0; i < ${2:-1500}; i++ )); do
    if ! kill -0 "$1" 2>/dev/null; then wait "$1" 2>/dev/null; RC=$?; return 0; fi
    sleep 0.02
  done
  kill -KILL "$1" 2>/dev/null; wait "$1" 2>/dev/null; RC=124; return 1
}
# "Nothing written yet" is only believed for a path under the current $REPO.
count() { al_or_absent "${REPO:-}" "$1" 0 al_grep_count "$1" -e "\"kind\":\"$2\""; }
_tally_present() { echo "$(count "$1" escalation.raised)/$(count "$1" escalation.timeout)/$(count "$1" escalation.answered)"; }
tally() { al_or_absent "${REPO:-}" "$1" "0/0/0" _tally_present "$1"; } # <log> -> "raised/timeout/answered"
valid_lines() { # every log line is a complete JSON object line
  al_or_absent "${REPO:-}" "$1" ok al_run node -e '
    const ls = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean);
    let bad = 0; for (const l of ls) { try { JSON.parse(l); } catch { bad++; } }
    process.stdout.write(bad === 0 ? "ok" : bad + " bad lines");' "$1"
}
ids_of() {
  local m; m="$(al_grep_out "$1" -e '"kind":"escalation.raised"')" || { printf '%s\n' "$m"; return 2; }
  printf '%s\n' "$m" | sed -n 's/.*"escalation_id":"\([^"]*\)".*/\1/p' | head -1
}
store_single() { node -e '
  const s = require(process.argv[1]); const r = s.writeAnswer(process.argv[2], process.argv[3], "stored-answer");
  if (!r.ok) process.exit(1);' "$ROOT/lib/ui/store.js" "$1" "$2"; }
store_sub() { printf '%s' "$SUBANS" > "$1/.concertino/runs/$2/answer.json"; }

# An earlier oversized question (its raise line carries no id) of the same ticket, already closed by its timeout.
prior_big() { # <repo> <ticket>
  ( cd "$1" && CONCERTINO_ESCALATION_TIMEOUT_MIN=0 "$1/scripts/concertino/emit-event.sh" escalation --await ticket="$2" role=orchestrator question="$BIG" options=a,b ) >/dev/null 2>&1
}
# a later raise without an id on the same ticket, closed by its own id-less timeout
later_big() { # <repo> <ticket>
  ( cd "$1" && "$1/scripts/concertino/emit-event.sh" escalation --raise-only ticket="$2" role=orchestrator question="$BIG" options=a,b ) >/dev/null 2>&1
  ( cd "$1" && "$1/scripts/concertino/emit-event.sh" escalation.timeout ticket="$2" role=orchestrator ) >/dev/null 2>&1
}

# run_fire <tag> <qkind> <sig> <start> <line> <action> [stop]
#   action: none | store | storesub | cli | leftover
# Starts a waiter whose DEBUG trap sends <sig> to it before source line <line>
# (armed from <start>), waits for the end, and sets R/T/A, RC, LOG, REPO, FIRED.
run_fire() {
  local tag="$1" qk="$2" sig="$3" start="$4" line="$5" action="$6" stop="${7:-}"
  REPO="$(new_repo)"; T="W-$((++TN))"; LOG="$REPO/.concertino/runs/$T/events.jsonl"
  local pause=0
  case "$action" in store|storesub|cli|later) pause=1 ;; esac
  [ -z "${PRIOR:-}" ] || prior_big "$REPO" "$T"
  [ "$action" = leftover ] && { mkdir -p "$REPO/.concertino/runs/$T"; printf '{"answer":"stale"}' > "$REPO/.concertino/runs/$T/answer.json"; }
  WENV=(BASH_ENV="$TOOLS/debug.sh" SW_DIR="$REPO/sw" SW_MODE=fire SW_START="$start" SW_LINE="$line" SW_SIG="$sig" SW_PAUSE="$pause" SW_STOP="$stop")
  start_waiter "$REPO" "$T" "$qk"
  if [ "$pause" = 1 ]; then
    wait_file "$REPO/sw/paused" || { bad "$tag: the script reached its poll step" "timed out"; }
    case "$action" in
      store)    store_single "$REPO" "$T" ;;
      storesub) store_sub "$REPO" "$T" ;;
      cli)      node "$BIN" answer "$T" cli-answer --escalation-id "$(ids_of "$LOG")" --out="$REPO" >/dev/null 2>&1 ;;
      later)    later_big "$REPO" "$T" ;;
    esac
    : > "$REPO/sw/go"
  fi
  # the end: the process is gone, or it ran on to the stop line without the signal
  local i; FIRED=no; RC=""
  for (( i = 0; i < 1500; i++ )); do
    kill -0 "$WPID" 2>/dev/null || break
    [ -e "$REPO/sw/stop" ] && break
    sleep 0.02
  done
  [ -e "$REPO/sw/fired" ] && FIRED=yes
  ENDED=yes
  if kill -0 "$WPID" 2>/dev/null; then
    [ -e "$REPO/sw/fired" ] || kill -TERM "$WPID" 2>/dev/null
    # once the signal was sent the script must end by itself, well before its deadline
    wait_gone "$WPID" 750 || { ENDED=no; bad "$tag: the process ends after the signal" "still running after 15 s"; }
  else
    wait "$WPID" 2>/dev/null; RC=$?
  fi
  [ -e "$REPO/sw/fired" ] && FIRED=yes
  R="$(tally "$LOG")"
}

# --- 1. HELD GAP: the signal lands while the first child after the raise runs
held_gap() { # <tag> <qkind> <sig> [prior: an earlier closed oversized question on the ticket] [leftover]
  local tag="$1" qk="$2" sig="$3" prior="${4:-}" left="${5:-}" grp="${6:-}" want="1/1/0" raises=1
  REPO="$(new_repo)"; T="W-$((++TN))"; LOG="$REPO/.concertino/runs/$T/events.jsonl"
  mkdir -p "$REPO/hold"
  [ -z "$prior" ] || { prior_big "$REPO" "$T"; want="2/2/0"; raises=2; check "held gap $tag: the earlier question is closed" "$(tally "$LOG")" "1/1/0"; }
  [ -z "$left" ] || printf '{"answer":"leftover"}' > "$REPO/.concertino/runs/$T/answer.json"
  WENV=(PATH="$TOOLS/bin:$PATH" HOLD_DIR="$REPO/hold" HOLD_NODE=1 HOLD_LOG="$LOG" HOLD_RAISES="$raises")
  start_waiter "$REPO" "$T" "$qk"
  if wait_file "$REPO/hold/reached" 1500; then
    if [ -n "$grp" ]; then kill -s "$sig" -- "-$WPID" 2>/dev/null; else kill -s "$sig" "$WPID" 2>/dev/null; fi
    : > "$REPO/hold/release"
    wait_gone "$WPID" 1500 || bad "held gap $tag: the process ends" "still running after 30 s"
  else
    bad "held gap $tag: a child after the raise was held" "timed out"; kill -TERM "$WPID" 2>/dev/null; : > "$REPO/hold/release"; wait_gone "$WPID"
  fi
  R="$(tally "$LOG")"
  check "held gap $tag: one raise, one timeout, no answer (per question)" "$R" "$want"
  check "held gap $tag: the last event is the timeout of this question" "$(tail -1 "$LOG" | grep -c '"kind":"escalation.timeout"')" "1"
  check "held gap $tag: exit status 1" "$RC" "1"
  check "held gap $tag: every log line is complete JSON" "$(valid_lines "$LOG")" "ok"
  if [ "$qk" = big ]; then
    check "held gap $tag: the timeout carries no id (the raise had none)" "$(grep '"kind":"escalation.timeout"' "$LOG" | grep -c escalation_id)" "0"
  else
    check "held gap $tag: the timeout carries the id of the raise" "$(grep '"kind":"escalation.timeout"' "$LOG" | grep -c "\"escalation_id\":\"$(ids_of "$LOG")\"")" "1"
  fi
  rm -rf "$REPO"
}
held_gap single single TERM
held_gap int    single INT
held_gap big    big    TERM
held_gap sub    sub    TERM
# CON-309 cycle 2: the closing event of an EARLIER question without an id is not this question's
held_gap prior-script big TERM prior
held_gap prior-left  big TERM prior leftover
held_gap prior-group big TERM prior "" group
held_gap prior-gint  big INT  prior "" group

# --- 2. SWEEP: a signal before every line the script reaches ---------------
# record <tag> <qkind> <start> <stop> <action>: the distinct lines of a real run
record_lines() {
  local tag="$1" qk="$2" start="$3" stop="$4" pause="$5" action="$6"
  REPO="$(new_repo)"; T="W-$((++TN))"; LOG="$REPO/.concertino/runs/$T/events.jsonl"
  WENV=(BASH_ENV="$TOOLS/debug.sh" SW_DIR="$REPO/sw" SW_MODE=record SW_START="$start" SW_STOP="$stop" SW_PAUSE="$pause")
  start_waiter "$REPO" "$T" "$qk"
  if [ "$pause" = 1 ]; then
    wait_file "$REPO/sw/paused" || bad "record $tag: the script reached its poll step" "timed out"
    case "$action" in
      store)    store_single "$REPO" "$T" ;;
      storesub) store_sub "$REPO" "$T" ;;
    esac
    : > "$REPO/sw/go"
  fi
  local i
  for (( i = 0; i < 1500; i++ )); do
    kill -0 "$WPID" 2>/dev/null || break
    [ -e "$REPO/sw/stop" ] && break
    sleep 0.02
  done
  kill -TERM "$WPID" 2>/dev/null; wait_gone "$WPID" 1500
  # distinct lines in the order of their first execution
  LINES_REC="$(awk '!seen[$0]++' "$REPO/sw/lines" 2>/dev/null | tr '\n' ' ')"
  rm -rf "$REPO"
}
sweep() { # <tag> <qkind> <sig> <start> <stop> <action> <expected tally> <expected rc>
  local tag="$1" qk="$2" sig="$3" start="$4" stop="$5" action="$6" want="$7" wrc="$8" pause=0 n=0 fails="" l
  SW_ZERO=0; SW_ONE=0
  case "$action" in store|storesub) pause=1 ;; esac
  record_lines "$tag" "$qk" "$start" "$stop" "$pause" "$action"
  [ -n "$LINES_REC" ] || { bad "sweep $tag: the recording run is not empty" "no line recorded"; return; }
  case " $LINES_REC " in
    *" $start "*) ok "sweep $tag: the recording holds the start line" ;;
    *) bad "sweep $tag: the recording holds the start line" "missing $start" ;;
  esac
  # single-question sweep: by execution order, points before the raise is being written (from the
  # move-aside of a leftover answer to the append, a signal is held until the line is in) leave
  # nothing (exit 1 once the handler is installed); from there on, one raise and one timeout
  local ordered=0 idx=0 idx_app=999999 idx_trap=999999
  [ "$start" = "$A_ID" ] && ordered=1
  for l in $LINES_REC; do
    idx=$((idx+1))
    case "$APPEND_LINES$A_WRITE " in *" $l "*) [ "$idx_app" -eq 999999 ] && idx_app=$idx ;; esac
    [ "$l" = "$A_TRAP" ] && [ "$idx_trap" -eq 999999 ] && idx_trap=$idx
  done
  [ "$ordered" -eq 0 ] || [ "$idx_app" -ne 999999 ] || bad "sweep $tag: the recording holds the append of the raise line" "no append line was executed"
  idx=0
  for l in $LINES_REC; do
    idx=$((idx+1)); n=$((n+1))
    run_fire "$tag-$l" "$qk" "$sig" "$start" "$l" "$action" "$stop"
    local want_here="$want"
    local why="" rc_here="$wrc"
    if [ "$ordered" -eq 1 ] && [ "$idx" -lt "$idx_app" ]; then
      want_here="0/0/0"; rc_here=""
      [ "$idx" -gt "$idx_trap" ] && rc_here=1      # the handler is installed: it ends the call with 1
      [ -z "$rc_here" ] || [ "$RC" = "$rc_here" ] || why="rc $RC (want $rc_here);"
      [ "$idx" -gt "$idx_trap" ] && SW_ZERO=$((SW_ZERO+1))
    elif [ "$ordered" -eq 1 ]; then SW_ONE=$((SW_ONE+1)); fi
    [ "$FIRED" = yes ] || why="signal not sent;"
    [ "$ENDED" = yes ] || why="$why did not end;"
    [ "$R" = "$want_here" ] || why="$why tally $R (want $want_here);"
    if [ "$want_here" = "0/0/0" ] && [ -s "$LOG" ]; then why="$why log is not empty;"; fi
    [ "$(valid_lines "$LOG")" = ok ] || why="$why torn line;"
    if [ "$want_here" != "0/0/0" ] && [ -n "$rc_here" ] && [ "$RC" != "$rc_here" ]; then why="$why rc $RC (want $rc_here);"; fi
    if [ "$action" = store ] && [ "$want_here" = "1/0/1" ] && [ "$(cat "$REPO/out.txt")" != "stored-answer" ]; then why="$why answer not printed;"; fi
    [ -z "$why" ] || fails="$fails\n         line $l: $why"
    rm -rf "$REPO"
  done
  if [ -z "$fails" ]; then ok "sweep $tag: $n points, every one as expected ($want)"
  else bad "sweep $tag: $n points" "$(printf '%b' "$fails")"; fi
}
SECONDS=0
sweep single-term single TERM "$A_ID" "$A_LOOP" none "1/1/0" 1
echo "  (sweep of the single question took ${SECONDS}s)"
check "sweep single-term: it had points with the handler installed and before the append, and points from the append on" "$([ "$SW_ZERO" -ge 1 ] && [ "$SW_ONE" -ge 1 ] && echo both || echo "before=$SW_ZERO after=$SW_ONE")" "both"
SECONDS=0
sweep stored-term single TERM "$A_POLL" "" store "1/0/1" 0
echo "  (sweep of the stored answer took ${SECONDS}s)"

# --- 3. chosen points: other kinds of question, INT, a leftover answer -----
points() { # <tag> <qkind> <sig>
  local tag="$1" qk="$2" sig="$3" line want
  for line in "$A_ID" "$A_WER" "$A_ASIDE" "$A_RECORD" "$A_OWN" "$A_AWAIT" "$A_POLL"; do
    run_fire "$tag-$line" "$qk" "$sig" "$A_ID" "$line" none "$A_SLEEP"
    want="1/1/0"; { [ "$line" = "$A_ID" ] || [ "$line" = "$A_WER" ]; } && want="0/0/0"
    check "$tag at line $line: tally" "$R" "$want"
    # the handler is installed when the call reaches the write: a kill before it ends the call with 1
    [ "$line" = "$A_WER" ] && [ "$A_TRAP" -lt "$A_WER" ] && check "$tag at line $line: exit status 1" "$RC" "1"
    [ "$FIRED" = yes ] || bad "$tag at line $line: the signal was sent" "not sent"
    [ "$want" = "0/0/0" ] && check "$tag at line $line: no event at all" "$([ -s "$LOG" ] && echo some || echo none)" "none"
    check "$tag at line $line: every log line is complete JSON" "$(valid_lines "$LOG")" "ok"
    rm -rf "$REPO"
  done
}
points int single INT
points big big TERM
points sub sub TERM

for line in "$A_WRITE" "$A_ASIDE" "$A_RECORD" "$A_OWN" "$A_AWAIT" "$A_POLL"; do
  run_fire "left-$line" single TERM "$A_ID" "$line" leftover "$A_SLEEP"
  check "leftover answer, kill at line $line: the signal was sent" "$FIRED" "yes"
  check "leftover answer, kill at line $line: raised once, timed out once, never answered" "$R" "1/1/0"
  check "leftover answer, kill at line $line: its content was not printed" "$(grep -c stale "$REPO/out.txt")" "0"
  check "leftover answer, kill at line $line: recorded as discarded, not left behind" "$(count "$LOG" escalation.answer_discarded):$(ls "$REPO/.concertino/runs/$T" | grep -c answer)" "1:0"
  rm -rf "$REPO"
done

run_fire sub-stored sub TERM "$A_POLL" "$A_POLL" storesub
check "sub-questions, complete answer stored, kill at the first poll: answered once, no timeout" "$R" "1/0/1"
check "sub-questions, complete answer stored: exit 0" "$RC" "0"
check "sub-questions, complete answer stored: both answers printed, one per line" "$(tr '\n' ' ' < "$REPO/out.txt")" "y n "
rm -rf "$REPO"
run_fire int-stored single INT "$A_POLL" "$A_POLL" store
check "INT with an answer stored, at the first poll: answered once, no timeout" "$R" "1/0/1"
check "INT with an answer stored: exit 0 and the answer printed" "$RC:$(cat "$REPO/out.txt")" "0:stored-answer"
rm -rf "$REPO"

# --- 4. an answer recorded by `concertino answer`, then a kill -------------
run_fire cli single TERM "$A_POLL" "$A_POLL" cli
check "answer recorded before the kill: the signal was sent" "$FIRED" "yes"
check "answer recorded before the kill: no timeout" "$(count "$LOG" escalation.timeout)" "0"
check "answer recorded before the kill: raised once, answered at least once" "$(count "$LOG" escalation.raised)/$([ "$(count "$LOG" escalation.answered)" -ge 1 ] && echo yes)" "1/yes"
rm -rf "$REPO"

# --- 4b. an earlier question without an id is already closed (CON-309 cycle 2) -
for line in "$A_ASIDE" "$A_RECORD" "$A_OWN" "$A_AWAIT" "$A_POLL"; do
  PRIOR=1 run_fire "prior-$line" big TERM "$A_ID" "$line" none "$A_SLEEP"
  check "an earlier closed oversized question, kill at line $line: the signal was sent" "$FIRED" "yes"
  check "an earlier closed oversized question, kill at line $line: both questions end in a timeout" "$R" "2/2/0"
  check "an earlier closed oversized question, kill at line $line: exit 1" "$RC" "1"
  rm -rf "$REPO"
done
# a later raise without an id exists (and is closed): the earlier call still gets its own timeout
run_fire later big TERM "$A_POLL" "$A_POLL" later
check "a later oversized raise exists: the signal was sent" "$FIRED" "yes"
check "a later oversized raise exists: this question still gets its timeout" "$R" "2/2/0"
check "a later oversized raise exists: the last event is a timeout and the log is complete" "$(tail -1 "$LOG" | grep -c '"kind":"escalation.timeout"')/$(valid_lines "$LOG")" "1/ok"
rm -rf "$REPO"

# --- 5. held child of the handler: two signals ------------------------------
# held_handler <tag> <action: cli|store|storesub> <hold: awk|node|any: the first child of either kind>
#              <second: pid|group|group2> <want tally> [nth node call to hold]
held_handler() {
  local tag="$1" action="$2" hold="$3" second="$4" want="$5" nth="${6:-1}"
  REPO="$(new_repo)"; T="W-$((++TN))"; LOG="$REPO/.concertino/runs/$T/events.jsonl"
  mkdir -p "$REPO/hold"
  local ha=0 hn=0; [ "$hold" = awk ] || [ "$hold" = any ] && ha=1; [ "$hold" = node ] || [ "$hold" = any ] && hn=1
  WENV=(PATH="$TOOLS/bin:$PATH" BASH_ENV="$TOOLS/debug.sh" SW_DIR="$REPO/hold" SW_MODE=fire SW_START="$A_POLL" SW_LINE="$A_POLL" SW_SIG=TERM SW_PAUSE=1 HOLD_DIR="$REPO/hold" HOLD_AWK="$ha" HOLD_NODE="$hn" HOLD_NTH="$nth")
  start_waiter "$REPO" "$T" "$([ "$action" = storesub ] && echo sub || echo single)"
  wait_file "$REPO/hold/paused" || bad "held handler $tag: the script reached its poll step" "timed out"
  case "$action" in
    cli)   node "$BIN" answer "$T" cli-answer --escalation-id "$(ids_of "$LOG")" --out="$REPO" >/dev/null 2>&1 ;;
    store) store_single "$REPO" "$T" ;;
    storesub) store_sub "$REPO" "$T" ;;
  esac
  : > "$REPO/hold/go"
  local child=""
  if wait_file "$REPO/hold/reached" 1500; then
    child="$(cat "$REPO/hold/reached")"   # the file is renamed into place, so it is complete
    case "$second" in
      pid)    kill -TERM "$WPID"; kill -INT "$WPID" ;;
      group)  kill -TERM -- "-$WPID" ;;
      group2) kill -TERM -- "-$WPID"; kill -INT -- "-$WPID" ;;
    esac
  else
    bad "held handler $tag: a child of the handler was held" "timed out"
  fi
  : > "$REPO/hold/release"
  wait_gone "$WPID" 1500 || bad "held handler $tag: the process ends" "still running after 30 s"
  R="$(tally "$LOG")"
  check "held handler $tag: tally" "$R" "$want"
  check "held handler $tag: no event is a torn line" "$(valid_lines "$LOG")" "ok"
  if [ "$second" != pid ] && [[ "$child" =~ ^[0-9]+$ ]]; then
    check "held handler $tag: the signal really killed the held node" "$([ -d "/proc/$child" ] && echo alive || echo dead)" "dead"
  fi
  [ "$action" = store ] && check "held handler $tag: exit 0 and the answer printed" "$RC:$(cat "$REPO/out.txt")" "0:stored-answer"
  if [ "$action" = storesub ]; then
    # the node that prints the answers died: the answer is in the log once, and the call must not report success
    check "held handler $tag: the failed print is not reported as success (exit 1, nothing printed)" "$RC:$(cat "$REPO/out.txt")" "1:"
  fi
  if [ "$(cat "$REPO/hold/reached" 2>/dev/null)" = awk ] && [ "$second" != pid ]; then
    check "held handler $tag: the held check survived the signal to its group" "$([ -e "$REPO/hold/survived" ] && echo survived || echo killed)" "survived"
  fi
  rm -rf "$REPO"
}
held_handler cli-pid   cli   any  pid    "1/0/1"
held_handler cli-group cli   any  group  "1/0/1"
held_handler cli-awk2  cli   any  group2 "1/0/1"
held_handler store-group store node group  "1/0/1"
held_handler store-group2 store node group2 "1/0/1"
held_handler store-pid store node pid    "1/0/1"
held_handler sub-print storesub node group "1/0/1" 3

# two signals to the script, no answer: still exactly one timeout
REPO="$(new_repo)"; T="W-$((++TN))"; LOG="$REPO/.concertino/runs/$T/events.jsonl"; mkdir -p "$REPO/hold"
WENV=(PATH="$TOOLS/bin:$PATH" BASH_ENV="$TOOLS/debug.sh" SW_DIR="$REPO/hold" SW_MODE=fire SW_START="$A_ID" SW_LINE="$A_OWN" SW_SIG=TERM SW_PAUSE=0 HOLD_DIR="$REPO/hold" HOLD_AWK=1 HOLD_NODE=0)
start_waiter "$REPO" "$T" single
if wait_file "$REPO/hold/reached" 1500; then kill -TERM "$WPID"; kill -INT "$WPID"; kill -TERM "$WPID"; else bad "two signals: the handler's check was held" "timed out"; fi
: > "$REPO/hold/release"
wait_gone "$WPID" 1500 || bad "two signals: the process ends" "still running"
check "two signals while the first is handled: one timeout" "$(tally "$LOG")" "1/1/0"
rm -rf "$REPO"

# --- 6. the deadline with an answer already in the log ---------------------
REPO="$(new_repo)"; T=D-1; LOG="$REPO/.concertino/runs/$T/events.jsonl"
WENV=(BASH_ENV="$TOOLS/debug.sh" SW_DIR="$REPO/sw" SW_MODE=fire SW_START="$A_AFTER" SW_LINE=0 SW_SIG=TERM SW_PAUSE=1)
TMO=0 start_waiter "$REPO" "$T" single
wait_file "$REPO/sw/paused" || bad "deadline: the script reached the deadline path" "timed out"
node "$BIN" answer "$T" late --escalation-id "$(ids_of "$LOG")" --out="$REPO" >/dev/null 2>&1
: > "$REPO/sw/go"
wait_gone "$WPID" 1500 || bad "deadline: the process ends" "still running"
check "deadline reached with the answer already in the log: no timeout" "$(count "$LOG" escalation.timeout)" "0"
check "deadline reached with the answer already in the log: exit 1" "$RC" "1"
rm -rf "$REPO"
REPO="$(new_repo)"; T=D-2; LOG="$REPO/.concertino/runs/$T/events.jsonl"
WENV=()
TMO=0 start_waiter "$REPO" "$T" single
wait_gone "$WPID" 1500 || bad "deadline without an answer: the process ends" "still running"
check "deadline without an answer: one timeout" "$(tally "$LOG")" "1/1/0"
rm -rf "$REPO"

# --- 7. the paths that must keep their behaviour ---------------------------
REPO="$(new_repo)"; T=P-1; LOG="$REPO/.concertino/runs/$T/events.jsonl"
( cd "$REPO" && "$REPO/scripts/concertino/emit-event.sh" escalation --raise-only ticket=$T role=orchestrator question=q options=a,b ) >/dev/null 2>&1
check "--raise-only writes the raise and no timeout" "$(tally "$LOG")" "1/0/0"
( cd "$REPO" && "$REPO/scripts/concertino/emit-event.sh" escalation --wait-only max_wait_sec=1 ticket=$T ) >/dev/null 2>&1
check "--wait-only that runs out of its own budget exits 2" "$?" "2"
check "--wait-only writes nothing" "$(tally "$LOG")" "1/0/0"
rm -rf "$REPO"

rm -rf "$TOOLS"
echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
