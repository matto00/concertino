#!/usr/bin/env bash
# CON-183: shared bounded-wait helpers for test/scripts/*.test.sh suites that
# background a real `emit-event.sh escalation --await` (or any other
# long-running script) and then need to reap it -- whether because the test
# itself killed it (TERM/INT) or because it is expected to resolve on its
# own once the test writes an answer.json.
#
# A plain `wait "$pid"` is unbounded: if the process never exits for ANY
# reason (a signal that never reaches it, a handler that wedges, a genuine
# regression in the script under test), the wait blocks the WHOLE suite
# indefinitely. This hung ~20 minutes during a cold review of PR #138 on
# 2026-09-11, with no line of emit-event.sh itself changed that review cycle
# -- a hang is worse than a failure: every caller here should fail loud and
# fast instead, never wait forever. See CON-183.
#
# Requires the sourcing script to already define `check(name, got, want)`
# (every test/scripts/*.test.sh file does, identically) -- assert_children_dead
# reports through it exactly like every other assertion in these suites.

# CON-217: "could not look" is never "found nothing".
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/assert.sh" || exit 1

# wait_killed_bounded <pid> <max_seconds>
#
# Polls `kill -0 <pid>` at 0.1s resolution up to <max_seconds>. If the
# process is still alive once the deadline is reached, SIGKILLs it (never
# TERM/INT again -- those are exactly what a wedged handler already failed
# to respond to) and reaps it, returning 124 (mirroring the `timeout(1)`
# convention) so a caller can tell "it finished" from "it had to be killed"
# without needing a separate check. Reaps and returns the process's own exit
# status otherwise.
wait_killed_bounded() {
  local pid="$1" max_s="$2" i
  for (( i = 0; i < max_s * 10; i++ )); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    return 124
  fi
  wait "$pid" 2>/dev/null
}

# capture_children <pid>
#
# Lists <pid>'s direct children (own-PID-only via `pgrep -P`, never
# `pgrep -f` / `pkill` by name pattern -- see await-sentinel.test.sh's header
# for why that is unsafe on a shared box). MUST be called BEFORE signalling
# or otherwise reaping <pid>: once a process is reaped, checking its
# children is vacuous by construction (a dead pid has none, and any real
# child it leaked has already reparented to init and is invisible to
# `pgrep -P` under the ORIGINAL pid) -- this is not a corner case, it is
# guaranteed, so the capture must happen while <pid> is still alive.
capture_children() {
  local out rc=0
  out="$(pgrep -P "$1")" || rc=$?
  # pgrep: 1 is "no process matched"; anything higher is "could not look".
  [ "$rc" -le 1 ] || { _al_unknown "pgrep -P $1 exited $rc"; return; }
  [ -z "$out" ] || printf '%s\n' "$out"
}

# children_alive <captured-pids-from-capture_children>
#
# The one place the actual liveness check (`kill -0`, by PID) lives --
# checks each PID captured by an earlier capture_children() call directly,
# correct regardless of whether the child has since been reparented, unlike
# re-deriving children from the (by now dead) parent's PID. Prints the
# still-alive subset (empty if none), never calls check() itself, so a
# caller can use it to assert EITHER outcome ("none left" or "still
# alive") -- see emit-event.test.sh's self-test, which exercises both
# through this one function rather than a second, duplicated loop that a
# mutation to the real logic could leave accidentally green.
children_alive() {
  local captured="$1" alive="" pid
  for pid in $captured; do
    kill -0 "$pid" 2>/dev/null && alive="$alive $pid"
  done
  printf '%s' "$alive"
}

# assert_children_dead <label> <captured-pids-from-capture_children>
#
# Asserts children_alive() reports none left. Reports through the caller's
# own `check()`.
assert_children_dead() {
  local label="$1" captured="$2" alive
  al_counted "$captured" || { check "$label" "children not captured: $captured" "none"; return; }
  alive="$(children_alive "$captured")"
  check "$label" "$([ -z "$alive" ] && echo none || echo "alive:$alive")" "none"
}

# CON-320: waits on a condition, never on a fixed time. The bound is a hang
# guard, not a timing assumption, and running out of it is a failed check.
WAIT_BOUND_S="${WAIT_BOUND_S:-60}"

# wait_until <label> <command...>
wait_until() {
  local label="$1" i; shift
  for (( i = 0; i < WAIT_BOUND_S * 10; i++ )); do
    "$@" && return 0
    sleep 0.1
  done
  check "$label" "not seen within ${WAIT_BOUND_S}s" "seen"
  return 1
}

_log_has() { [ "$(grep -c "\"kind\":\"$2\"" "$1" 2>/dev/null)" -ge "$3" ] 2>/dev/null; }

# wait_logged <log> <event kind> [at least n]
wait_logged() { wait_until "${3:-1} $2 in $1" _log_has "$1" "$2" "${3:-1}"; }

# Proof that a waiter polled: emit-event.sh sleeps 1s only after a poll, so a
# `sleep` put first on ITS PATH records one mark per finished poll. Run the
# script as: PATH="$POLL_BIN:$PATH" POLL_MARK=<file> emit-event.sh ...
POLL_BIN="$(mktemp -d)"
cat > "$POLL_BIN/sleep" <<SHIM
#!/bin/sh
[ "\$*" = 1 ] && [ -n "\${POLL_MARK:-}" ] && echo >> "\$POLL_MARK"
exec "$(command -v sleep)" "\$@"
SHIM
chmod +x "$POLL_BIN/sleep"

# 0 only while nothing is written yet under the suite's $REPO, where every mark
# file lives.
poll_count() { al_or_absent "${REPO:-}" "$1" 0 al_file_lines "$1"; }
_polled_to() { [ "$(poll_count "$1")" -ge "$2" ]; }

# wait_polled <mark file> [n, default 2]: n more marks from now. The first may
# belong to a poll that was already running, so 2 is the least that shows one
# whole poll started after this call.
wait_polled() {
  local now label="the waiter polled ${2:-2} more times ($1)"
  now="$(poll_count "$1")"
  al_counted "$now" || { check "$label" "$now" "a count"; return 1; }
  wait_until "$label" _polled_to "$1" "$(( now + ${2:-2} ))"
}
