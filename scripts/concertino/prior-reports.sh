#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/prior-reports.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# prior-reports.sh — print every earlier review report of one kind, verbatim,
# in round order.
#
# Usage: prior-reports.sh <change-dir> <kind>
#   <kind> is: skeptic-design
#
# Why this exists (CON-199): a round-N design skeptic used to learn of earlier
# objections only through the orchestrator, which is the party that was
# refuted. An argument it left out was never ruled on. The skeptic runs this
# itself, so the report bytes come from disk.
#
# Scans <change-dir> (non-recursive) for names matching ^<kind>-([0-9]+)\.md$
# (the rule next-report-number.sh uses), sorted numerically.
#
# On success prints `READY count=<n>` and then, per report:
#   ===== BEGIN <path> =====
#   <the file's bytes, unchanged; a newline is added if the last one is missing>
#   ===== END <path> =====
# and exits 0. `count=0` is a success.
#
# On failure prints `FAIL <reason>` to stderr, nothing on stdout, and exits
# non-zero: missing or unreadable <change-dir>, unknown <kind>, or a matching
# file that is empty or cannot be read. Every file is checked before anything
# is printed, so a failure never leaves a partial list.
# ===========================================================================

fail() {
  echo "FAIL $1" >&2
  exit 1
}

[ "$#" -eq 2 ] || fail "usage: prior-reports.sh <change-dir> <kind>"
CHANGE_DIR="$1"
KIND="$2"

case "$KIND" in
  skeptic-design) ;;
  *) fail "unknown kind \"${KIND}\" (expected: skeptic-design)" ;;
esac

if [ ! -d "$CHANGE_DIR" ] || [ ! -r "$CHANGE_DIR" ] || [ ! -x "$CHANGE_DIR" ]; then
  fail "change directory missing or unreadable: ${CHANGE_DIR}"
fi

MATCHES=()
for f in "$CHANGE_DIR"/"$KIND"-*.md; do
  # -L keeps a dangling symlink in the list, so it fails below.
  [ -e "$f" ] || [ -L "$f" ] || continue
  base="${f##*/}"
  [[ "$base" =~ ^${KIND}-([0-9]+)\.md$ ]] || continue
  [ -f "$f" ] && [ -r "$f" ] || fail "report unreadable: ${f}"
  [ -s "$f" ] || fail "report empty: ${f}"
  # 10# so a zero-padded number is not read as octal.
  MATCHES+=("$((10#${BASH_REMATCH[1]})) ${base}")
done

echo "READY count=${#MATCHES[@]}"
[ "${#MATCHES[@]}" -gt 0 ] || exit 0

while read -r _ base; do
  path="${CHANGE_DIR}/${base}"
  echo "===== BEGIN ${path} ====="
  cat -- "$path" || fail "report unreadable: ${path}"
  # The END marker must start its own line.
  [ "$(tail -c 1 -- "$path" | wc -l)" -eq 1 ] || echo
  echo "===== END ${path} ====="
done < <(printf '%s\n' "${MATCHES[@]}" | sort -n -k1,1)
