#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/run-gate.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# run-gate.sh — run one configured verification gate and record its result.
#
# Usage:
#   run-gate.sh <TICKET_ID> <gate-id>           reuse a stored pass, else run
#   run-gate.sh --fresh <TICKET_ID> <gate-id>   always run
#   run-gate.sh --spot-check <TICKET_ID>        run one recorded gate again
#   run-gate.sh --status <TICKET_ID>            runs and reuses of this run
#
# CON-234: the gates of concertino.config.json (lint, test, ...) used to be run
# bare by the executor and evaluator, so a failing suite logged nothing. This
# runs one of them and emits one `gate.result`.
#
# It takes a gate ID, never a command: the command comes from gates.json, which
# `concertino sync` writes from the same config it renders the roles from. It
# reads <main checkout>/scripts/concertino/gates.json, or, if that file is
# absent, the one beside this script. It never reads concertino.config.json.
#
# The command runs through `bash -c` in the caller's cwd, in the foreground.
# Its stdout and stderr go to one private file (not a pipe, so a background
# process the gate leaves behind cannot hold this script open) and are printed
# when the command ends. The exit status is the command's. A telemetry failure
# is reported on stderr and never changes it.
#
# CON-264: a gate that already passed on the same code in this run is not run
# again: the answer starts `REUSED <id>` and names the stored log. Every
# judgement (key, lookup, spot-check pick, report) is in lib/gate-records.cjs.
#
# --spot-check ends with one stdout line, and the caller acts on that line, not
# on the exit status: SPOT-CHECK PASS <id> | FAIL <id> ... | NONE | SKIPPED.
#
# CON-242: a gate marked `fullRun` runs only while this script holds one of the
# `fullRunLimit` slots shared by every worktree of the repository: a kernel lock
# (flock, through perl) on <main checkout>/.concertino/locks/full-run.<i>.lock,
# held on fd 9 until the script ends, however it ends. The gate command does not
# get fd 9, so a process it leaves behind keeps no slot. While all slots are
# taken, stderr says so and who holds them; there is no time limit. Lock files
# are never removed; their one line is information and decides nothing. A reused
# pass and an unmarked gate never wait. A marked gate whose command runs another
# marked gate through this script waits for itself at a limit of 1.
#
# Exit: the gate command's status (0 for a reused pass); 2 when nothing was run
# (usage, unknown id, missing or unreadable gate list, no temporary file, a slot
# lock that cannot be used, or a spot check with nothing recorded); 0 for a
# skipped spot check and --status.
# ===========================================================================

refuse() {
  echo "run-gate.sh: nothing run: $1" >&2
  exit 2
}

USAGE="usage: run-gate.sh [--fresh] <TICKET_ID> <gate-id> | --spot-check <TICKET_ID> | --status <TICKET_ID>"
MODE=run
case "${1:-}" in
  --fresh) MODE=fresh; shift ;;
  --spot-check) MODE=spot; shift ;;
  --status) MODE=status; shift ;;
  -*) refuse "$USAGE" ;;
esac
case "$MODE" in
  run|fresh) [ "$#" -eq 2 ] || refuse "$USAGE" ;;
  *) [ "$#" -eq 1 ] || refuse "$USAGE" ;;
esac
TICKET="$1"
GATE_ID="${2:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/now-ms.sh
source "${SCRIPT_DIR}/lib/now-ms.sh" || refuse "cannot source lib/now-ms.sh"
# shellcheck source=lib/git-child-env.sh
source "${SCRIPT_DIR}/lib/git-child-env.sh" || refuse "cannot source lib/git-child-env.sh"
# shellcheck source=lib/ticket-id.sh
source "${SCRIPT_DIR}/lib/ticket-id.sh" || refuse "cannot source lib/ticket-id.sh"
TICKET="$(ticket_id_canonical "$TICKET")" || refuse "could not read the ticket id"

