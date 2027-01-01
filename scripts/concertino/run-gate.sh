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
# Exit: the gate command's status (0 for a reused pass); 2 when nothing was run
# (usage, unknown id, missing or unreadable gate list, no temporary file, or a
# spot check with nothing recorded); 0 for a skipped spot check and --status.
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
COMMAND="$(node -e '
  const [file, id] = process.argv.slice(1);
  let gates;
  try { gates = JSON.parse(require("fs").readFileSync(file, "utf8")).gates; } catch (e) { process.exit(3); }
  if (!Array.isArray(gates)) process.exit(3);
  const gate = gates.find((g) => g && g.id === id);
  if (!gate || typeof gate.command !== "string" || !gate.command) process.exit(4);
  process.stdout.write(gate.command);
' "$LIST" "$GATE_ID")" || LOOKUP_RC=$?
case "$LOOKUP_RC" in
  0) ;;
  4) refuse "no gate with id '${GATE_ID}' in ${LIST}" ;;
  *) refuse "cannot read the gate list ${LIST}" ;;
esac

# --- reuse, or run ----------------------------------------------------------
FRESH=0
[ "$MODE" = fresh ] && FRESH=1
PLAN_RC=0
# The command read above is handed on, so a sync between two reads of the list
# cannot file one command's result under another's key.
node "$RECORDS" plan "$LIST" "$TICKET" "$GATE_ID" "$FRESH" "$STATE" "$COMMAND" || PLAN_RC=$?
[ "$PLAN_RC" -eq 10 ] && exit 0

# Only so this script survives long enough to report: bash runs the trap after
# the foreground child returns, and the child's status alone is the verdict.
INTERRUPTED=0
trap 'INTERRUPTED=1' TERM INT
OUT="$(mktemp)" || refuse "cannot create a temporary file"

printf 'run-gate: %s: %s\n' "$GATE_ID" "$COMMAND"
START_TS="$(now_ms)"
RC=0
bash -c "$COMMAND" >"$OUT" 2>&1 || RC=$?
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
  "$FIRST_ERROR" "$INTERRUPTED" "$SPOT" "$COMMAND")" \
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
