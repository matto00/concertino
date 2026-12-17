#!/usr/bin/env bash
# CON-309 task 3.4: runs the W7.4/W7.5 case of escalation-waiter-target.test.sh and the held-gap case of
# escalation-kill-window.test.sh N times each, under CPU load of 3 busy processes this script starts itself,
# records by exact PID and stops by exact PID. Usage: load-runner.sh <emit script> <N> <label>; TMPDIR is taken from the environment
set -uo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"   # repo root (this file lives in openspec/changes/<change>/evidence)
export TMPDIR="${TMPDIR:-$(mktemp -d)}"   # must not be inside a git checkout
EMIT="$1"; N="$2"; LABEL="$3"
OUT="$TMPDIR/load-$LABEL"; mkdir -p "$OUT"

# --- W7.4/W7.5 case: the waiter suite's own header and its own lines for the case
{
  sed -n '1,/^echo "emit-event.sh --await takes only its own answer/p' "$W/test/scripts/escalation-waiter-target.test.sh" \
    | sed -e "s#^\. .*tmp-scratch.sh\"#. \"$W/test/scripts/lib/tmp-scratch.sh\"#" \
          -e "s#^ROOT=.*#ROOT=\"$W\"#" -e "s#^SCRIPT=.*#SCRIPT=\"$EMIT\"#"
  echo "BIG=\"\$(node -e 'process.stdout.write(\"q\".repeat(5000))')\""
  echo 'N='"$N"
  echo 'for RUN in $(seq 1 $N); do'
  sed -n '/^REPO="\$(new_repo)"; T=WT-7;/,/^rm -rf "\$REPO"/p' "$W/test/scripts/escalation-waiter-target.test.sh"
  echo 'done'
  echo 'echo "  $PASS passed, $FAIL failed"'
  echo '[ "$FAIL" -eq 0 ]'
} > "$OUT/w7.sh"

# --- held-gap case: the new suite's own functions, the case run N times
{
  sed -n '1,/^held_gap single single TERM/p' "$W/test/scripts/escalation-kill-window.test.sh" | sed '$d' \
    | sed -e "s#^\. .*tmp-scratch.sh\"#. \"$W/test/scripts/lib/tmp-scratch.sh\"#" \
          -e "s#^ROOT=.*#ROOT=\"$W\"#" -e "s#^EMIT_SCRIPT=.*#EMIT_SCRIPT=\"$EMIT\"#"
  echo 'for RUN in $(seq 1 '"$N"'); do held_gap single single TERM; done'
  echo 'echo "  $PASS passed, $FAIL failed"'
  echo '[ "$FAIL" -eq 0 ]'
} > "$OUT/held.sh"

# --- the load: 3 busy processes, exact PIDs
BUSY=""
for i in 1 2 3; do
  nice -n 19 bash -c 'while :; do :; done' &
  BUSY="$BUSY $!"
done
echo "busy pids:$BUSY" | tee "$OUT/busy-pids"
cleanup() { for p in $BUSY; do kill "$p" 2>/dev/null; done; wait 2>/dev/null; }
trap cleanup EXIT

for c in w7 held; do
  nice -n 19 bash "$OUT/$c.sh" > "$OUT/$c.out" 2>&1
  echo "$c: exit $? ; $(grep -c '^  ok' "$OUT/$c.out") ok lines, $(grep -c '^  FAIL' "$OUT/$c.out") FAIL lines ; $(tail -1 "$OUT/$c.out")"
done
