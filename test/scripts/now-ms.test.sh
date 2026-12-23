#!/usr/bin/env bash
# CON-283: the millisecond clock of the procedure scripts.
#
# uutils `date` 0.10.0 (the default on the Ubuntu 26.04 GitHub runner) renders
# `%3N` without the leading zeros of the nanosecond field: .005123456 prints
# 512, not 005. The value still has 13 digits, so nothing noticed, and a gate
# that started in the first 100 ms of a second could report a negative
# duration_ms. This suite reproduces that at a fixed instant with a stub
# `date`, through the real scripts, and checks the shared helper
# core/scripts/lib/now-ms.sh on each `date` flavour.
# Run: bash test/scripts/now-ms.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/fake-server.sh"
trap 'fake_cleanup; con181_cleanup_scratch' EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPTS="$ROOT/core/scripts"
HELPER="$SCRIPTS/lib/now-ms.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
skip() { echo "  skip $1"; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

echo "now-ms"

# --- host line: read from the CI logs of both matrix legs --------------------
# Printed, never asserted: `date -d` is not portable.
echo "  HOST-DATE-PROBE for @1797390220.005123456 (expect 1797390220005 / 1797390220005123456):"
echo "  HOST-DATE-PROBE %s%3N: $(date -d @1797390220.005123456 +%s%3N 2>&1 || true)"
echo "  HOST-DATE-PROBE %s%N:  $(date -d @1797390220.005123456 +%s%N 2>&1 || true)"
echo "  HOST-DATE-PROBE version: $( (date --version 2>&1 || true) | head -n 1)"
echo "  HOST-DATE-PROBE bash: ${BASH_VERSION}"

REAL_DATE="$(command -v date)"
REAL_NODE="$(command -v node)"
STUBS="$(mktemp -d)"

# A stub `date`. It answers `+%s%3N` and `+%s%N` for the instants in
# $STUB_INSTANTS (one "<sec>.<9-digit-fraction>" per line, one consumed per
# call, the last one repeated) and passes every other call to the real date.
# $STUB_MODE: uutils (%3N drops leading zeros of the fraction), gnu, bsd
# (prints a literal N), drop (%N drops leading zeros, so fewer digits).
cat > "$STUBS/date" <<'EOF'
#!/usr/bin/env bash
fmt="${1-}"
case "$fmt" in
  +%s%3N|+%s%N) ;;
  *) exec "$STUB_REAL_DATE" "$@" ;;
esac
if [ "$STUB_MODE" = bsd ]; then
  printf '%sN\n' "$("$STUB_REAL_DATE" +%s)"
  exit 0
fi
n="$(cat "$STUB_COUNTER" 2>/dev/null || echo 0)"
total="$(wc -l < "$STUB_INSTANTS" | tr -d ' ')"
idx=$((n + 1)); [ "$idx" -gt "$total" ] && idx="$total"
inst="$(sed -n "${idx}p" "$STUB_INSTANTS")"
echo $((n + 1)) > "$STUB_COUNTER"
sec="${inst%.*}"; ns="${inst#*.}"
z="${ns#"${ns%%[!0]*}"}"
case "$fmt:$STUB_MODE" in
  +%s%N:uutils|+%s%N:gnu) printf '%s%s\n' "$sec" "$ns" ;;
  +%s%N:drop)             printf '%s%s\n' "$sec" "$z" ;;
  +%s%3N:gnu)             printf '%s%s\n' "$sec" "${ns:0:3}" ;;
  +%s%3N:uutils|+%s%3N:drop) printf '%s%s\n' "$sec" "${z:0:3}" ;;
esac
EOF
chmod +x "$STUBS/date"

# A node that records each call, then runs the real one (or fails).
cat > "$STUBS/node" <<'EOF'
#!/usr/bin/env bash
echo call >> "$STUB_NODE_LOG"
[ "${STUB_NODE_FAIL:-0}" = 1 ] && exit 1
exec "$STUB_REAL_NODE" "$@"
EOF
chmod +x "$STUBS/node"

# Makes a bash 5 script take the `date` path.
printf 'unset EPOCHREALTIME\n' > "$STUBS/no-realtime.sh"

export STUB_REAL_DATE="$REAL_DATE" STUB_REAL_NODE="$REAL_NODE"
export STUB_COUNTER="$STUBS/counter" STUB_INSTANTS="$STUBS/instants" STUB_NODE_LOG="$STUBS/node.log"

# set_instants <instant>...  (resets the counter and the node log)
set_instants() { printf '%s\n' "$@" > "$STUB_INSTANTS"; rm -f "$STUB_COUNTER" "$STUB_NODE_LOG"; }
node_calls() { al_or_absent "${STUBS:-}" "${STUB_NODE_LOG:-}" 0 al_file_lines "${STUB_NODE_LOG:-}"; }

