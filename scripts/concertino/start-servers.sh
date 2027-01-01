#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/start-servers.sh (the next sync overwrites local edits)
set -euo pipefail

# ===========================================================================
# start-servers.sh — canonical dev-server startup for the evaluator / skeptic.
#
# Deterministic ports, env injection, and health-waits. Backend and/or frontend
# are optional — if a project has no backend, leave CONCERTINO_BACKEND_START
# empty.
#
# Reuse (CON-155): a healthy server is reused only when the launch record this
# script wrote for it (<git admin dir>/concertino-servers/<label>.launch)
# matches the current code fingerprint (tracked and non-ignored files, without
# openspec/changes/ and .concertino-*), the start configuration and the
# listening process. Otherwise the server is stopped, through stop-servers.sh
# and only when it can be shown to be this run's, and a new one is started; if
# that cannot be done the script FAILs.
#
# LIMITATION: the check is on the code, not on build output. The start command
# must build from the current source. A command that serves a prebuilt,
# git-ignored artifact can be launched before the rebuild and then reused after
# it. Changes to git-ignored inputs (env files, dependencies, build output) and
# uncommitted content inside submodules are not detected.
#
# Usage: start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]
#
# [TICKET_ID], when passed, is used verbatim to tag every gate.result event
# this script emits (CON-80, mirroring cleanup.sh's CON-64 shape). When
# omitted, the ticket id is inferred from the worktree path's basename as a
# documented fallback — see start_one()'s local T below.
#
# Reads from .concertino.env (next to this script):
#   CONCERTINO_BACKEND_CWD / CONCERTINO_FRONTEND_CWD     dir (worktree-relative)
#   CONCERTINO_BACKEND_START / CONCERTINO_FRONTEND_START  command (no nohup/redirect;
#                                  may reference $DEV_PORT / $BACKEND_PORT)
#   CONCERTINO_BACKEND_HEALTH / CONCERTINO_FRONTEND_HEALTH  health URL (may ref ports)
#   CONCERTINO_BACKEND_TIMEOUT / CONCERTINO_FRONTEND_TIMEOUT  seconds (default 300/60)
#   CONCERTINO_ENV_FILES   re-copied here as a safety net
#
# On success prints:
#   READY backend=<url>      (omitted if no backend configured)
#   READY frontend=<url>     (omitted if no frontend configured)
# On failure prints "FAIL <reason>" plus a log path and exits non-zero. A
# server that never becomes healthy is an environmental BLOCKER.
# ===========================================================================

WORKTREE_PATH="${1:?usage: start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]}"
DEV_PORT="${2:?usage: start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]}"
BACKEND_PORT="${3:?usage: start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]}"
TICKET_ID="${4:-}"
export DEV_PORT BACKEND_PORT

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/git-child-env.sh"
# shellcheck disable=SC1091
[ -f "${SCRIPT_DIR}/.concertino.env" ] && source "${SCRIPT_DIR}/.concertino.env"

REPO_ROOT="$(git_child rev-parse --show-toplevel)"
BACKEND_LOG="${WORKTREE_PATH}/.concertino-backend.log"
FRONTEND_LOG="${WORKTREE_PATH}/.concertino-frontend.log"

# Pidfiles for stop-servers.sh. Kept in the worktree's git admin dir so they
# can never be committed and go away with the worktree; stop-servers.sh
# resolves the same path.
server_pid_dir() {
  local gd
  if gd="$(git_child -C "$WORKTREE_PATH" rev-parse --absolute-git-dir 2>/dev/null)" && [ -n "$gd" ]; then
    printf '%s/concertino-servers' "$gd"
  else
    printf '%s/.concertino-servers' "$WORKTREE_PATH"
  fi
}
PID_DIR="$(server_pid_dir)"

# Safety net: re-copy any env files setup-worktree.sh should have placed.
for f in ${CONCERTINO_ENV_FILES:-}; do
  if [ ! -f "${WORKTREE_PATH}/${f}" ] && [ -f "${REPO_ROOT}/${f}" ]; then
    mkdir -p "$(dirname "${WORKTREE_PATH}/${f}")"
    cp "${REPO_ROOT}/${f}" "${WORKTREE_PATH}/${f}"
  fi
