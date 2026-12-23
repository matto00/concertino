#!/usr/bin/env bash
# CON-155: start-servers.sh reuses a healthy server only when its launch record
# matches the current code, configuration and listening process. Every server
# here is a fake that the test (or the script under test) starts in a scratch
# repository on a port the OS reported free.
# Run: bash test/scripts/start-servers-freshness.test.sh
# START_SERVERS_UNDER_TEST=<path> runs the suite against another copy of the
# script (used for the mutation proof).
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/fake-server.sh"
trap 'fake_cleanup; con181_cleanup_scratch' EXIT

export NO_COLOR=1
unset FORCE_COLOR

SCRIPT="${START_SERVERS_UNDER_TEST:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/scripts/start-servers.sh}"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
alive(){ al_alive "$1"; }

# new_env: a scratch repository with a linked worktree at $WT.
new_env() {
  REPO="$(mktemp -d)"
  git -C "$REPO" init -q
  git -C "$REPO" commit -q --allow-empty -m init
  WT="$REPO/HEL-1"
  git -C "$REPO" worktree add -q -b run "$WT"
  echo v1 >"$WT/version"
  echo 'secret.local' >"$WT/.gitignore"
  PIDS_DIR="$(git -C "$WT" rev-parse --absolute-git-dir)/concertino-servers"
  BPORT="$(free_port)"; FPORT="$(free_port)"
  BCMD="node $FAKE_SERVER $BPORT"; FCMD="node $FAKE_SERVER $FPORT"
  BHEALTH="http://127.0.0.1:${BPORT}/"; FHEALTH="http://127.0.0.1:${FPORT}/"
}
end_env() { fake_cleanup; rm -rf "$REPO"; }

# run [DEV_PORT BACKEND_PORT]
run() {
  ( cd "$REPO" && \
    CONCERTINO_BACKEND_CWD="." CONCERTINO_BACKEND_START="$BCMD" \
    CONCERTINO_BACKEND_HEALTH="$BHEALTH" CONCERTINO_BACKEND_TIMEOUT="${TIMEOUT:-10}" \
    CONCERTINO_FRONTEND_CWD="." CONCERTINO_FRONTEND_START="$FCMD" \
    CONCERTINO_FRONTEND_HEALTH="$FHEALTH" CONCERTINO_FRONTEND_TIMEOUT="${TIMEOUT:-10}" \
    CONCERTINO_STOP_TIMEOUT="2" \
    "$SCRIPT" "$WT" "${1:-0}" "${2:-0}" ) >"$REPO/out.txt" 2>"$REPO/err.txt"
  RC=$?
}
pid_of()  { al_file_digits "${PIDS_DIR:-}/$1.pid"; }
serves()  { curl -sf "$1" 2>/dev/null; }
reused()  { al_grep_count "${REPO:-}/err.txt" -e "^note: $1 reusing .*launch record matches (code fingerprint [0-9a-f]\{12\}, listener pid [0-9]*)$"; }
errs()    { al_grep_count "${REPO:-}/err.txt" -e "$1"; }
last_status() {
  tail -n 1 "$REPO/.concertino/runs/HEL-1/events.jsonl" \
    | node -e 'console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).status)'
}

echo "start-servers.sh (CON-155: freshness)"

# --- unchanged code is reused; a code change restarts -----------------------
echo "- reuse and restart"
new_env
run
check "first run: exit 0" "$RC" "0"
B1="$(pid_of backend)"; F1="$(pid_of frontend)"
INDEX_BEFORE="$(git -C "$WT" status --porcelain)"
OBJECTS_BEFORE="$(git -C "$WT" count-objects -v 2>/dev/null | head -n 2)"
run
check "unchanged: exit 0" "$RC" "0"
check "unchanged: backend reused, check named" "$(reused backend)" "1"
check "unchanged: frontend reused, check named" "$(reused frontend)" "1"
check "unchanged: same backend pid" "$(pid_of backend)" "$B1"
check "never says 'already healthy'" "$(errs 'already healthy')" "0"
check "worktree index untouched" "$(git -C "$WT" status --porcelain)" "$INDEX_BEFORE"
check "no objects left in the repository" "$(git -C "$WT" count-objects -v 2>/dev/null | head -n 2)" "$OBJECTS_BEFORE"

mkdir -p "$WT/openspec/changes/x"
echo report >"$WT/openspec/changes/x/report.md"
run
check "openspec/changes edit: reused" "$(reused backend)" "1"
git -C "$WT" add -A
git -C "$WT" commit -q -m "report and identical content"
run
check "committing it: reused" "$(reused backend)" "1"
echo more >>"$WT/openspec/changes/x/report.md"
git -C "$WT" commit -qam "second report"
run
check "committing an openspec/changes edit: reused" "$(reused backend)" "1"

