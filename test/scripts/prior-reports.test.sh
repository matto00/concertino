#!/usr/bin/env bash
# Shell tests for core/scripts/prior-reports.sh (CON-199).
# Run: bash test/scripts/prior-reports.test.sh
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/scripts/prior-reports.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1

echo "prior-reports.sh"

ERR="$(mktemp)"
OUT_FILE="$(mktemp)"
run() { "$SCRIPT" "$@" >"$OUT_FILE" 2>"$ERR"; RC=$?; }

# --- no report yet: count=0 is a success ------------------------------------
D="$(mktemp -d)"
run "$D" skeptic-design
check "no reports: exit 0"  "$RC" "0"
check "no reports: count=0" "$(cat "$OUT_FILE")" "READY count=0"

# --- one report: full bytes and path ----------------------------------------
printf '## Report\n\n  indented\ttab, $VAR `tick` \\n literal\n\ntrailing blank\n\n' > "$D/skeptic-design-1.md"
run "$D" skeptic-design
check "one report: exit 0" "$RC" "0"
EXPECTED="$(mktemp)"
{
  echo "READY count=1"
  echo "===== BEGIN $D/skeptic-design-1.md ====="
  cat "$D/skeptic-design-1.md"
  echo "===== END $D/skeptic-design-1.md ====="
} > "$EXPECTED"
if cmp -s "$EXPECTED" "$OUT_FILE"; then ok "one report: output is the file's bytes, unchanged"
else bad "one report: output is the file's bytes, unchanged" "$(diff "$EXPECTED" "$OUT_FILE")"; fi

# --- no trailing newline: END still starts its own line ----------------------
printf 'last line without newline' > "$D/skeptic-design-1.md"
run "$D" skeptic-design
{
  echo "READY count=1"
  echo "===== BEGIN $D/skeptic-design-1.md ====="
  echo "last line without newline"
  echo "===== END $D/skeptic-design-1.md ====="
} > "$EXPECTED"
if cmp -s "$EXPECTED" "$OUT_FILE"; then ok "no trailing newline: one newline added before END"
else bad "no trailing newline: one newline added before END" "$(diff "$EXPECTED" "$OUT_FILE")"; fi

# --- numeric order, and only matching names ----------------------------------
for n in 2 10 9; do printf 'round %s\n' "$n" > "$D/skeptic-design-$n.md"; done
printf 'final\n'   > "$D/skeptic-final-1.md"
printf 'eval\n'    > "$D/evaluation-1.md"
printf 'notes\n'   > "$D/skeptic-design-notes.md"
printf 'backup\n'  > "$D/skeptic-design-3.md.bak"
printf 'suffix\n'  > "$D/skeptic-design-4-copy.md"
mkdir "$D/nested"; printf 'nested\n' > "$D/nested/skeptic-design-5.md"
run "$D" skeptic-design
check "ordering: exit 0" "$RC" "0"
check "ordering: count=4" "$(head -n 1 "$OUT_FILE")" "READY count=4"
check "ordering: 1, 2, 9, 10" \
  "$(sed -n 's#^===== BEGIN .*/\(.*\) =====$#\1#p' "$OUT_FILE" | tr '\n' ' ')" \
  "skeptic-design-1.md skeptic-design-2.md skeptic-design-9.md skeptic-design-10.md "
check "other names are not printed" \
  "$(grep -cE '^(final|eval|notes|backup|suffix|nested)$' "$OUT_FILE")" "0"
rm -rf "$D"

# --- failures: non-zero, FAIL on stderr, nothing on stdout -------------------
expect_fail() {
  check "$1: exit non-zero"   "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
  check "$1: nothing on stdout" "$(al_file_bytes "$OUT_FILE")" "0"
  check "$1: FAIL on stderr"  "$(al_grep_count "$ERR" -e '^FAIL ')" "1"
}

D="$(mktemp -d)"
printf 'round 1\n' > "$D/skeptic-design-1.md"

run "$D/does-not-exist" skeptic-design
expect_fail "missing dir"

run "$D" skeptic-final
expect_fail "unknown kind"

run "$D"
expect_fail "missing argument"

: > "$D/skeptic-design-2.md"
run "$D" skeptic-design
expect_fail "empty report after a good one"
rm -f "$D/skeptic-design-2.md"

ln -s "$D/gone" "$D/skeptic-design-2.md"
run "$D" skeptic-design
expect_fail "dangling symlink"
rm -f "$D/skeptic-design-2.md"

mkdir "$D/skeptic-design-2.md"
run "$D" skeptic-design
expect_fail "directory named like a report"
rmdir "$D/skeptic-design-2.md"

if [ "$(id -u)" -ne 0 ]; then
  printf 'round 2\n' > "$D/skeptic-design-2.md"
  chmod 000 "$D/skeptic-design-2.md"
  run "$D" skeptic-design
  expect_fail "unreadable report"
  chmod 644 "$D/skeptic-design-2.md"

  chmod 000 "$D"
  run "$D" skeptic-design
  expect_fail "unreadable dir"
  chmod 755 "$D"
fi
rm -rf "$D"
rm -f "$ERR" "$OUT_FILE" "$EXPECTED"

echo
echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