# --- the gate list ----------------------------------------------------------
LIST="${SCRIPT_DIR}/gates.json"
MAIN=""
COMMON="$(git_child -C "$SCRIPT_DIR" rev-parse --git-common-dir 2>/dev/null)" || COMMON=""
if [ -n "$COMMON" ]; then
  case "$COMMON" in /*) ;; *) COMMON="${SCRIPT_DIR}/${COMMON}" ;; esac
  MAIN="$(cd "$(dirname "$COMMON")" 2>/dev/null && pwd)" || MAIN=""
  if [ -n "$MAIN" ] && [ -e "${MAIN}/scripts/concertino/gates.json" ]; then
    LIST="${MAIN}/scripts/concertino/gates.json"
  fi
fi
[ -e "$LIST" ] || refuse "no gate list at ${LIST} (run: concertino sync)"
RECORDS="${SCRIPT_DIR}/lib/gate-records.cjs"

if [ "$MODE" = status ]; then
  exec node "$RECORDS" status "$LIST" "$TICKET"
fi

OUT=""; CAND=""; MASKED=""; STATE=""
cleanup_files() { rm -f ${OUT:+"$OUT"} ${CAND:+"$CAND"} ${MASKED:+"$MASKED"} ${STATE:+"$STATE"}; }
trap cleanup_files EXIT
STATE="$(mktemp)" || refuse "cannot create a temporary file"

# --- spot check: the script chooses the gate --------------------------------
SPOT=0; SPOT_KIND=""
if [ "$MODE" = spot ]; then
  SPOT=1; SPOT_RC=0
  node "$RECORDS" spot "$LIST" "$TICKET" "$STATE" || SPOT_RC=$?
  case "$SPOT_RC" in
    0) ;;
    10) echo "SPOT-CHECK SKIPPED"; exit 0 ;;
    11) echo "SPOT-CHECK NONE"; exit 2 ;;
    *) refuse "cannot choose a gate to spot-check" ;;
  esac
  { IFS= read -r SPOT_KIND; IFS= read -r GATE_ID || [ -n "$GATE_ID" ]; } < "$STATE"
  MODE=fresh
fi

LOOKUP_RC=0
# First line: how many full-run slots there are, 0 for an unmarked gate. The
# rest: the command.
LOOKUP="$(node -e '
  const [file, id] = process.argv.slice(1);
  let gates, limit;
  try { ({ gates, fullRunLimit: limit } = JSON.parse(require("fs").readFileSync(file, "utf8"))); } catch (e) { process.exit(3); }
  if (!Array.isArray(gates)) process.exit(3);
  const gate = gates.find((g) => g && g.id === id);
  if (!gate || typeof gate.command !== "string" || !gate.command) process.exit(4);
  const slots = gate.fullRun !== true ? 0 : Number.isSafeInteger(limit) && limit >= 1 ? limit : 1;
  process.stdout.write(slots + "\n" + gate.command);
' "$LIST" "$GATE_ID")" || LOOKUP_RC=$?
case "$LOOKUP_RC" in
  0) ;;
  4) refuse "no gate with id '${GATE_ID}' in ${LIST}" ;;
  *) refuse "cannot read the gate list ${LIST}" ;;
esac
SLOTS="${LOOKUP%%$'\n'*}"
COMMAND="${LOOKUP#*$'\n'}"

# --- reuse, or run ----------------------------------------------------------
FRESH=0
[ "$MODE" = fresh ] && FRESH=1
# The command read above is handed on, so a sync between two reads of the list
# cannot file one command's result under another's key.
# `9>&-`: nothing a child leaves behind may keep the slot.
reuse_or_continue() {
  local rc=0
  node "$RECORDS" plan "$LIST" "$TICKET" "$GATE_ID" "$FRESH" "$STATE" "$COMMAND" 9>&- || rc=$?
  [ "$rc" -ne 10 ] || exit 0
}
reuse_or_continue

# --- a full-run slot ----------------------------------------------------------
# Takes the first free slot on fd 9. Returns 1 when all are held, with HOLDERS
# naming who holds them. Anything else that goes wrong runs nothing.
SLOT_FILE=""; HOLDERS=""
take_slot() {
  local i file rc line
  HOLDERS=""
  for (( i = 1; i <= SLOTS; i++ )); do
    file="${LOCK_DIR}/full-run.${i}.lock"
    # Appending: a waiter must not empty the holder's line.
    { exec 9>>"$file"; } 2>/dev/null || refuse "cannot open the slot lock ${file}"
    rc=0
    perl -e '
      use Fcntl qw(:flock);
      open(my $lock, ">>&=", 9) or exit 2;
      exit 0 if flock($lock, LOCK_EX | LOCK_NB);
      exit($!{EWOULDBLOCK} || $!{EAGAIN} ? 75 : 2);
    ' || rc=$?
    case "$rc" in
      0) SLOT_FILE="$file"; return 0 ;;
      75) ;;
      *) refuse "cannot lock ${file} (perl exit ${rc})" ;;
    esac
    line=""
    IFS= read -r line 2>/dev/null < "$file" || true
    HOLDERS="${HOLDERS}${HOLDERS:+; }${line:-unknown}"
    exec 9>&-
  done
  return 1
}

if [ "$SLOTS" -gt 0 ]; then
  [ -n "$MAIN" ] || refuse "no main checkout found for the full-run slot lock"
  command -v perl >/dev/null 2>&1 || refuse "perl is needed for the full-run slot lock"
  LOCK_DIR="${MAIN}/.concertino/locks"
  mkdir -p "$LOCK_DIR" 2>/dev/null || refuse "cannot create ${LOCK_DIR}"
  WAITED=0; NEXT_NOTE=0
  until take_slot; do
    # One more try before the first note: a holder that has only just taken the
    # slot has not written its line yet.
    if [ "$WAITED" -eq 0 ]; then WAITED=1; sleep 1; continue; fi
    if [ "$SECONDS" -ge "$NEXT_NOTE" ]; then
      echo "run-gate: ${GATE_ID}: waiting for a full-run slot (limit ${SLOTS}); nothing has run yet. Held by: ${HOLDERS}" >&2
      NEXT_NOTE=$(( SECONDS + 60 ))
    fi
    sleep 2
  done
  SINCE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  { printf 'ticket=%s gate=%s pid=%s since=%s\n' "$TICKET" "$GATE_ID" "$$" "$SINCE" > "$SLOT_FILE"; } 2>/dev/null || true
  if [ "$WAITED" -eq 1 ]; then
    echo "run-gate: slot taken, running now" >&2
    # The code may have changed during the wait: key what is about to run.
    reuse_or_continue
  fi
fi

# Only so this script survives long enough to report: bash runs the trap after
# the foreground child returns, and the child's status alone is the verdict.
INTERRUPTED=0
trap 'INTERRUPTED=1' TERM INT
OUT="$(mktemp)" || refuse "cannot create a temporary file"

printf 'run-gate: %s: %s\n' "$GATE_ID" "$COMMAND"
START_TS="$(now_ms)"
RC=0
bash -c "$COMMAND" >"$OUT" 2>&1 9>&- || RC=$?
DURATION_MS=$(( $(now_ms) - START_TS ))

# --- first_error ------------------------------------------------------------
# One line of the output, NULs stripped, then redacted, THEN truncated (a cut
# first could leave part of a secret the redactor no longer recognises). Any
# failure on the way records `exit <n>`, never unredacted text.
first_error() { # uses $CAND and $MASKED, made by the caller so the trap sees them
  local src rrc=0 text=""
  node -e '
    const fs = require("fs");
    const lines = fs.readFileSync(process.argv[1], "utf8").split(/\r?\n/)
      .map((l) => l.replace(/\0/g, "").trim()).filter(Boolean);
    const re = /^(not ok |FAIL\b|✖ |(Error|error|ERROR)\b|[A-Za-z]*(Error|Exception):|error\[)/;
    fs.writeFileSync(process.argv[2], lines.find((l) => re.test(l)) || lines[lines.length - 1] || "");
  ' "$OUT" "$CAND" || return 1
  [ -s "$CAND" ] || return 1
  node "${SCRIPT_DIR}/redact-secrets.cjs" "$CAND" "$MASKED" 2>/dev/null || rrc=$?
  case "$rrc" in
    0) src="$MASKED" ;;
    3) src="$CAND" ;;
    *) return 1 ;;
  esac
  text="$(node -e '
    const t = require("fs").readFileSync(process.argv[1], "utf8");
    process.stdout.write(Array.from(t).slice(0, 300).join(""));
  ' "$src")" || return 1
  [ -n "$text" ] || return 1
  printf '%s' "$text"
}

FIRST_ERROR=""
if [ "$RC" -ne 0 ]; then
  CAND="$(mktemp)" && MASKED="$(mktemp)" && FIRST_ERROR="$(first_error)"
  FIRST_ERROR="${FIRST_ERROR:-exit ${RC}}"
fi

# Recorded before the output is printed: a caller that closes the pipe early
# must not cost the event.
NOTE="$(node "$RECORDS" record "$LIST" "$TICKET" "$GATE_ID" "$RC" "$DURATION_MS" "$OUT" "$STATE" \
  "$FIRST_ERROR" "$INTERRUPTED" "$SPOT" "$COMMAND" 9>&-)" \
  || echo "run-gate.sh: gate.result for '${GATE_ID}' was not recorded; the gate's status is unchanged" >&2

cat "$OUT"
[ -z "$NOTE" ] || printf '%s\n' "$NOTE" >&2

if [ "$SPOT" -eq 1 ]; then
  # On its own line even when the output does not end with one.
  [ -z "$(tail -c 1 "$OUT")" ] || echo
  if [ "$RC" -eq 0 ] && [ "$INTERRUPTED" -eq 1 ]; then
    # No SPOT-CHECK line: the roles read that as "not done".
    echo "run-gate: spot check not done: the run was told to stop" >&2
  elif [ "$RC" -eq 0 ]; then
    echo "SPOT-CHECK PASS ${GATE_ID}"
  elif [ "$SPOT_KIND" = reusable ]; then
    echo "SPOT-CHECK FAIL ${GATE_ID} contradicts the pass recorded on this code"
  else
    echo "SPOT-CHECK FAIL ${GATE_ID} no reusable pass on this code"
  fi
fi
exit "$RC"