# clock <mode> [extra env...] : run the shared helper in a fresh bash that has
# no EPOCHREALTIME, with the stub date (and counting node) first on PATH.
clock() {
  local mode="$1"; shift
  env "$@" STUB_MODE="$mode" BASH_ENV="$STUBS/no-realtime.sh" PATH="$STUBS:$PATH" \
    bash -c '. "$1"; now_ms' _ "$HELPER" 2>/dev/null
}
near_now() { # near_now <ms>: 13 digits and within 10 s of the real clock
  local v="$1" now
  now=$(( $("$REAL_DATE" +%s) * 1000 ))
  case "$v" in
    [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) ;;
    *) echo "bad-shape:$v"; return ;;
  esac
  if [ $(( v - now )) -lt 10000 ] && [ $(( now - v )) -lt 10000 ]; then echo near; else echo "far:$v"; fi
}

# --- the shared helper, per date flavour -------------------------------------
echo "- helper"
set_instants "1797390220.005123456"
check "uutils date, .005123456 -> 1797390220005" "$(clock uutils)" "1797390220005"
set_instants "1797390220.050123456"
check "uutils date, .050123456 -> 1797390220050" "$(clock uutils)" "1797390220050"
set_instants "1797390220.123456789"
check "uutils date, .123456789 -> 1797390220123" "$(clock uutils)" "1797390220123"

set_instants "1797390220.005123456"
check "GNU date, .005123456 -> 1797390220005" "$(clock gnu)" "1797390220005"
clock gnu STUB_NODE_FAIL=0 >/dev/null
check "GNU date starts no node" "$(node_calls)" "0"

set_instants "1797390220.005123456"
V="$(clock bsd)"
check "BSD date (no %N): value comes from node, near now" "$(near_now "$V")" "near"
check "BSD date (no %N): node was used" "$(node_calls)" "1"

set_instants "1797390220.005123456"
V="$(clock drop)"
check "a date that drops digits of %N is not used (node instead)" "$(near_now "$V")" "near"
check "dropped digits: node was used" "$(node_calls)" "1"

set_instants "1797390220.005123456"
V="$(clock bsd STUB_NODE_FAIL=1)"
check "no usable date and node fails: whole seconds times 1000, near now" "$(near_now "$V")" "near"
case "$V" in *000) ok "node fails as well: value ends in 000 (whole seconds)" ;; *) bad "node fails as well: value ends in 000" "got [$V]" ;; esac

# Under errexit the helper must still reach its last step (the contract in its header).
set_instants "1797390220.005123456"
V="$(env STUB_MODE=bsd STUB_NODE_FAIL=1 BASH_ENV="$STUBS/no-realtime.sh" PATH="$STUBS:$PATH" \
  bash -c 'set -euo pipefail; . "$1"; now_ms' _ "$HELPER" 2>/dev/null)"
RC=$?
check "set -euo pipefail, no usable date, node fails: exit 0" "$RC" "0"
check "set -euo pipefail, no usable date, node fails: whole seconds, near now" "$(near_now "$V")" "near"

# --- bash 5: no process at all ----------------------------------------------
if [ "${BASH_VERSINFO[0]}" -ge 5 ]; then
  V="$(env -i PATH=/nonexistent "$BASH" -c '. "$1"; now_ms' _ "$HELPER" 2>/dev/null)"
  check "bash 5 with no date and no node on PATH: near now" "$(near_now "$V")" "near"
  V="$(env -i PATH=/nonexistent "$BASH" -c 'f() { local EPOCHREALTIME="1797390220,005123"; now_ms; }; . "$1"; f' _ "$HELPER" 2>/dev/null)"
  check "locale with a comma in EPOCHREALTIME -> 1797390220005" "$V" "1797390220005"
  V="$(env -i PATH=/nonexistent "$BASH" -c 'f() { local EPOCHREALTIME="1797390220.005123"; now_ms; }; . "$1"; f' _ "$HELPER" 2>/dev/null)"
  check "locale with a dot in EPOCHREALTIME -> 1797390220005" "$V" "1797390220005"
else
  skip "bash 5 cases (this bash is ${BASH_VERSION})"
fi

# --- emit-event.sh with no lib/ beside it ------------------------------------
echo "- emit-event.sh on its own"
REPO="$(mktemp -d)"
git -C "$REPO" init -q
git -C "$REPO" commit -q --allow-empty -m init
LONE="$(mktemp -d)"
cp "$SCRIPTS/emit-event.sh" "$LONE/emit-event.sh"
chmod +x "$LONE/emit-event.sh"
( cd "$REPO" && CONCERTINO_ROLE=script "$LONE/emit-event.sh" gate.result ticket=HEL-9 gate=x status=pass ) >/dev/null 2>&1
RC=$?
LOG="$REPO/.concertino/runs/HEL-9/events.jsonl"
check "no lib/: exit 0" "$RC" "0"
T="$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim();const t=JSON.parse(l).t;console.log(typeof t==="number" && Math.abs(Date.now()-t)<10000 ? "ok" : "bad:"+t)' "$LOG" 2>&1)"
check "no lib/: line parses as JSON with a numeric t near now" "$T" "ok"
rm -rf "$REPO" "$LONE"

