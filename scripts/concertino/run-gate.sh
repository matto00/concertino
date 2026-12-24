#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/run-gate.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# run-gate.sh — run one configured verification gate and record its result.
#
# Usage:
#   run-gate.sh <TICKET_ID> <gate-id>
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
# Exit: the gate command's status; 2 when nothing was run (usage, unknown id,
# missing or unreadable gate list, no temporary file).
# ===========================================================================

refuse() {
  echo "run-gate.sh: nothing run: $1" >&2
  exit 2
}

[ "$#" -eq 2 ] || refuse "usage: run-gate.sh <TICKET_ID> <gate-id>"
TICKET="$1"
GATE_ID="$2"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/now-ms.sh
source "${SCRIPT_DIR}/lib/now-ms.sh" || refuse "cannot source lib/now-ms.sh"
# shellcheck source=lib/git-child-env.sh
source "${SCRIPT_DIR}/lib/git-child-env.sh" || refuse "cannot source lib/git-child-env.sh"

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

# --- run --------------------------------------------------------------------
OUT=""; CAND=""; MASKED=""
cleanup_files() { rm -f ${OUT:+"$OUT"} ${CAND:+"$CAND"} ${MASKED:+"$MASKED"}; }
trap cleanup_files EXIT
# Only so this script survives long enough to report: bash runs the trap after
# the foreground child returns, and the child's status alone is the verdict.
trap ':' TERM INT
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

FIELDS=("ticket=${TICKET}" "gate=${GATE_ID}")
if [ "$RC" -eq 0 ]; then
  FIELDS+=("status=pass" "duration_ms=${DURATION_MS}")
else
  FIRST_ERROR=""
  CAND="$(mktemp)" && MASKED="$(mktemp)" && FIRST_ERROR="$(first_error)"
  FIELDS+=("status=fail" "duration_ms=${DURATION_MS}" "first_error=${FIRST_ERROR:-exit ${RC}}")
fi

# Recorded before the output is printed: a caller that closes the pipe early
# must not cost the event.
if ! "${SCRIPT_DIR}/emit-event.sh" gate.result "${FIELDS[@]}" >/dev/null; then
  echo "run-gate.sh: gate.result for '${GATE_ID}' was not recorded; the gate's status is unchanged" >&2
fi

cat "$OUT"
exit "$RC"
