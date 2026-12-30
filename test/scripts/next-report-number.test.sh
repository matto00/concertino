#!/usr/bin/env bash
# Shell tests for core/scripts/next-report-number.sh.
# Run: bash test/scripts/next-report-number.test.sh
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/scripts/next-report-number.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

echo "next-report-number.sh"

# --- empty dir: first report is number 1 -----------------------------------
D="$(mktemp -d)"
OUT="$("$SCRIPT" "$D" evaluation)"
RC=$?
check "empty dir: exit 0"            "$RC"  "0"
check "empty dir: READY number=1"    "$OUT" "READY number=1 path=${D}/evaluation-1.md"
rm -rf "$D"

# --- existing -1/-2: next report continues at 3 -----------------------------
D="$(mktemp -d)"
touch "$D/evaluation-1.md" "$D/evaluation-2.md"
OUT="$("$SCRIPT" "$D" evaluation)"
RC=$?
check "existing 1,2: exit 0"           "$RC"  "0"
check "existing 1,2: READY number=3"   "$OUT" "READY number=3 path=${D}/evaluation-3.md"
rm -rf "$D"

# --- numbering is independent per kind --------------------------------------
D="$(mktemp -d)"
touch "$D/evaluation-1.md" "$D/evaluation-2.md" "$D/evaluation-3.md"
touch "$D/skeptic-design-1.md"
touch "$D/skeptic-final-1.md" "$D/skeptic-final-2.md"
OUT_EVAL="$("$SCRIPT" "$D" evaluation)"
OUT_SD="$("$SCRIPT" "$D" skeptic-design)"
OUT_SF="$("$SCRIPT" "$D" skeptic-final)"
check "independent numbering: evaluation continues at 4" \
  "$OUT_EVAL" "READY number=4 path=${D}/evaluation-4.md"
check "independent numbering: skeptic-design continues at 2" \
  "$OUT_SD" "READY number=2 path=${D}/skeptic-design-2.md"
check "independent numbering: skeptic-final continues at 3" \
  "$OUT_SF" "READY number=3 path=${D}/skeptic-final-3.md"
rm -rf "$D"

# --- missing change dir fails without printing a READY line ----------------
D="$(mktemp -d)"
OUT="$("$SCRIPT" "$D/does-not-exist" evaluation 2>/tmp/next-report-number-test-err)"
RC=$?
check "missing dir: exit non-zero"  "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "missing dir: no READY line"  "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "missing dir: FAIL on stderr" "$(grep -c '^FAIL' /tmp/next-report-number-test-err)" "1"
rm -f /tmp/next-report-number-test-err
rm -rf "$D"

# --- unreadable change dir fails ---------------------------------------------
if [ "$(id -u)" -ne 0 ]; then
  D="$(mktemp -d)"
  chmod 000 "$D"
  OUT="$("$SCRIPT" "$D" evaluation 2>/tmp/next-report-number-test-err)"
  RC=$?
  check "unreadable dir: exit non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
  check "unreadable dir: no READY line" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
  check "unreadable dir: FAIL on stderr" "$(grep -c '^FAIL' /tmp/next-report-number-test-err)" "1"
  chmod 755 "$D"
  rm -f /tmp/next-report-number-test-err
  rm -rf "$D"
else
  echo "  skip unreadable-dir case (running as root)"
fi

# --- unknown kind fails ------------------------------------------------------
D="$(mktemp -d)"
OUT="$("$SCRIPT" "$D" bogus-kind 2>/tmp/next-report-number-test-err)"
RC=$?
check "unknown kind: exit non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "unknown kind: no READY line" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "unknown kind: FAIL on stderr" "$(grep -c '^FAIL' /tmp/next-report-number-test-err)" "1"
rm -f /tmp/next-report-number-test-err
rm -rf "$D"

