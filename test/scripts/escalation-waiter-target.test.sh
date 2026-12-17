#!/usr/bin/env bash
# CON-216 (design.md Decision 7): a blocked `emit-event.sh escalation --await`
# takes only the answer of its own escalation. Once a newer escalation exists,
# it reads answers/<own id>.json, never answer.json.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap 'for p in ${PIDS:-}; do kill "$p" 2>/dev/null; done; con181_cleanup_scratch' EXIT
set -m

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/core/scripts/emit-event.sh"
BIN="$ROOT/bin/concertino"
PASS=0; FAIL=0; PIDS=""
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

new_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q
  git -C "$d" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
  mkdir -p "$d/scripts/concertino/lib"
  cp "$SCRIPT" "$d/scripts/concertino/emit-event.sh"
  cp "$ROOT/core/scripts/lib/now-ms.sh" "$ROOT/core/scripts/lib/auditor-lease.sh" "$d/scripts/concertino/lib/"
  printf '%s' "$d"
}

SUBS='[{"question":"a?","options":["y","n"]},{"question":"b?","options":["y","n"]}]'
RAISE() { # <repo> <ticket> [k=v ...]
  local repo="$1" ticket="$2"; shift 2
  ( cd "$repo" && "$SCRIPT" escalation --raise-only ticket="$ticket" role=orchestrator "$@" ) >/dev/null 2>&1
}
START_WAITER() { # <repo> <ticket> <outfile> [k=v ...] -> sets WPID
  local repo="$1" ticket="$2" out="$3"; shift 3
  ( cd "$repo" && CONCERTINO_ESCALATION_TIMEOUT_MIN=1 "$SCRIPT" escalation --await ticket="$ticket" role=orchestrator "$@" ) > "$out" 2>/dev/null &
  WPID=$!
  PIDS="$PIDS $WPID"
}
RAISED_IDS() { node -e '
  const ls = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  console.log(ls.filter((e) => e.kind === "escalation.raised").map((e) => e.escalation_id || "-").join(" "));' "$1"; }
WAIT_RAISED() { # <log> <n>
  for _ in $(seq 1 50); do
    local n; n="$(grep -c '"escalation.raised"' "$1" 2>/dev/null)"; n="${n:-0}"
    [ "$n" -ge "$2" ] && return 0
    sleep 0.1
  done
  return 1
}
# CON-309: an answer written the moment the raise line is visible can reach disk
# before the waiter's one-time discard of a leftover answer.json, and is then thrown
# away (the test would wait for nothing). So a leftover is put in place first and
# the answer is written only once the waiter has logged that it discarded it.
LEFTOVER() { # <repo> <ticket>
  mkdir -p "$1/.concertino/runs/$2"; printf '{"answer":"leftover"}' > "$1/.concertino/runs/$2/answer.json"
}
WAIT_DISCARDED() { # <log>
  for _ in $(seq 1 300); do
    grep -q '"escalation.answer_discarded"' "$1" 2>/dev/null && return 0
    sleep 0.1
  done
  return 1
}
ANSWER() { node "$BIN" answer "$@" >/dev/null 2>&1; }
ALIVE() { kill -0 "$1" 2>/dev/null && echo yes || echo no; }
WAIT_GONE() { for _ in $(seq 1 300); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.1; done; return 1; }
COUNT_KIND() { grep -c "\"kind\":\"$2\"" "$1" 2>/dev/null || true; }

echo "emit-event.sh --await takes only its own answer (CON-216)"

# --- W1/W2: a newer raise; the newer one answered first, then the older -----
REPO="$(new_repo)"; T=WT-1; LOG="$REPO/.concertino/runs/$T/events.jsonl"
START_WAITER "$REPO" $T "$REPO/out.txt" question=first options=a,b
WAIT_RAISED "$LOG" 1
RAISE "$REPO" $T question=second options=c,d
WAIT_RAISED "$LOG" 2
read -r X Y <<< "$(RAISED_IDS "$LOG")"
ANSWER $T c --escalation-id "$Y" --out="$REPO"
sleep 3
check "W1 the waiter for X ignores the answer to the newer Y" "$(ALIVE "$WPID")" "yes"
check "W1.1 it printed nothing" "$(cat "$REPO/out.txt")" ""
ANSWER $T a --escalation-id "$X" --out="$REPO"
WAIT_GONE "$WPID"; wait "$WPID" 2>/dev/null; RC=$?
check "W2 the waiter for X resolves with its own answer" "$(cat "$REPO/out.txt")" "a"
check "W2.1 exit 0" "$RC" "0"
check "W2.2 exactly one answered event for X" "$(grep '"escalation.answered"' "$LOG" | grep -c "\"escalation_id\":\"$X\"")" "1"
check "W2.3 exactly two answered events in all" "$(COUNT_KIND "$LOG" escalation.answered)" "2"
check "W2.4 no .answer-snap file is left behind" "$(ls -A "$REPO/.concertino/runs/$T" | grep -c '^\.answer-snap')" "0"
rm -rf "$REPO"

