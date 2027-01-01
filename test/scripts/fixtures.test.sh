#!/usr/bin/env bash
# fixtures.sh — the per-run fixture ledger (CON-157).
#
# Hermetic: a temp git repo with two real linked worktrees, and a directory of
# files as the datastore (`delete`/`exists`/`probe` are tiny scripts over it).
# No network and no database. FIXTURES_SRC points the suite at another copy of
# core/scripts, which is how a mutated copy is shown to turn it red.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR CONCERTINO_WORKTREE_PATH CONCERTINO_ROLE

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="${FIXTURES_SRC:-$ROOT/core/scripts}"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
# CON-217: both search the output run() saved (or the file given as $3).
OUTF="$(mktemp)"
has()  { assert_has "$1" "$2" "${3:-$OUTF}"; }
hasnt(){ assert_lacks "$1" "$2" "${3:-$OUTF}"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
there(){ if [ -e "$STORE/$2/$3" ]; then ok "$1"; else bad "$1" "missing from datastore: $2 $3"; fi; }
gone() { if [ -e "$STORE/$2/$3" ]; then bad "$1" "still in datastore: $2 $3"; else ok "$1"; fi; }

echo "fixtures.sh (per-run fixture ledger)"

git_q() { git -c user.email=t@t.com -c user.name=t "$@" >/dev/null 2>&1; }

# A fresh project: main checkout, worktrees for CON-1 and CON-2, a datastore.
new_project() {
  BASE="$(mktemp -d)"
  MAIN="$BASE/main"; STORE="$BASE/store"; BIN="$BASE/bin"
  WT1="$MAIN/.concertino/worktrees/task/a/CON-1"
  WT2="$MAIN/.concertino/worktrees/task/b/CON-2"
  mkdir -p "$MAIN/scripts/concertino/lib" "$STORE" "$BIN"
  git init -q "$MAIN"
  cp "$SRC/fixtures.sh" "$MAIN/scripts/concertino/"
  cp "$SRC/lib/fixtures-ledger.cjs" "$SRC/lib/git-child-env.sh" "$SRC/lib/ticket-id.cjs" "$MAIN/scripts/concertino/lib/"
  chmod +x "$MAIN/scripts/concertino/fixtures.sh"
  printf '.concertino/\nscripts/concertino/.concertino.env\n' > "$MAIN/.gitignore"
  git -C "$MAIN" add -A >/dev/null
  git_q -C "$MAIN" commit -m init
  git_q -C "$MAIN" worktree add -b task/a/CON-1 "$WT1"
  git_q -C "$MAIN" worktree add -b task/b/CON-2 "$WT2"

  cat > "$BIN/exists" <<EOF
if [ -e "$STORE/\$CONCERTINO_FIXTURE_KIND/\$CONCERTINO_FIXTURE_ID" ]; then echo present; else echo absent; fi
EOF
  # Refuses to delete an item something else still refers to, like a foreign key.
  cat > "$BIN/delete" <<EOF
if grep -rqxF "\$CONCERTINO_FIXTURE_ID" "$STORE"; then echo "still referenced" >&2; exit 1; fi
rm -f "$STORE/\$CONCERTINO_FIXTURE_KIND/\$CONCERTINO_FIXTURE_ID"
EOF
  # Rows the project can attribute to the ticket: those listed for it.
  cat > "$BIN/probe" <<EOF
f="$BASE/attributed-\$CONCERTINO_TICKET_ID"
[ -f "\$f" ] || exit 0
while IFS=\$'\t' read -r k i; do [ -e "$STORE/\$k/\$i" ] && printf '%s\t%s\n' "\$k" "\$i"; done < "\$f"
exit 0
EOF
  write_env
}

# write_env [NAME=value ...] — the config `concertino sync` would render into
# the MAIN checkout only. With no argument: delete and exists.
write_env() {
  local envf="$MAIN/scripts/concertino/.concertino.env"
  : > "$envf"
  [ "$#" -gt 0 ] || set -- "CONCERTINO_DEVDATA_DELETE=bash $BIN/delete" "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists"
  local kv
  for kv in "$@"; do printf '%s=%q\n' "${kv%%=*}" "${kv#*=}" >> "$envf"; done
}

with_probe() {
  write_env "CONCERTINO_DEVDATA_DELETE=bash $BIN/delete" "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists" \
    "CONCERTINO_DEVDATA_PROBE=bash $BIN/probe" "$@"
}

make_row() { mkdir -p "$STORE/$1"; printf '%s' "${3:-}" > "$STORE/$1/$2"; }
attribute() { printf '%s\t%s\n' "$2" "$3" >> "$BASE/attributed-$1"; }

# run <dir> <args...>: fixtures.sh from that checkout. Sets OUT and RC.
run() {
  local dir="$1"; shift
  OUT="$(cd "$dir" && ./scripts/concertino/fixtures.sh "$@" 2>&1)"; RC=$?
  printf '%s\n' "$OUT" > "$OUTF"
}
ledger() { al_run cat "$MAIN/.concertino/runs/$1/fixtures.tsv"; }

# --- red arm first: a sweep that has never found residue proves nothing ------
new_project
write_env "CONCERTINO_DEVDATA_DELETE=true" "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists"
make_row user u1
run "$WT1" record CON-1 created user u1
check "record exits 0" "$RC" 0
run "$WT1" teardown CON-1
check "red arm: a delete that does nothing fails teardown" "$RC" 1
has "red arm: the left id is printed" "REMAINING user u1: still present after delete"
has "red arm: result is fail" "RESULT fixtures=fail created=1 removed=0 absent=0 remaining=1"
there "red arm: the row is still there" user u1
run "$WT1" check CON-1
check "check fails on a left fixture" "$RC" 1
has "check names it" "REMAINING user u1"

# --- the clean run ----------------------------------------------------------
write_env
run "$WT1" teardown CON-1
check "clean run passes" "$RC" 0
has "clean run counts" "RESULT fixtures=pass created=1 removed=1 absent=0 remaining=0 exempt=0 modified=0 unrecorded=0"
gone "clean run: the row is removed" user u1
run "$WT1" teardown CON-1
has "teardown is idempotent" "RESULT fixtures=pass created=1 removed=0 absent=1 remaining=0"

# --- check deletes and writes nothing ---------------------------------------
new_project
make_row user u1; make_row user u2
run "$WT1" record CON-1 created user u1
run "$WT1" record CON-1 created user u2
rm "$STORE/user/u2"
before="$(ledger CON-1)"
run "$WT1" check CON-1
has "check reports present and absent" "created=2 removed=0 absent=1 remaining=1"
there "check deletes nothing" user u1
check "check writes nothing" "$(ledger CON-1)" "$before"

# --- FK-like ordering ---------------------------------------------------------
new_project
# The child is recorded FIRST, so newest-first deletes the parent first and is
# refused; the next pass succeeds.
make_row pipeline p1; make_row step s1 p1
run "$WT1" record CON-1 created step s1
run "$WT1" record CON-1 created pipeline p1
run "$WT1" teardown CON-1
check "delete refused on the first pass still passes" "$RC" 0
has "the refusal was printed" "delete of pipeline p1 failed"
has "both removed" "created=2 removed=2 absent=0 remaining=0"

# --- another run's rows ------------------------------------------------------
new_project
make_row user mine; make_row user theirs
run "$WT1" record CON-1 created user mine
run "$WT2" record CON-2 created user theirs
run "$WT1" teardown CON-1
check "run 1 teardown passes" "$RC" 0
gone "run 1 removed its own row" user mine
there "run 2's row survives run 1's teardown (second live worktree)" user theirs
run "$WT2" teardown CON-2
check "run 2 teardown passes" "$RC" 0
gone "run 2 removed its own row" user theirs

# --- id reuse after another run removed it -----------------------------------
new_project
make_row user u1
run "$WT1" record CON-1 created user u1
run "$WT1" teardown CON-1
make_row user u1
run "$WT2" record CON-2 created user u1
run "$WT1" teardown CON-1
check "the finished run does not claim the reused id" "$RC" 0
there "the finished run leaves the reused id alone" user u1
run "$WT2" teardown CON-2
check "the later run deletes the reused id" "$RC" 0
gone "reused id removed" user u1

# --- two live claims, and release ---------------------------------------------
new_project
make_row user shared
run "$WT1" record CON-1 created user shared
run "$WT2" record CON-2 created user shared
run "$WT1" teardown CON-1
check "two live claims: run 1 fails" "$RC" 1
has "two live claims: the other ticket is named" "also claimed by CON-2"
run "$WT2" teardown CON-2
check "two live claims: run 2 fails" "$RC" 1
there "two live claims: nothing is deleted" user shared
run "$WT2" release CON-2 user shared
check "release without a reason is refused" "$RC" 2
run "$WT2" release CON-2 user shared "CON-1 made it"
check "release with a reason" "$RC" 0
run "$WT2" teardown CON-2
check "after release the releasing run passes" "$RC" 0
has "release is printed by later runs" "RELEASED user shared: CON-1 made it"
there "release does not delete" user shared
run "$WT1" teardown CON-1
check "after release the owner removes it" "$RC" 0
gone "removed by the owner" user shared
run "$WT1" release CON-1 user shared "nothing to drop"
check "release with no live claim is refused" "$RC" 2

# A damaged line in another run's ledger that names the id counts as a claim.
new_project
make_row user u1
run "$WT1" record CON-1 created user u1
mkdir -p "$MAIN/.concertino/runs/CON-2"
printf 'creat\tuser\tu1\n' > "$MAIN/.concertino/runs/CON-2/fixtures.tsv"
run "$WT1" teardown CON-1
check "a damaged other ledger naming the id fails closed" "$RC" 1
there "and the row is not deleted" user u1

# --- linked worktree, config only in the main checkout; command directory -----
new_project
[ ! -f "$WT1/scripts/concertino/.concertino.env" ] && ok "the worktree has no env file" || bad "the worktree has no env file" "found one"
write_env "CONCERTINO_DEVDATA_DELETE=rm -f $STORE/user/\$CONCERTINO_FIXTURE_ID; pwd -P > $BASE/cwd" \
  "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists"
make_row user u1
run "$WT1" record CON-1 created user u1
run "$WT1" teardown CON-1
check "config is read from the main checkout" "$RC" 0
check "commands run from the worktree" "$(cat "$BASE/cwd")" "$(cd "$WT1" && pwd -P)"
make_row user u2
run "$MAIN" record CON-1 created user u2
run "$MAIN" teardown CON-1
check "from the main checkout the ticket's worktree is still found" "$(cat "$BASE/cwd")" "$(cd "$WT1" && pwd -P)"
make_row user u3
run "$MAIN" record CON-1 created user u3
git_q -C "$MAIN" worktree remove --force "$WT1"
run "$MAIN" teardown CON-1
check "with the worktree gone, the main checkout is used" "$(cat "$BASE/cwd")" "$(cd "$MAIN" && pwd -P)"

# --- ticket case --------------------------------------------------------------
new_project
make_row user u1
run "$WT1" record con-1 created user u1
[ -f "$MAIN/.concertino/runs/CON-1/fixtures.tsv" ] && ok "a lower-case ticket writes the upper-case ledger" || bad "a lower-case ticket writes the upper-case ledger" "missing"
run "$WT1" teardown con-1
has "a lower-case ticket reads it back" "created=1 removed=1"

# --- unrecorded rows and probe ------------------------------------------------
new_project
with_probe
make_row user ghost; attribute CON-1 user ghost
run "$WT1" teardown CON-1
check "an unrecorded row with an empty ledger fails" "$RC" 1
has "the unrecorded id is printed" "UNRECORDED user ghost"
there "probe output is never deleted" user ghost
rm "$STORE/user/ghost"
run "$WT1" teardown CON-1
check "probe configured, empty ledger, empty probe" "$RC" 0
has "that is pass, not none" "RESULT fixtures=pass"

make_row user u1; attribute CON-1 user u1
run "$WT1" record CON-1 created user u1
run "$WT1" check CON-1
has "check ran to its result" "RESULT fixtures=fail"
hasnt "a claimed probed id is not unrecorded in check" "UNRECORDED"
run "$WT1" teardown CON-1
check "a claimed probed id is removed" "$RC" 0

# A released id that probe still returns does not fail for ever.
make_row user kept; attribute CON-1 user kept
run "$WT1" record CON-1 created user kept
run "$WT1" release CON-1 user kept "seed row"
run "$WT1" teardown CON-1
check "released and still probed: passes" "$RC" 0
has "released and still probed: not unrecorded" "unrecorded=0"

printf 'CONCERTINO\n' > "$BASE/bad-probe"
with_probe "CONCERTINO_DEVDATA_PROBE=cat $BASE/bad-probe"
run "$WT1" teardown CON-1
check "a malformed probe line fails" "$RC" 1
with_probe "CONCERTINO_DEVDATA_PROBE=exit 3"
run "$WT1" teardown CON-1
check "a broken probe fails" "$RC" 1
has "and says so" "probe failed: exit status 3"

# --- modified, exempt, none, broken exists, no config -------------------------
new_project
make_row user old
run "$WT1" record CON-1 modified user old "changed email"
run "$WT1" record CON-1 created user old
check "promoting a modified item to created is refused" "$RC" 2
run "$WT1" teardown CON-1
check "a modified entry does not fail" "$RC" 0
has "modified is listed" "MODIFIED user old (unknown: changed email) not reverted"
has "with no created entry and no probe: none" "RESULT fixtures=none created=0 removed=0 absent=0 remaining=0 exempt=0 modified=1"
there "a modified item is untouched" user old

new_project
write_env "CONCERTINO_DEVDATA_DELETE=bash $BIN/delete" "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists" \
  'CONCERTINO_DEVDATA_EXEMPT=[{"kind":"audit","reason":"append-only log"}]'
make_row audit a1
run "$WT1" record CON-1 created audit a1
run "$WT1" teardown CON-1
check "an exempt item passes" "$RC" 0
has "exempt is named with its reason" "EXEMPT audit a1: append-only log"
there "an exempt item is not deleted" audit a1

for answer in "echo maybe" "exit 1" "echo absent; exit 1" "true"; do
  new_project
  write_env "CONCERTINO_DEVDATA_DELETE=bash $BIN/delete" "CONCERTINO_DEVDATA_EXISTS=$answer"
  make_row user u1
  run "$WT1" record CON-1 created user u1
  run "$WT1" teardown CON-1
  check "exists answering [$answer] fails" "$RC" 1
  there "and nothing is deleted [$answer]" user u1
done

new_project
rm "$MAIN/scripts/concertino/.concertino.env"
make_row user u1
run "$WT1" record CON-1 created user u1
run "$WT1" teardown CON-1
check "created items with no project commands fail" "$RC" 1
has "the missing config is named" "devData.delete and devData.exists are not configured"
OUT="$(cd "$WT1" && CONCERTINO_DEVDATA_DELETE=true CONCERTINO_DEVDATA_EXISTS='echo absent' ./scripts/concertino/fixtures.sh teardown CON-1 2>&1)"; RC=$?
check "inherited devData variables are ignored" "$RC" 1
run "$WT1" teardown CON-9
check "nothing recorded and no config: none, exit 0" "$RC" 0
has "none" "RESULT fixtures=none"

# --- closed stdin and bounded timeout ------------------------------------------
new_project
write_env "CONCERTINO_DEVDATA_DELETE=cat > $BASE/stdin; rm -f $STORE/user/\$CONCERTINO_FIXTURE_ID" \
  "CONCERTINO_DEVDATA_EXISTS=bash $BIN/exists"
make_row user u1
run "$WT1" record CON-1 created user u1
OUT="$(cd "$WT1" && echo leaked | ./scripts/concertino/fixtures.sh teardown CON-1 2>&1)"; RC=$?
check "teardown with piped stdin passes" "$RC" 0
check "project commands get closed stdin" "$(al_run cat "$BASE/stdin")" ""

write_env "CONCERTINO_DEVDATA_DELETE=true" "CONCERTINO_DEVDATA_EXISTS=sleep 60" "CONCERTINO_DEVDATA_TIMEOUT=1"
make_row user u2
run "$WT1" record CON-1 created user u2
started=$(date +%s)
run "$WT1" teardown CON-1
check "a hung command fails" "$RC" 1
has "it is reported as a timeout" "timed out after 1s"
[ $(( $(date +%s) - started )) -lt 30 ] && ok "and it is bounded" || bad "and it is bounded" "took too long"

# --- invalid records ------------------------------------------------------------
new_project
run "$WT1" record CON-1 created 'bad kind' x
check "a malformed kind is refused" "$RC" 2
run "$WT1" record CON-1 created user $'a\tb'
check "a tab in an id is refused" "$RC" 2
run "$WT1" record CON-1 created user $'a\nb'
check "a newline in an id is refused" "$RC" 2
run "$WT1" record CON-1 created user x $'a\tnote'
check "a tab in a note is refused" "$RC" 2
run "$WT1" record CON-1 removed user x
check "an operation other than created|modified is refused" "$RC" 2
run "$WT1" record '../x-1' created user x
check "a ticket that is not ticket-shaped is refused" "$RC" 3
[ ! -e "$MAIN/.concertino/runs" ] && ok "a refused record writes nothing" || bad "a refused record writes nothing" "$(ls "$MAIN/.concertino/runs")"

# Ids are data, never command text.
new_project
evil='$(touch '"$BASE"'/pwned)'
make_row user u1
run "$WT1" record CON-1 created user "$evil"
run "$WT1" teardown CON-1
[ ! -e "$BASE/pwned" ] && ok "an id is never spliced into the command" || bad "an id is never spliced into the command" "it ran"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