# --- unexpected pre-existing target fails loudly instead of colliding ------
# The scan can never legitimately produce this state (a matching file whose
# number is at or above the computed NEXT would have raised HIGHEST past it).
# To exercise the safety re-check anyway, this fabricates exactly that
# "impossible" state by sourcing the script with `basename` stubbed out so
# the scan loop fails to recognise a file that genuinely already sits at the
# computed target path — the same effect a scan/regex bug would have, without
# needing an actual bug or a timing race to reproduce it.
D="$(mktemp -d)"
touch "$D/evaluation-1.md"
OUT="$(
  basename() { echo "not-a-match.md"; }
  set -- "$D" evaluation
  source "$SCRIPT" 2>/tmp/next-report-number-test-err
)"
RC=$?
check "unexpected pre-existing target: exit non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "unexpected pre-existing target: no READY line" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "unexpected pre-existing target: FAIL on stderr" "$(grep -c '^FAIL' /tmp/next-report-number-test-err)" "1"
check "unexpected pre-existing target: existing file untouched" \
  "$([ -f "$D/evaluation-1.md" ] && echo yes || echo no)" "yes"
rm -f /tmp/next-report-number-test-err
rm -rf "$D"

# --- CON-256: the evidence store and archived folders count ------------------
# A hook running this suite would otherwise redirect every fixture `git`.
unset -v $(compgen -v GIT_) 2>/dev/null || true
PERSIST="$(dirname "$SCRIPT")/persist-evidence.sh"
ERR="$(mktemp)"

# mk_repo: a main checkout $M with a linked worktree $W; $E is run T-1's
# evidence store (not created).
mk_repo() {
  M="$(cd "$(mktemp -d)" && pwd -P)"
  git -C "$M" init -q
  git -C "$M" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m init
  W="$M/.concertino/worktrees/w"
  git -C "$M" worktree add -q "$W" -b lane
  E="$M/.concertino/runs/T-1/evidence"
}
put() { mkdir -p "$(dirname "$1")"; printf '%s\n' "${2:-report}" > "$1"; }
# next <label> <change-dir> <kind> <number>
next() {
  local out; out="$("$SCRIPT" "$2" "$3" 2>"$ERR")"
  check "$1" "$out" "READY number=$4 path=$2/$3-$4.md"
}
# refused <label> <change-dir> <text the FAIL line must hold>
refused() {
  local out rc
  out="$("$SCRIPT" "$2" evaluation 2>"$ERR")"; rc=$?
  check "$1: exit non-zero"  "$([ "$rc" -ne 0 ] && echo yes || echo no)" "yes"
  check "$1: no READY line"  "$(printf '%s' "$out" | grep -c '^READY')" "0"
  check "$1: FAIL names it"  "$(grep '^FAIL' "$ERR" | grep -c -F -- "$3")" "1"
}

mk_repo
C="$W/openspec/changes/my-change"; mkdir -p "$C"
next "no runs folder: number 1" "$C" evaluation 1
mkdir -p "$M/.concertino/runs/T-2"
next "run with no evidence folder: number 1" "$C" evaluation 1
put "$E/openspec/changes/my-change/evaluation-3.md"
next "evidence N=3, empty worktree: 4" "$C" evaluation 4
check "relative change dir: 4" "$(cd "$W" && "$SCRIPT" openspec/changes/my-change evaluation)" \
  "READY number=4 path=openspec/changes/my-change/evaluation-4.md"
next "another kind does not count" "$C" skeptic-final 1
put "$E/openspec/changes/other/evaluation-7.md"
put "$E/openspec/changes/not-my-change/evaluation-7.md"
put "$E/myopenspec/changes/my-change/evaluation-7.md"
put "$E/openspec/changes/my-change/sub/evaluation-7.md"
put "$E/evaluation-7.md"
next "other folders do not count" "$C" evaluation 4
put "$E/.concertino/worktrees/x/openspec/changes/my-change/evaluation-5.md"
next "a doubled evidence path counts" "$C" evaluation 6
put "$C/evaluation-8.md"
next "a higher report in the worktree wins" "$C" evaluation 9
mkdir -p "$M/openspec/changes/my-change"
next "from the main checkout" "$M/openspec/changes/my-change" evaluation 6
OUT="$(GIT_DIR="$M/nowhere" "$SCRIPT" "$C" evaluation 2>"$ERR")"
check "an inherited GIT_DIR is ignored" "$OUT" "READY number=9 path=$C/evaluation-9.md"