echo v2 >"$WT/version"
check "before the run the old server still serves v1" "$(serves "$BHEALTH")" "v1"
run
check "code changed: exit 0" "$RC" "0"
check "code changed: no reuse reported (backend)" "$(reused backend)" "0"
check "code changed: backend says why" "$(errs '^note: backend not reusing .*code changed')" "1"
check "code changed: backend serves the new code" "$(serves "$BHEALTH")" "v2"
check "code changed: frontend serves the new code" "$(serves "$FHEALTH")" "v2"
check "code changed: old backend stopped" "$(alive "$B1")" "no"
check "code changed: old frontend stopped" "$(alive "$F1")" "no"
check "code changed: READY for both" "$(grep -c '^READY' "$REPO/out.txt")" "2"

echo x >"$WT/untracked-source"
run
check "new untracked file: restarted" "$(errs '^note: backend not reusing .*code changed')" "1"

echo a >"$WT/secret.local"
git -C "$WT" add -f secret.local
git -C "$WT" commit -q -m "tracked although ignored"
run
echo b >"$WT/secret.local"
run
check "tracked-but-ignored file edit: restarted" "$(errs '^note: backend not reusing .*code changed')" "1"
end_env

# --- record, configuration, ports, other label ------------------------------
echo "- record and configuration"
new_env
run
B1="$(pid_of backend)"; F1="$(pid_of frontend)"
rm "$PIDS_DIR/backend.launch"
run
check "no record: replaced" "$(errs '^note: backend not reusing .*no launch record')" "1"
check "no record: old pid gone" "$(alive "$B1")" "no"
check "no record: other label left running" "$(pid_of frontend):$(alive "$F1")" "$F1:yes"

B1="$(pid_of backend)"
BCMD="node $FAKE_SERVER $BPORT ok"
run
check "changed command: replaced" "$(errs '^note: backend not reusing .*start configuration changed')" "1"
check "changed command: old pid gone" "$(alive "$B1")" "no"
check "changed command: frontend reused" "$(reused frontend):$(pid_of frontend)" "1:$F1"

FOREIGN="$(mktemp -d)"
OTHER_PORT="$(free_port)"
( cd "$FOREIGN" && exec node "$FAKE_SERVER" "$OTHER_PORT" ) >/dev/null 2>&1 &
OTHER=$!; disown
for _i in $(seq 1 50); do serves "http://127.0.0.1:${OTHER_PORT}/" >/dev/null && break; sleep 0.1; done
B1="$(pid_of backend)"
run "$OTHER_PORT" "$OTHER_PORT"
check "DEV_PORT/BACKEND_PORT change: replaced" "$(errs '^note: backend not reusing .*start configuration changed')" "1"
check "DEV_PORT/BACKEND_PORT change: old pid gone" "$(alive "$B1")" "no"
check "foreign listener on the positional port not signalled" "$(alive "$OTHER")" "yes"

# a recycled pidfile: the pid now belongs to something outside the worktree
( cd "$FOREIGN" && exec node "$FAKE_SERVER" "$(free_port)" 500 ) >/dev/null 2>&1 &
RECYCLED=$!; disown
sleep 0.3
echo "$RECYCLED" >"$PIDS_DIR/backend.pid"
echo v2 >"$WT/version"
run "$OTHER_PORT" "$OTHER_PORT"
check "recycled pidfile: restart succeeds" "$RC" "0"
check "recycled pidfile: that process not signalled" "$(alive "$RECYCLED")" "yes"
check "recycled pidfile: new code served" "$(serves "$BHEALTH")" "v2"
end_env

# --- what cannot be stopped fails the run -----------------------------------
echo "- stale server that cannot be stopped"
new_env
# A health URL that answers but has no process here (a stubbed curl on a
# non-local address; nothing goes on the network).
mkdir -p "$REPO/stub"
printf '#!/usr/bin/env bash\nexit 0\n' >"$REPO/stub/curl"
chmod +x "$REPO/stub/curl"
BHEALTH="http://10.255.255.1:9/"
BCMD="touch $REPO/launched"
PATH="$REPO/stub:$PATH" run
check "unattributable: exit non-zero" "$RC" "1"
check "unattributable: FAIL line" "$(errs '^FAIL backend stale server at ')" "1"
check "unattributable: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
check "unattributable: no READY" "$(grep -c '^READY' "$REPO/out.txt")" "0"
check "unattributable: gate.result fail" "$(last_status)" "fail"
end_env

# A foreign listener that fails the health check, on the health port.
new_env
FOREIGN="$(mktemp -d)"
( cd "$FOREIGN" && exec node "$FAKE_SERVER" "$BPORT" 500 ) >/dev/null 2>&1 &
OTHER=$!; disown
for _i in $(seq 1 50); do curl -s "$BHEALTH" >/dev/null 2>&1 && break; sleep 0.1; done
BCMD="touch $REPO/launched"
run
check "foreign hung listener: FAIL" "$RC:$(errs '^FAIL backend stale server at ')" "1:1"
check "foreign hung listener: not signalled" "$(alive "$OTHER")" "yes"
check "foreign hung listener: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
end_env

