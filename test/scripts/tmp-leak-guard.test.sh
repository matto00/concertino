#!/usr/bin/env bash
# CON-181 guard: every test/*.test.js file, and every test/scripts/*.test.sh
# file, that creates a temp directory/file must route it through the shared
# cleanup mechanism -- test/support/tmp.js's mkTmpDir() for node tests,
# test/scripts/lib/tmp-scratch.sh for shell tests -- rather than calling
# fs.mkdtempSync(os.tmpdir(), ...) / bare `mktemp` directly and leaking it.
#
# This is a static (lint-style) check rather than a live "run the suite
# twice and diff $TMPDIR" measurement, because the latter would double the
# suite's runtime on every `npm test` invocation. See CON-181's PR body for
# the one-time live before/after count that proves the actual fix works;
# this guard exists to keep it working by construction going forward.
#
# Mutation-failable: delete any one of the fixes this checks for (e.g. drop
# `mkTmpDir` from one test file and call fs.mkdtempSync(os.tmpdir(), ...)
# directly again, or drop a shell test's `. lib/tmp-scratch.sh` source line)
# and this test goes red.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ok   $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }

echo "tmp-leak-guard (CON-181)"

# --- node --test files: no raw fs.mkdtempSync(os.tmpdir(), ...) -----------
# test/support/tmp.js itself legitimately calls the raw form once (it's the
# thing everything else routes through) -- exclude it from the scan.
RAW_HITS="$(grep -rl "mkdtempSync(path\.join(os\.tmpdir()" "$ROOT/test" --include='*.test.js' 2>/dev/null || true)"
if [ -z "$RAW_HITS" ]; then
  ok "no test/*.test.js file calls fs.mkdtempSync(os.tmpdir(), ...) directly (all route through mkTmpDir)"
else
  bad "no test/*.test.js file calls fs.mkdtempSync(os.tmpdir(), ...) directly (all route through mkTmpDir)" \
      "found raw mkdtempSync(os.tmpdir()) in: $RAW_HITS"
fi

# --- node --test files that DO create temp dirs must require the helper ---
MISSING_REQUIRE=""
for f in "$ROOT"/test/*.test.js; do
  if grep -q "mkTmpDir(" "$f" && ! grep -q "require('\./support/tmp')" "$f"; then
    MISSING_REQUIRE="$MISSING_REQUIRE $f"
  fi
done
if [ -z "$MISSING_REQUIRE" ]; then
  ok "every test/*.test.js file calling mkTmpDir() requires test/support/tmp"
else
  bad "every test/*.test.js file calling mkTmpDir() requires test/support/tmp" \
      "missing require in:$MISSING_REQUIRE"
fi

# --- shell test files that use mktemp must source the scratch-TMPDIR lib --
MISSING_SOURCE=""
for f in "$ROOT"/test/scripts/*.test.sh; do
  base="$(basename "$f")"
  [ "$base" = "tmp-leak-guard.test.sh" ] && continue
  if grep -q "mktemp" "$f" && ! grep -q "lib/tmp-scratch\.sh" "$f"; then
    MISSING_SOURCE="$MISSING_SOURCE $f"
  fi
done
if [ -z "$MISSING_SOURCE" ]; then
  ok "every test/scripts/*.test.sh file using mktemp sources lib/tmp-scratch.sh"
else
  bad "every test/scripts/*.test.sh file using mktemp sources lib/tmp-scratch.sh" \
      "missing source in:$MISSING_SOURCE"
fi

# --- every shell test that sources the scratch lib must actually schedule
# removal of $CON181_SCRATCH_TMPDIR -- either by calling con181_cleanup_scratch
# (directly via `trap con181_cleanup_scratch EXIT`, or from inside an
# existing cleanup/restore handler), or by folding $CON181_SCRATCH_TMPDIR
# into an existing `trap 'rm -rf ...' EXIT` string. Sourcing the lib alone
# only redirects TMPDIR; it does not by itself schedule removal.
MISSING_ARM=""
for f in "$ROOT"/test/scripts/*.test.sh; do
  base="$(basename "$f")"
  [ "$base" = "tmp-leak-guard.test.sh" ] && continue
  if grep -q "lib/tmp-scratch\.sh" "$f" \
     && ! grep -q "con181_cleanup_scratch" "$f" \
     && ! grep -q 'CON181_SCRATCH_TMPDIR"'"'"' EXIT' "$f"; then
    MISSING_ARM="$MISSING_ARM $f"
  fi
done
if [ -z "$MISSING_ARM" ]; then
  ok "every file sourcing lib/tmp-scratch.sh also schedules its removal"
else
  bad "every file sourcing lib/tmp-scratch.sh also schedules its removal" \
      "sources but never removes CON181_SCRATCH_TMPDIR in:$MISSING_ARM"
fi

# --- CON-368: nothing under test/ makes a folder around TMPDIR ---------------
# test/run.js gives each file its own TMPDIR and removes it, so a folder is
# left only when it is made somewhere else. These are the ordinary ways: a /tmp
# path given to the call, or TMPDIR changed to /tmp or dropped. Every file
# counts, helpers and fixtures too; comment lines do not. A process started with
# a hand-built environment is not visible here. This file is left out: it has to
# write the forbidden forms down.
Q="[\"'\`]"
AROUND=(
  "(mktemp|mkdir)([[:space:]][^;&|]*)?([[:space:]\"'=]|[[:space:]]-p)/tmp(/|[\"' );]|\$)"
  "mk(d?temp|dir)(Sync)?\\([[:space:]]*$Q/tmp([^[:alnum:]_-]|\$)"
  "join\\([[:space:]]*$Q/tmp([^[:alnum:]_-]|\$)"
  "(^|[^[:alnum:]_])TMPDIR[\"']?\\]?[[:space:]]*[:=][[:space:]]*$Q?/tmp([^[:alnum:]_-]|\$)"
  "unset[[:space:]]([^;&|]*[[:space:]])?TMPDIR([^[:alnum:]_]|\$)"
  "delete[[:space:]]([^;]*[^[:alnum:]_;])?TMPDIR([^[:alnum:]_]|\$)"
  "(-u[[:space:]]*|--unset[= ]|$Q-u$Q,[[:space:]]*$Q)TMPDIR([^[:alnum:]_]|\$)"
)
around_tmpdir() {  # <dir> : prints file:line:text of each offending line
  local args=() p
  for p in "${AROUND[@]}"; do args+=(-e "$p"); done
  grep -rnIE "${args[@]}" "$1" --exclude=tmp-leak-guard.test.sh \
    | grep -vE '^[^:]+:[0-9]+:[[:space:]]*(#|//|\*([[:space:]/]|$))'
}

. "$ROOT/test/scripts/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

BAD_LINES=(
  'd=$(mktemp -d /tmp/x.XXXXXX)'
  'd=$(mktemp -d -p /tmp)'
  'd=$(mktemp -d -p/tmp)'
  'd=$(mktemp -d --tmpdir=/tmp)'
  'mkdir -p "/tmp/x"'
  'mkdir /tmp/x'
  "fs.mkdtempSync('/tmp/x-');"
  'fs.mkdirSync(`/tmp/x-${process.pid}`);'
  "const d = path.join('/tmp', 'x');"
  'unset TMPDIR'
  'unset FOO TMPDIR; mktemp -d'
  'TMPDIR=/tmp mktemp -d'
  'export TMPDIR="/tmp/x"'
  "const env = { TMPDIR: '/tmp' };"
  "process.env.TMPDIR = '/tmp';"
  'delete env.TMPDIR;'
  "delete process.env['TMPDIR'];"
  'env -u TMPDIR mktemp -d'
  'env --unset=TMPDIR mktemp -d'
  "spawnSync('env', ['-u', 'TMPDIR', 'sh']);"
  '*) mkdir /tmp/x ;;'
)
GOOD_LINES=(
  'S="$(mktemp -d "${TMPDIR:-/tmp}/concertino-test-scratch.XXXXXX")"'
  'd=$(mktemp -d); mkdir -p "$d/tmp"'
  'mkdir -p "$d"; cat /tmp/x'
  'TMPDIR="$SCRATCH" run'
  "const env = { TMPDIR: mkTmpDir('x-') };"
  "const ref = { root: '/tmp' };"
  'delete env.TMUX_TMPDIR; unset TMUX_TMPDIR'
  '  # mktemp -d /tmp/x in a comment'
  '  // unset TMPDIR in a comment'
  '   * unset TMPDIR in a block comment'
)
mkdir "$TMPDIR/bad" "$TMPDIR/good"
for i in "${!BAD_LINES[@]}"; do printf '%s\n' "${BAD_LINES[$i]}" > "$TMPDIR/bad/$i"; done
for i in "${!GOOD_LINES[@]}"; do printf '%s\n' "${GOOD_LINES[$i]}" > "$TMPDIR/good/$i"; done

MISSED=""
for i in "${!BAD_LINES[@]}"; do
  around_tmpdir "$TMPDIR/bad/$i" >/dev/null || MISSED="$MISSED [${BAD_LINES[$i]}]"
done
if [ -z "$MISSED" ]; then
  ok "the check catches each of ${#BAD_LINES[@]} ways around TMPDIR"
else
  bad "the check catches each of ${#BAD_LINES[@]} ways around TMPDIR" "missed:$MISSED"
fi
HITS="$(around_tmpdir "$TMPDIR/good")"
if [ -z "$HITS" ]; then
  ok "the check accepts ${#GOOD_LINES[@]} allowed lines"
else
  bad "the check accepts ${#GOOD_LINES[@]} allowed lines" "flagged: $HITS"
fi

SCANNED="$(find "$ROOT/test" -type f | wc -l)"
HITS="$(around_tmpdir "$ROOT/test")"
if [ -z "$HITS" ] && [ "$SCANNED" -gt 100 ]; then
  ok "no file under test/ ($SCANNED files) makes a folder around TMPDIR"
else
  bad "no file under test/ ($SCANNED files) makes a folder around TMPDIR" "$HITS"
fi

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