# --- end to end: assert-phase.sh ---------------------------------------------
echo "- assert-phase.sh at a fixed instant"
REPO="$(mktemp -d)"
git -C "$REPO" init -q
git -C "$REPO" commit -q --allow-empty -m init
mkdir -p "$REPO/scripts/concertino" "$REPO/.concertino/runs/HEL-1/evidence" "$REPO/worktrees/HEL-1/.git"
printf '{"rendered":[]}\n' > "$REPO/scripts/concertino/.instrumentation-manifest.json"
printf '## Premise Validation\n\n**Claims checked:** none\n**Already-done scope:** none\n**Sibling collisions:** none found\n**Verdict:** no-drift\n' \
  > "$REPO/.concertino/runs/HEL-1/evidence/premise-validation.md"
set_instants "1797390220.095123456" "1797390220.120000000"
( cd "$REPO" && STUB_MODE=uutils BASH_ENV="$STUBS/no-realtime.sh" PATH="$STUBS:$PATH" \
    "$SCRIPTS/assert-phase.sh" setup "$REPO/worktrees/HEL-1" ) >"$REPO/out.txt" 2>"$REPO/err.txt"
RC=$?
LOG="$REPO/.concertino/runs/HEL-1/events.jsonl"
check "assert-phase: exit 0" "$RC" "0"
check "assert-phase: status pass" "$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim()).status)' "$LOG" 2>&1)" "pass"
check "assert-phase: start .095, end .120 -> duration_ms 25" \
  "$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim()).duration_ms)' "$LOG" 2>&1)" "25"
rm -rf "$REPO"

# --- end to end: start-servers.sh, reuse branch ------------------------------
echo "- start-servers.sh (reuse branch) at a fixed instant"
REPO="$(mktemp -d)"
git -C "$REPO" init -q
git -C "$REPO" commit -q --allow-empty -m init
WT="$REPO/HEL-1"
git -C "$REPO" worktree add -q --detach "$WT"
# A first run starts the fake server and writes its launch record, so that the
# second run takes the real reuse path.
PORT="$(free_port)"
( cd "$REPO" && \
    CONCERTINO_BACKEND_CWD="." CONCERTINO_BACKEND_START="node $FAKE_SERVER $PORT" \
    CONCERTINO_BACKEND_HEALTH="http://127.0.0.1:${PORT}/" CONCERTINO_BACKEND_TIMEOUT="10" \
    "$SCRIPTS/start-servers.sh" "$WT" 0 0 ) >/dev/null 2>&1
rm -rf "$REPO/.concertino"
set_instants "1797390220.095123456" "1797390220.120000000"
( cd "$REPO" && STUB_MODE=uutils BASH_ENV="$STUBS/no-realtime.sh" PATH="$STUBS:$PATH" \
    CONCERTINO_BACKEND_CWD="." CONCERTINO_BACKEND_START="node $FAKE_SERVER $PORT" \
    CONCERTINO_BACKEND_HEALTH="http://127.0.0.1:${PORT}/" CONCERTINO_BACKEND_TIMEOUT="5" \
    "$SCRIPTS/start-servers.sh" "$WT" 0 0 ) >"$REPO/out.txt" 2>"$REPO/err.txt"
RC=$?
fake_cleanup
LOG="$REPO/.concertino/runs/HEL-1/events.jsonl"
check "start-servers: exit 0" "$RC" "0"
check "start-servers: took the reuse path" "$(grep -c 'reusing .*launch record matches' "$REPO/err.txt")" "1"
check "start-servers: status pass" "$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim()).status)' "$LOG" 2>&1)" "pass"
check "start-servers: start .095, end .120 -> duration_ms 25" \
  "$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim()).duration_ms)' "$LOG" 2>&1)" "25"
rm -rf "$REPO"

# --- guard: no `date ... %3N` clock call is left -------------------------------
# (old-emit-event is the frozen script of commit a82d670, kept byte for byte, CON-216.)
echo "- no %3N clock call remains"
HITS="$(cd "$ROOT" && grep -rInE 'date[^#]*%3N' core scripts/concertino skills hooks lib bin test \
  --exclude-dir=node_modules --exclude-dir=.git --exclude='.concertino.env' --exclude='.env' \
  --exclude='now-ms.test.sh' --exclude-dir=old-emit-event 2>/dev/null | grep -vE '^[^:]+:[0-9]+:[[:space:]]*#' || true)"
check "no non-comment line combines date and %3N" "$HITS" ""

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