done

# Millisecond epoch: now_ms from the shared helper (CON-283).
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/now-ms.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-id.sh" || { echo "FAIL lib/ticket-id.sh is missing (run \`concertino sync\`)" >&2; exit 1; }

# CON-165: parse the local host:port (if any) out of an already-resolved
# health URL. Prints the port on stdout when the host is a local address;
# prints nothing when the host is non-local or no port is present — callers
# treat "nothing printed" as "identity check not meaningful here, skip it".
local_port_from_url() {
  local url="$1"
  node -e '
    try {
      const u = new URL(process.argv[1]);
      const host = u.hostname;
      const local = ["127.0.0.1", "localhost", "::1", "0.0.0.0", "[::1]"];
      if (!local.includes(host)) process.exit(0);
      // CON-165 evaluator round 1: an explicit u.port is required. Do NOT
      // default a portless URL to 80/443 — that would enter the identity
      // check for e.g. "http://localhost/health" and could hard-FAIL
      // against whatever unrelated process holds :80, exactly the
      // false-BLOCKER class design.md Decision 2 exists to prevent. A
      // portless local URL degrades (prints nothing), same as a non-local
      // host.
      if (!u.port) process.exit(0);
      process.stdout.write(String(u.port));
    } catch (e) { /* not a URL we can parse locally: skip */ }
  ' "$url" 2>/dev/null
}

# CON-165: pids listening on a local TCP port. Prefers lsof; falls back to
# parsing /proc/net/tcp{,6} + /proc/*/fd/* -> socket inode when lsof is
# unavailable. Always deduped (sort -u) so a dual-stack listener holding both
# an IPv4 and an IPv6 socket for the same port is counted once, not twice.
pids_on_local_port() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -ti ":${port}" -sTCP:LISTEN 2>/dev/null | sort -u
    return 0
  fi
  local hexport; hexport="$(printf '%04X' "$port")"
  local inodes
  inodes="$(awk -v hp=":${hexport}\$" '$2 ~ hp && $4 == "0A" {print $10}' \
              /proc/net/tcp /proc/net/tcp6 2>/dev/null | sort -u)"
  [ -z "$inodes" ] && return 0
  local pid fd link ino found=""
  for pid in /proc/[0-9]*; do
    pid="${pid##*/}"
    for fd in "/proc/${pid}/fd"/*; do
      [ -e "$fd" ] || continue
      link="$(readlink "$fd" 2>/dev/null)" || continue
      case "$link" in
        socket:\[*\])
          ino="${link#socket:[}"; ino="${ino%]}"
          if grep -qx "$ino" <<< "$inodes"; then
            found="${found}${pid}
"
          fi
          ;;
      esac
    done
  done
  printf '%s' "$found" | sed '/^$/d' | sort -u
}

# CON-155: a git tree id of the worktree's content (tracked, plus untracked
# files that are not ignored), without openspec/changes/ and .concertino-*.
# Works in a temporary index and object directory, so the worktree's index and
# the repository's objects are untouched. Fails (and the server is then never
# reused) when WORKTREE_PATH is not the root of a git worktree, or on any git
# error.
code_fingerprint() (
  # Every GIT_* variable is dropped, as git_child does, before setting our own.
  unset -v $(compgen -v GIT_ 2>/dev/null) 2>/dev/null || true
  wt="$(cd "$WORKTREE_PATH" && pwd -P)" || exit 1
  top="$(git -C "$wt" rev-parse --show-toplevel 2>/dev/null)" || exit 1
  [ "$top" = "$wt" ] || exit 1
  cd "$wt" || exit 1
  objects="$(git rev-parse --git-path objects)" || exit 1
  objects="$(cd "$objects" && pwd -P)" || exit 1
  tmp="$(mktemp -d)" || exit 1
  trap 'rm -rf "$tmp"' EXIT
  mkdir "$tmp/objects" || exit 1
  # Tracked paths come from the real index, so a tracked file that is also
  # git-ignored is still covered. The temporary index starts empty, so every
  # file is hashed from its current content.
  git ls-files -z >"$tmp/tracked" 2>/dev/null || exit 1
  export GIT_INDEX_FILE="$tmp/index" GIT_OBJECT_DIRECTORY="$tmp/objects" \
    GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects"
  git update-index --add --remove -z --stdin <"$tmp/tracked" >/dev/null 2>&1 || exit 1
  git add -A >/dev/null 2>&1 || exit 1
  git rm -rqf --cached --ignore-unmatch -- openspec/changes \
    ':(top,glob).concertino-*' ':(top,glob).concertino-*/**' >/dev/null 2>&1 || exit 1
  git write-tree 2>/dev/null
)

# CON-155: identity of a live process, "<pid>:<start time>". The start time
# guards against pid reuse. Prints nothing when it cannot be read.
proc_identity() {
  local pid="$1" stat started=""
  if [ -r "/proc/${pid}/stat" ]; then
    stat="$(cat "/proc/${pid}/stat" 2>/dev/null || true)"
    # Field 22; the command name (field 2) may contain spaces, so cut past it.
    started="$(printf '%s' "${stat##*) }" | awk '{print $20}')"
  else
    started="$(ps -o lstart= -p "$pid" 2>/dev/null | tr -s ' ' '_' || true)"
  fi
  if [ -n "$started" ]; then printf '%s:%s' "$pid" "$started"; fi
}

# The pid of the one process listening on a port; nothing when the port is
# empty, or no pid or several pids are found.
single_listener() {
  local port="$1" pids
  [ -n "$port" ] || return 0
  pids="$(pids_on_local_port "$port" || true)"
  if [ "$(printf '%s\n' "$pids" | sed '/^$/d' | wc -l | tr -d ' ')" -eq 1 ]; then
    printf '%s' "$pids"
  fi
}

# Whose is a listener? 0: this run's (cwd under the worktree, or in the group
# of the process this script launched). 1: demonstrably not (its cwd can be
# read and is elsewhere). 2: cannot be determined.
listener_origin() { # <pid> <launch pid>
  local pid="$1" launch_pid="$2"
  pid_in_worktree "$pid" && return 0
  if [ -n "$launch_pid" ] && [ "$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')" = "$launch_pid" ]; then
    return 0
  fi
  [ -n "$(readlink -f "/proc/${pid}/cwd" 2>/dev/null)" ] && return 1
  return 2
}

# The identity that goes into, and is compared with, a launch record. Only a
# listener shown to be this run's is named: a recorded identity is later enough
# to have that process stopped.
listener_identity() { # <port> <launch pid>
  local pid; pid="$(single_listener "$1")"
  [ -n "$pid" ] || return 0
  if listener_origin "$pid" "$2"; then proc_identity "$pid"; fi
}

pid_in_worktree() {
  local proc_cwd wt_real
  proc_cwd="$(readlink -f "/proc/$1/cwd" 2>/dev/null)" && [ -n "$proc_cwd" ] || return 1
  wt_real="$(realpath "$WORKTREE_PATH" 2>/dev/null || printf '%s' "$WORKTREE_PATH")"
  case "$proc_cwd" in "$wt_real"|"$wt_real"/*) return 0 ;; esac
  return 1
}

record_get() { # record_get <record file> <key>
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" | head -n 1
}

# Does the recorded identity name this same live process?
record_matches_pid() { # <record file> <key> <pid>
  local recorded; recorded="$(record_get "$1" "$2")"
  [ -n "$recorded" ] && [ "$recorded" = "$(proc_identity "$3")" ]
}

config_hash() { # <command> <cwd> <resolved health url>
  printf '%s\0' "$1" "$2" "$3" "$DEV_PORT" "$BACKEND_PORT" | git_child hash-object --stdin
}

# Is the process, or any member of the group it leads, still running? Zombies
# do not count.
still_running() {
  ps -eo pid=,pgid=,stat= 2>/dev/null \
    | awk -v p="$1" '($1 == p || $2 == p) && $3 !~ /^Z/ { found = 1 } END { exit !found }'
}

# CON-155: stop whatever is left of this label's server before launching.
# Only processes shown to belong to this run are signalled, and only through
# stop-servers.sh. Returns non-zero, with the reason in STALE_REASON, when
# something is left over and no second server may be started.
clear_label() {
  local label="$1" url="$2"
  local rec="${PID_DIR}/${label}.launch" pidfile="${PID_DIR}/${label}.pid"
  local port pids="" pid owned=1 stop_port=0 launcher_pid="" stop_failed=0
  STALE_REASON=""
  port="$(local_port_from_url "$url" || true)"
  [ -n "$port" ] && pids="$(pids_on_local_port "$port" || true)"
  for pid in $pids; do
    record_matches_pid "$rec" listener "$pid" || pid_in_worktree "$pid" || owned=0
  done
  # stop-servers.sh signals every listener on a port it is given, so the port
  # is passed only when all of them are this run's.
  if [ -n "$pids" ] && [ "$owned" -eq 1 ]; then stop_port="$port"; fi
  if [ -f "$pidfile" ]; then
    pid="$(tr -dc '0-9' < "$pidfile")"
    if [ -n "$pid" ] && { record_matches_pid "$rec" launcher "$pid" || pid_in_worktree "$pid"; }; then
      launcher_pid="$pid"
    elif [ -n "$pid" ] && [ "$pid" = "$(record_get "$rec" launchpid)" ] \
        && [ -z "$(proc_identity "$pid")" ] && still_running "$pid"; then
      # The process we launched has exited but members of its group survive
      # (a wrapper or npm that left its server behind). The pid cannot be
      # reused while the group exists, so this is still our launch.
      launcher_pid="$pid"
    else
      rm -f "$pidfile" # a recycled pid: never signal it
    fi
  fi
  if [ -n "$launcher_pid" ] || [ "$stop_port" != 0 ]; then
    CONCERTINO_STOP_LABELS="$label" "${SCRIPT_DIR}/stop-servers.sh" \
      "$WORKTREE_PATH" "$stop_port" 0 >&2 || stop_failed=1
  fi
  if [ -n "$launcher_pid" ]; then
    # A server still booting holds no port, so wait for the process itself.
    local deadline=$(( $(date +%s) + ${CONCERTINO_STOP_TIMEOUT:-10} ))
    while still_running "$launcher_pid" && [ "$(date +%s)" -lt "$deadline" ]; do sleep 0.2; done
    if still_running "$launcher_pid"; then
      printf '%s\n' "$launcher_pid" >"$pidfile" # so the next run checks again
      STALE_REASON="the earlier server (pid ${launcher_pid}) did not stop"
      return 1
    fi
  fi
  pids=""
  [ -n "$port" ] && pids="$(pids_on_local_port "$port" || true)"
  if [ -n "$pids" ]; then
    STALE_REASON="pid(s) $(echo $pids) still listen on port ${port} and are not this run's or could not be stopped"
  elif curl -sf "$url" >/dev/null 2>&1; then
    STALE_REASON="the health URL still answers and no process here can be shown to be this run's"
  elif [ "$stop_failed" -eq 1 ]; then
    STALE_REASON="stop-servers.sh failed"
  fi
  [ -z "$STALE_REASON" ] || return 1
  rm -f "$rec"
}

server_fail() { # <ticket> <label> <start ms> <first_error>
  local fail_duration_ms=$(( $(now_ms) - $3 ))
  [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]] && CONCERTINO_ROLE=script "${SCRIPT_DIR}/emit-event.sh" gate.result \
    "ticket=$1" "gate=server:$2" "status=fail" "duration_ms=${fail_duration_ms}" \
    "first_error=$4" >/dev/null || true
  return 0
}

# Launches the server, waits for health, and records what was launched.
launch_server() {
  local label="$1" cwd="$2" cmd="$3" url="$4" timeout="$5" log="$6" T="$7" start_ts="$8" config="$9"
  local rec="${PID_DIR}/${label}.launch"
  # Computed before the launch: an edit made during start-up reads as stale.
  local fingerprint; fingerprint="$(code_fingerprint || true)"
  # Under setsid (where available) the server leads its own process group,
  # so stop-servers.sh can take it and its children down by group without
  # ever looking at its parent — which, once this subshell exits, is the
  # user's systemd --user manager (see stop-servers.sh's header).
  local launcher=""
  command -v setsid >/dev/null 2>&1 && launcher="setsid"
  mkdir -p "$PID_DIR"
  rm -f "$rec"
  ( cd "${WORKTREE_PATH}/${cwd}" && eval "$launcher nohup env $cmd >\"$log\" 2>&1 & echo \$! >\"${PID_DIR}/${label}.pid\"; disown" )
  local launch_pid; launch_pid="$(tr -dc '0-9' < "${PID_DIR}/${label}.pid")"
  local launched; launched="$(proc_identity "$launch_pid")"
  # No fingerprint yet: a launch that never gets healthy is never reusable.
  printf 'config=%s\nlaunchpid=%s\nlauncher=%s\n' "$config" "$launch_pid" "$launched" >"$rec"
  if ! timeout "$timeout" bash -c \
      "until curl -sf '$url' >/dev/null 2>&1; do sleep 3; done"; then
    echo "FAIL ${label} did not become healthy at ${url} within ${timeout}s (log: ${log})" >&2
    server_fail "$T" "$label" "$start_ts" "${label} did not become healthy at ${url} within ${timeout}s"
    exit 1
  fi
  local pid listener="" origin=0
  pid="$(single_listener "$(local_port_from_url "$url" || true)")"
  if [ -n "$pid" ]; then
    listener_origin "$pid" "$launch_pid" || origin=$?
    if [ "$origin" -eq 1 ]; then
      # Something else took the port while ours was starting. It is not
      # recorded, so it is never signalled.
      echo "FAIL ${label} healthy process at ${url} does not belong to this worktree (pid ${pid} is neither under ${WORKTREE_PATH} nor part of the launched server)" >&2
      server_fail "$T" "$label" "$start_ts" "${label} healthy process at ${url} does not belong to this worktree"
      exit 1
    fi
    [ "$origin" -eq 0 ] && listener="$(proc_identity "$pid")"
  fi
  printf 'fingerprint=%s\nconfig=%s\nlaunchpid=%s\nlauncher=%s\nlistener=%s\n' \
    "$fingerprint" "$config" "$launch_pid" "$launched" "$listener" >"$rec"
}

# Ports whose server this run has already started or verified, as " port:label".
SERVED_PORTS=""

start_one() {
  local label="$1" cwd="$2" cmd="$3" health="$4" timeout="$5" log="$6"
  [ -z "$cmd" ] && return 0
  local start_ts; start_ts="$(now_ms)"
  # The canonical ticket id arrives as the explicit trailing argument
  # (CON-80, mirroring cleanup.sh's CON-64 shape); worktree-basename
  # inference stays only as a fallback for call sites rendered before the
  # argument existed — see assert-phase.sh's GATE_TICKET for the identical
  # pattern and rationale.
  local T
  T="$(ticket_id_canonical "${TICKET_ID:-${WORKTREE_PATH##*/}}")" || exit 1
  local url; url="$(eval "echo \"$health\"")"
  local config; config="$(config_hash "$cmd" "$cwd" "$url")"
  local reuse=0
  # Two labels may share one port (one server behind both health URLs). The
  # second must not stop what the first has just started or verified.
  local url_port shared=""
  url_port="$(local_port_from_url "$url" || true)"
  if [ -n "$url_port" ]; then
    case "$SERVED_PORTS " in
      *" ${url_port}:"*) shared="${SERVED_PORTS##* "${url_port}":}"; shared="${shared%% *}" ;;
    esac
  fi
  if curl -sf "$url" >/dev/null 2>&1; then
    # CON-165: before trusting the health check, verify the responding
    # process (when its identity is fully determinable) actually belongs to
    # this run's worktree — see design.md Decision 2 for the exact
    # mismatch/degrade boundary this implements.
    local mismatch=0
    local port_local; port_local="$(local_port_from_url "$url")"
    if [ -n "$port_local" ]; then
      local pids; pids="$(pids_on_local_port "$port_local" || true)"
      local pid_count; pid_count="$(printf '%s\n' "$pids" | sed '/^$/d' | wc -l | tr -d ' ')"
      if [ "$pid_count" -eq 1 ]; then
        local pid; pid="$(printf '%s\n' "$pids" | sed '/^$/d')"
        local proc_cwd
        if proc_cwd="$(readlink -f "/proc/${pid}/cwd" 2>/dev/null)" && [ -n "$proc_cwd" ]; then
          local wt_real; wt_real="$(realpath "$WORKTREE_PATH" 2>/dev/null || printf '%s' "$WORKTREE_PATH")"
          case "$proc_cwd" in
            "$wt_real"|"$wt_real"/*) : ;;
            *) mismatch=1 ;;
          esac
        else
          echo "note: ${label} process identity could not be determined (cwd unreadable for pid ${pid}), trusting health check" >&2
        fi
      elif [ "$pid_count" -gt 1 ]; then
        echo "note: ${label} process identity ambiguous (${pid_count} pids on port ${port_local}), trusting health check" >&2
      fi
      # pid_count == 0: no local pid found; nothing to compare against, trust the health check.
    fi
    if [ "$mismatch" -eq 1 ]; then
      echo "FAIL ${label} healthy process at ${url} does not belong to this worktree (${proc_cwd:-unknown cwd} is not under ${WORKTREE_PATH})" >&2
      server_fail "$T" "$label" "$start_ts" "${label} healthy process at ${url} does not belong to this worktree"
      exit 1
    fi
    # CON-155: healthy does not mean current. Reuse only what the launch record
    # proves was started from this code, with this configuration.
    local rec="${PID_DIR}/${label}.launch" why="" fingerprint="" listener=""
    if [ -n "$shared" ]; then
      :
    elif [ ! -f "$rec" ]; then
      why="no launch record"
    elif ! fingerprint="$(code_fingerprint)" || [ -z "$fingerprint" ]; then
      why="the code fingerprint could not be computed"
    elif [ "$fingerprint" != "$(record_get "$rec" fingerprint)" ]; then
      why="the code changed since it was launched"
    elif [ "$config" != "$(record_get "$rec" config)" ]; then
      why="the start configuration changed since it was launched"
    else
      listener="$(listener_identity "$port_local" "$(record_get "$rec" launchpid)")"
      if [ "$listener" != "$(record_get "$rec" listener)" ]; then
        why="the listening process is not the one recorded at launch"
      fi
    fi
    if [ -n "$shared" ]; then
      reuse=1
      echo "note: ${label} reusing ${url}: port ${url_port} was started or verified for ${shared} in this run" >&2
    elif [ -z "$why" ]; then
      reuse=1
      local who="listener process could not be identified"
      [ -n "$listener" ] && who="listener pid ${listener%%:*}"
      echo "note: ${label} reusing ${url}: launch record matches (code fingerprint ${fingerprint:0:12}, ${who})" >&2
    else
      echo "note: ${label} not reusing ${url}: ${why}; restarting" >&2
    fi
  fi
  if [ "$reuse" -eq 0 ]; then
    if [ -z "$shared" ] && ! clear_label "$label" "$url"; then
      echo "FAIL ${label} stale server at ${url}: ${STALE_REASON}. Stop it (the project's own teardown, or stop it by hand), then re-run." >&2
      server_fail "$T" "$label" "$start_ts" "${label} stale server at ${url}: ${STALE_REASON}"
      exit 1
    fi
    launch_server "$label" "$cwd" "$cmd" "$url" "$timeout" "$log" "$T" "$start_ts" "$config"
  fi
  local duration_ms=$(( $(now_ms) - start_ts ))
  [[ "$T" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]] && CONCERTINO_ROLE=script "${SCRIPT_DIR}/emit-event.sh" gate.result \
    "ticket=${T}" "gate=server:${label}" "status=pass" "duration_ms=${duration_ms}" >/dev/null || true
  [ -z "$url_port" ] || SERVED_PORTS="${SERVED_PORTS} ${url_port}:${label}"
  echo "READY ${label}=${url}"
}

start_one backend  "${CONCERTINO_BACKEND_CWD:-.}"  "${CONCERTINO_BACKEND_START:-}" \
          "${CONCERTINO_BACKEND_HEALTH:-}"  "${CONCERTINO_BACKEND_TIMEOUT:-300}" "$BACKEND_LOG"
start_one frontend "${CONCERTINO_FRONTEND_CWD:-.}" "${CONCERTINO_FRONTEND_START:-}" \
          "${CONCERTINO_FRONTEND_HEALTH:-}" "${CONCERTINO_FRONTEND_TIMEOUT:-60}" "$FRONTEND_LOG"