# The same listener started from inside the worktree is this run's: replaced.
new_env
( cd "$WT" && exec node "$FAKE_SERVER" "$BPORT" 500 ) >/dev/null 2>&1 &
OTHER=$!; disown
for _i in $(seq 1 50); do curl -s "$BHEALTH" >/dev/null 2>&1 && break; sleep 0.1; done
run
check "own hung listener: replaced" "$RC:$(alive "$OTHER"):$(serves "$BHEALTH")" "0:no:v1"
end_env

# A server still booting that ignores SIGTERM.
new_env
BCMD="node $FAKE_SERVER $BPORT deaf"
TIMEOUT=1 run
check "never healthy: exit 1" "$RC" "1"
check "never healthy: record holds no fingerprint" "$(grep -c '^fingerprint=' "$PIDS_DIR/backend.launch")" "0"
DEAF="$(pid_of backend)"
BCMD="touch $REPO/launched"
run
check "will not stop: FAIL" "$RC:$(errs '^FAIL backend stale server at .*did not stop')" "1:1"
check "will not stop: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
check "will not stop: pidfile kept for the next run" "$(pid_of backend)" "$DEAF"
end_env

# A wrapper that exits on TERM and leaves a child of its group still booting.
new_env
BCMD="node $FAKE_SERVER $BPORT wrapper"
TIMEOUT=1 run
check "wrapper never healthy: exit 1" "$RC" "1"
LEADER="$(pid_of backend)"
BCMD="touch $REPO/launched"
run
check "surviving child: FAIL" "$RC:$(errs '^FAIL backend stale server at .*did not stop')" "1:1"
check "surviving child: the wrapper itself exited" "$(alive "$LEADER")" "no"
check "surviving child: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
run
check "surviving child, next run: FAIL again" "$RC:$(errs '^FAIL backend stale server at .*did not stop')" "1:1"
check "surviving child, next run: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
check "surviving child, next run: pidfile kept" "$(pid_of backend)" "$LEADER"
end_env

# Something from outside the worktree takes the port while the server starts.
new_env
FOREIGN="$(mktemp -d)"
BCMD="node $FAKE_SERVER $BPORT idle"
( for _i in $(seq 1 100); do [ -s "$PIDS_DIR/backend.pid" ] && break; sleep 0.1; done
  cd "$FOREIGN" && exec node "$FAKE_SERVER" "$BPORT" ) >/dev/null 2>&1 &
OTHER=$!; disown
TIMEOUT=15 run
check "port taken during launch: FAIL" "$RC:$(errs '^FAIL backend healthy process at .* does not belong')" "1:1"
check "port taken during launch: no READY" "$(grep -c '^READY' "$REPO/out.txt")" "0"
check "port taken during launch: not recorded" "$(grep -c '^listener=' "$PIDS_DIR/backend.launch")" "0"
touch "$FOREIGN/sick"
BCMD="touch $REPO/launched"
run
check "foreign listener, now unhealthy: FAIL" "$RC:$(errs '^FAIL backend stale server at ')" "1:1"
check "foreign listener, now unhealthy: not signalled" "$(alive "$OTHER")" "yes"
check "foreign listener, now unhealthy: nothing launched" "$([ -e "$REPO/launched" ] && echo yes || echo no)" "no"
end_env

# --- two labels on one port --------------------------------------------------
echo "- shared port"
new_env
FCMD="touch $REPO/launched-front"
FHEALTH="${BHEALTH}ui"
run
B1="$(pid_of backend)"
check "shared port: both READY" "$RC:$(grep -c '^READY' "$REPO/out.txt")" "0:2"
check "shared port: the first server is left running" "$(alive "$B1")" "yes"
check "shared port: reuse names the other label" "$(errs '^note: frontend reusing .*for backend in this run')" "1"
echo v2 >"$WT/version"
run
check "shared port, code changed: restarted once, both READY" "$RC:$(grep -c '^READY' "$REPO/out.txt"):$(serves "$BHEALTH")" "0:2:v2"
end_env

# --- no fingerprint, no reuse -----------------------------------------------
echo "- no fingerprint"
new_env
WT="$REPO/plain"    # a directory inside the repository, not a worktree root
mkdir -p "$WT"
PIDS_DIR="$REPO/.git/concertino-servers"
run
B1="$(pid_of backend)"
run
check "not a worktree root: never reused" "$(errs '^note: backend not reusing .*could not be computed')" "1"
check "not a worktree root: replaced" "$RC:$(alive "$B1")" "0:no"
end_env

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