mk_repo
C="$W/openspec/changes/my-change"; put "$C/evaluation-1.md" first
(cd "$W" && "$PERSIST" T-1 "$C/evaluation-1.md" --no-clobber >/dev/null 2>"$ERR")
check "persist: exit 0" "$?" "0"
rm "$C/evaluation-1.md"
next "persisted and removed report 1: 2" "$C" evaluation 2
put "$C/evaluation-1.md" different
(cd "$W" && "$PERSIST" T-1 "$C/evaluation-1.md" --no-clobber >/dev/null 2>"$ERR")
check "persist still refuses a different file" "$?" "1"

mk_repo
C="$W/openspec/changes/c2"; mkdir -p "$C"
put "$W/openspec/changes/archive/2026-01-02-c2/skeptic-final-1.md"
next "archived in the worktree: 2" "$C" skeptic-final 2
put "$E/openspec/changes/archive/2026-01-03-c2/skeptic-design-4.md"
next "archived in the store: 5" "$C" skeptic-design 5
A="$W/openspec/changes/archive/2026-01-02-c2"
put "$E/openspec/changes/c2/evaluation-2.md"
next "archived change dir counts the live evidence: 3" "$A" evaluation 3
next "archived change dir counts another archive day" "$A" skeptic-design 5
rm -rf "$C"
put "$W/openspec/changes/archive/2026-01-02-c2/evaluation-6.md"
mkdir -p "$W/openspec/changes/archive/2026-01-09-c2"
next "archive sibling counts with no live folder" "$W/openspec/changes/archive/2026-01-09-c2" evaluation 7

if [ "$(id -u)" -ne 0 ]; then
  mk_repo
  C="$W/openspec/changes/my-change"; mkdir -p "$C"
  put "$E/openspec/changes/my-change/evaluation-3.md"
  for d in "$M/.concertino/runs" "$M/.concertino/runs/T-1" "$E" "$E/openspec/changes"; do
    for mode in 000 300 600; do
      chmod "$mode" "$d"
      refused "mode $mode on ${d#"$M"/}" "$C" "${d#"$M"/}"
      chmod 755 "$d"
    done
  done
  next "control: readable again" "$C" evaluation 4
  # .concertino holds the worktree too, so this one uses the main checkout.
  mkdir -p "$M/openspec/changes/my-change"
  chmod 600 "$M/.concertino"
  refused "unsearchable .concertino" "$M/openspec/changes/my-change" ".concertino"
  chmod 755 "$M/.concertino"
  put "$E/openspec/changes/archive/2026-01-02-my-change/evaluation-1.md"
  chmod 000 "$E/openspec/changes/archive"
  refused "unreadable archive folder in the store" "$C" "evidence/openspec/changes/archive"
  chmod 755 "$E/openspec/changes/archive"
  put "$W/openspec/changes/archive/2026-01-02-my-change/evaluation-1.md"
  for d in "$W/openspec/changes/archive" "$W/openspec/changes/archive/2026-01-02-my-change"; do
    chmod 000 "$d"
    refused "unreadable ${d#"$W"/} in the tree" "$C" "${d#"$W"/}"
    chmod 755 "$d"
  done
else
  echo "  skip unreadable-store cases (running as root)"
fi

mk_repo
C="$W/openspec/changes/my-change"; mkdir -p "$C"
ln -s "$M/gone" "$M/.concertino/runs"
refused "runs is a link that cannot be followed" "$C" ".concertino/runs"

D="$(mktemp -d)"
echo "gitdir: $D/nowhere" > "$D/.git"
mkdir "$D/c"
refused "unresolvable repository" "$D/c" "main checkout"
rm -f "$ERR"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