# --- W3: the same for a multi-part waiter -----------------------------------
REPO="$(new_repo)"; T=WT-2; LOG="$REPO/.concertino/runs/$T/events.jsonl"
START_WAITER "$REPO" $T "$REPO/out.txt" sub_questions="$SUBS"
WAIT_RAISED "$LOG" 1
RAISE "$REPO" $T question=second options=c,d
WAIT_RAISED "$LOG" 2
read -r X Y <<< "$(RAISED_IDS "$LOG")"
ANSWER $T yes --sub 1 --escalation-id "$X" --out="$REPO"
sleep 2
check "W3 half answered: the multi-part waiter keeps waiting" "$(ALIVE "$WPID")" "yes"
ANSWER $T no --sub 2 --escalation-id "$X" --out="$REPO"
WAIT_GONE "$WPID"; wait "$WPID" 2>/dev/null; RC=$?
check "W3.1 both sub-answers printed in order" "$(cat "$REPO/out.txt")" "$(printf 'yes\nno')"
check "W3.2 exit 0" "$RC" "0"
check "W3.3 exactly one answered event" "$(COUNT_KIND "$LOG" escalation.answered)" "1"
rm -rf "$REPO"

# --- W4: a malformed own file is reported against the waiter's own id -------
REPO="$(new_repo)"; T=WT-3; LOG="$REPO/.concertino/runs/$T/events.jsonl"
START_WAITER "$REPO" $T "$REPO/out.txt" sub_questions="$SUBS"
WAIT_RAISED "$LOG" 1
RAISE "$REPO" $T question=second options=c,d
WAIT_RAISED "$LOG" 2
read -r X Y <<< "$(RAISED_IDS "$LOG")"
mkdir -p "$REPO/.concertino/runs/$T/answers"
printf '{"answer":"x","complete":true}' > "$REPO/.concertino/runs/$T/answers/$X.json"
sleep 3
check "W4 a malformed own file is reported with the waiter's own id" \
  "$(grep '"escalation.malformed"' "$LOG" | grep -c "\"escalation_id\":\"$X\"")" "1"
check "W4.1 and never against Y" "$(grep '"escalation.malformed"' "$LOG" | grep -c "\"escalation_id\":\"$Y\"")" "0"
check "W4.2 the waiter keeps waiting" "$(ALIVE "$WPID")" "yes"
check "W4.3 the malformed marker sits next to the waiter's own file" "$([ -f "$REPO/.concertino/runs/$T/answers/$X.json.malformed-warned" ] && echo yes || echo no)" "yes"
check "W4.4 and not next to answer.json" "$([ -f "$REPO/.concertino/runs/$T/answer.json.malformed-warned" ] && echo yes || echo no)" "no"
rm -rf "$REPO"

# --- W5: without a newer raise, answer.json still resolves it (unchanged) --
REPO="$(new_repo)"; T=WT-4; LOG="$REPO/.concertino/runs/$T/events.jsonl"
LEFTOVER "$REPO" $T
START_WAITER "$REPO" $T "$REPO/out.txt" question=only options=a,b
WAIT_RAISED "$LOG" 1
WAIT_DISCARDED "$LOG" || bad "W5 the waiter discarded the leftover answer" "not logged in time"
node -e '
  const store = require(process.argv[1]);
  store.writeAnswer(process.argv[2], process.argv[3], "a");' "$ROOT/lib/ui/store.js" "$REPO" $T
WAIT_GONE "$WPID"; wait "$WPID" 2>/dev/null; RC=$?
check "W5 the only waiter resolves from answer.json (written by the dashboard)" "$(cat "$REPO/out.txt")" "a"
check "W5.1 exit 0" "$RC" "0"
check "W5.2 one answered event" "$(COUNT_KIND "$LOG" escalation.answered)" "1"
check "W5.3 no .answer-snap file is left behind" "$(ls -A "$REPO/.concertino/runs/$T" | grep -c '^\.answer-snap')" "0"
rm -rf "$REPO"

# --- W6: --wait-only keeps waiting for the latest raise ----------------------
REPO="$(new_repo)"; T=WT-5; LOG="$REPO/.concertino/runs/$T/events.jsonl"
RAISE "$REPO" $T question=first options=a,b
RAISE "$REPO" $T question=second options=c,d
read -r X Y <<< "$(RAISED_IDS "$LOG")"
ANSWER $T a --escalation-id "$X" --out="$REPO"
( cd "$REPO" && "$SCRIPT" escalation --wait-only max_wait_sec=1 ticket=$T ) >/dev/null 2>&1
check "W6 --wait-only on the latest is not resolved by an older answer: exit 2" "$?" "2"
ANSWER $T c --escalation-id "$Y" --out="$REPO"
OUT="$( cd "$REPO" && "$SCRIPT" escalation --wait-only max_wait_sec=3 ticket=$T )"
check "W6.1 it resolves with the latest answer" "$OUT" "c"
rm -rf "$REPO"

# --- W7: a raise line cut at the size limit carries no id -------------------
BIG="$(node -e 'process.stdout.write("q".repeat(5000))')"
REPO="$(new_repo)"; T=WT-6; LOG="$REPO/.concertino/runs/$T/events.jsonl"
LEFTOVER "$REPO" $T
START_WAITER "$REPO" $T "$REPO/out.txt" question="$BIG" options=a,b
WAIT_RAISED "$LOG" 1
WAIT_DISCARDED "$LOG" || bad "W7 the waiter discarded the leftover answer" "not logged in time"
check "W7 the cut raise line has no id" "$(RAISED_IDS "$LOG")" "-"
node -e '
  const store = require(process.argv[1]);
  store.writeAnswer(process.argv[2], process.argv[3], "dash");' "$ROOT/lib/ui/store.js" "$REPO" $T
WAIT_GONE "$WPID"; wait "$WPID" 2>/dev/null; RC=$?
check "W7.1 an oversized question still resolves from answer.json" "$(cat "$REPO/out.txt")" "dash"
check "W7.2 exit 0" "$RC" "0"
check "W7.3 the answered event carries no id (the raise had none)" \
  "$(grep '"escalation.answered"' "$LOG" | grep -c escalation_id)" "0"
rm -rf "$REPO"

REPO="$(new_repo)"; T=WT-7; LOG="$REPO/.concertino/runs/$T/events.jsonl"
START_WAITER "$REPO" $T "$REPO/out.txt" question="$BIG" options=a,b
WAIT_RAISED "$LOG" 1
kill -TERM "$WPID"; wait "$WPID" 2>/dev/null
check "W7.4 its timeout is written without an id, so the dashboard can clear it" \
  "$(grep '"escalation.timeout"' "$LOG" | grep -c escalation_id)" "0"
check "W7.5 and it is written" "$(COUNT_KIND "$LOG" escalation.timeout)" "1"
rm -rf "$REPO"

REPO="$(new_repo)"; T=WT-8; LOG="$REPO/.concertino/runs/$T/events.jsonl"
START_WAITER "$REPO" $T "$REPO/out.txt" question="$BIG" options=a,b
WAIT_RAISED "$LOG" 1
RAISE "$REPO" $T question=second options=c,d
WAIT_RAISED "$LOG" 2
node -e '
  const store = require(process.argv[1]);
  store.writeAnswer(process.argv[2], process.argv[3], "for-the-second");' "$ROOT/lib/ui/store.js" "$REPO" $T
sleep 3
check "W7.6 a waiter without an id keeps waiting once a later raise exists" "$(ALIVE "$WPID")" "yes"
check "W7.7 it did not take the other question's answer" "$(cat "$REPO/out.txt")" ""
rm -rf "$REPO"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
