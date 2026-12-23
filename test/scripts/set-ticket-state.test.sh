#!/usr/bin/env bash
# Shell tests for core/scripts/set-ticket-state.sh.
# Run: bash test/scripts/set-ticket-state.test.sh
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/scripts/set-ticket-state.sh"
# The defaults are under test, so an ambient setting must not reach the script.
unset CONCERTINO_TICKET_STATE_PUSH CONCERTINO_BASE_BRANCH CONCERTINO_BASE_REMOTE CONCERTINO_TICKET_LOCK_WAIT_SEC
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

echo "set-ticket-state.sh"

seed() {
  D="$(mktemp -d)"
  printf '%s\n' \
    '---' \
    'id: CON-12' \
    'title: A ticket' \
    'state: unstarted' \
    'priority: 2' \
    '---' \
    '' \
    '## Description' \
    '' \
    'Body text with a state: word that must not be rewritten.' \
    > "$D/CON-12.md"
}

# CRLF-terminated variant of seed(): every line, frontmatter and body alike,
# ends \r\n. lib/ui/tickets/local.js's FRONTMATTER_RE accepts \r?\n, so the
# store parses this fine — the write-back script must too.
seed_crlf() {
  D="$(mktemp -d)"
  printf '%s\r\n' \
    '---' \
    'id: CON-12' \
    'title: A ticket' \
    'state: unstarted' \
    'priority: 2' \
    '---' \
    '' \
    '## Description' \
    '' \
    'Body text with a state: word that must not be rewritten.' \
    > "$D/CON-12.md"
}

# CRLF ticket whose BODY has its own line starting literally with `state:` —
# the shape that exposes a closing-fence match too narrow to see \r: if the
# loop never recognises the closing `---\r` line, it keeps treating body
# lines as frontmatter and rewrites this one too.
seed_crlf_body_state() {
  D="$(mktemp -d)"
  printf '%s\r\n' \
    '---' \
    'id: CON-14' \
    'title: A ticket' \
    'state: unstarted' \
    'priority: 2' \
    '---' \
    '' \
    '## Notes' \
    '' \
    'state: this line starts with state: in the body' \
    > "$D/CON-14.md"
}

# --- happy path -------------------------------------------------------------
seed
OUT="$("$SCRIPT" "$D" CON-12 started)"; RC=$?
check "valid transition: exit 0"   "$RC"  "0"
check "valid transition: reports"  "$OUT" "OK CON-12 started"
check "valid transition: rewrote frontmatter" \
  "$(grep -c '^state: started$' "$D/CON-12.md")" "1"
check "valid transition: left the body alone" \
  "$(grep -c 'state: word that must not be rewritten' "$D/CON-12.md")" "1"
check "valid transition: title intact" \
  "$(grep -c '^title: A ticket$' "$D/CON-12.md")" "1"
rm -rf "$D"

# --- idempotence ------------------------------------------------------------
seed
"$SCRIPT" "$D" CON-12 completed >/dev/null
"$SCRIPT" "$D" CON-12 completed >/dev/null
check "idempotent: one state line" "$(grep -c '^state: ' "$D/CON-12.md")" "1"
check "idempotent: value is completed" "$(grep -c '^state: completed$' "$D/CON-12.md")" "1"
rm -rf "$D"

# --- all five states are accepted -------------------------------------------
seed
ALL_OK=0
for s in backlog unstarted started completed canceled; do
  "$SCRIPT" "$D" CON-12 "$s" >/dev/null 2>&1 || ALL_OK=1
done
check "all five states accepted" "$ALL_OK" "0"
rm -rf "$D"

# --- rejections -------------------------------------------------------------
seed
OUT="$("$SCRIPT" "$D" CON-12 in-review 2>&1)"; RC=$?
check "unknown state: exit 1"       "$RC" "1"
case "$OUT" in *"in-review"*) ok "unknown state: names the bad value";;
  *) bad "unknown state: names the bad value" "got [$OUT]";; esac
check "unknown state: file untouched" "$(grep -c '^state: unstarted$' "$D/CON-12.md")" "1"
rm -rf "$D"

seed
"$SCRIPT" "$D" CON-99 started >/dev/null 2>&1; RC=$?
check "missing ticket: exit 1" "$RC" "1"
rm -rf "$D"

seed
printf '%s\n' 'no frontmatter at all' > "$D/CON-13.md"
"$SCRIPT" "$D" CON-13 started >/dev/null 2>&1; RC=$?
check "no frontmatter: exit 1" "$RC" "1"
rm -rf "$D"

# --- CRLF tickets -------------------------------------------------------------
seed_crlf
OUT="$("$SCRIPT" "$D" CON-12 started)"; RC=$?
check "CRLF: exit 0"  "$RC"  "0"
check "CRLF: reports" "$OUT" "OK CON-12 started"
check "CRLF: rewrote frontmatter, CR preserved" \
  "$(grep -c $'^state: started\r$' "$D/CON-12.md")" "1"
check "CRLF: left the body alone" \
  "$(grep -c 'state: word that must not be rewritten' "$D/CON-12.md")" "1"
check "CRLF: body line still ends in CR" \
  "$(grep -c $'Body text with a state: word that must not be rewritten.\r$' "$D/CON-12.md")" "1"
check "CRLF: title intact" \
  "$(grep -c $'^title: A ticket\r$' "$D/CON-12.md")" "1"
rm -rf "$D"

# CRLF ticket with a body line starting `state:` — exercises the
# closing-fence \r blind spot directly: if the loop fails to recognise the
# closing `---\r`, this body line gets overwritten to `state: started` too,
# and the count below comes back 2 instead of 1.
seed_crlf_body_state
"$SCRIPT" "$D" CON-14 started >/dev/null
check "CRLF body-state-line: frontmatter rewritten" \
  "$(grep -c $'^state: started\r$' "$D/CON-14.md")" "1"
check "CRLF body-state-line: body line preserved verbatim" \
  "$(grep -c 'state: this line starts with state: in the body' "$D/CON-14.md")" "1"
rm -rf "$D"

# --- ticket id path traversal ------------------------------------------------
seed
OUTSIDE="$(mktemp -d)"
BAD_ID="../$(basename "$OUTSIDE")/pwned"
OUT="$("$SCRIPT" "$D" "$BAD_ID" started 2>&1)"; RC=$?
check "path traversal: exit 1" "$RC" "1"
case "$OUT" in *"$BAD_ID"*) ok "path traversal: names the bad value";;
  *) bad "path traversal: names the bad value" "got [$OUT]";; esac
check "path traversal: no file written outside tickets-dir" \
  "$([ -e "$OUTSIDE/pwned.md" ] && echo yes || echo no)" "no"
check "path traversal: original ticket untouched" \
  "$(grep -c '^state: unstarted$' "$D/CON-12.md")" "1"
rm -rf "$OUTSIDE"
rm -rf "$D"

seed
OUT="$("$SCRIPT" "$D" '..' started 2>&1)"; RC=$?
check "bare .. id: exit 1" "$RC" "1"
rm -rf "$D"

# --- canonical ticket shape (CON-44) ----------------------------------------
# This script used to carry its own looser id pattern that accepted dots — the
# one shape lib/ui/ticket.js singles out as breaking tmux's session:window.pane
# addressing. It now shares the canonical pattern with assert-phase.sh and
# friends (test/scripts/ticket-pattern.test.sh guards the five copies against
# drift); these cases prove the SCRIPT actually rejects/accepts accordingly,
# not just that the literal text matches.
seed
printf '%s\n' '---' 'title: Dotted' 'state: unstarted' '---' '' 'b' > "$D/CON-1.2.md"
OUT="$("$SCRIPT" "$D" 'CON-1.2' started 2>&1)"; RC=$?
check "dotted id: exit 1" "$RC" "1"
check "dotted id: the file is left untouched" \
  "$(grep -c '^state: unstarted$' "$D/CON-1.2.md")" "1"
case "$OUT" in *'CON-1.2'*) ok "dotted id: names the bad value";;
  *) bad "dotted id: names the bad value" "got [$OUT]";; esac
rm -rf "$D"

# A kebab-case slug is NOT a ticket id — the canonical shape must end in a
# digit. tickets/fix-login.md is the exact file the dashboard now refuses to
# list, so the write-back seam must refuse it too rather than disagreeing.
seed
printf '%s\n' '---' 'title: Slug' 'state: unstarted' '---' '' 'b' > "$D/fix-login.md"
OUT="$("$SCRIPT" "$D" 'fix-login' started 2>&1)"; RC=$?
check "kebab slug id: exit 1" "$RC" "1"
check "kebab slug id: the file is left untouched" \
  "$(grep -c '^state: unstarted$' "$D/fix-login.md")" "1"
rm -rf "$D"

# Conforming shapes the canonical pattern admits beyond TEAM-123 still work.
seed
printf '%s\n' '---' 'title: Underscored' 'state: unstarted' '---' '' 'b' > "$D/a_b_c-9.md"
OUT="$("$SCRIPT" "$D" 'a_b_c-9' completed 2>&1)"; RC=$?
check "underscored id: exit 0" "$RC" "0"
check "underscored id: rewritten" "$(grep -c '^state: completed$' "$D/a_b_c-9.md")" "1"
rm -rf "$D"

# --- no leftover temp files -------------------------------------------------
seed
"$SCRIPT" "$D" CON-12 started >/dev/null
check "no temp files left behind" "$(find "$D" -name '*.tmp*' | wc -l | tr -d ' ')" "0"
rm -rf "$D"

# =============================================================================
# CON-90: commit + best-effort push (local-ticket-state-durability).
#
# Every case above this point deliberately seeds a bare `mktemp -d` scratch
# dir with NO `git init` — that stays true unmodified, so those cases now
# exercise the "not a git working tree" no-op path (design.md Decision 4)
# implicitly. The cases below seed a REAL git repo instead.
# =============================================================================

write_ticket_file() {
  # $1 = full path to write CON-12.md-shaped content to.
  printf '%s\n' \
    '---' \
    'id: CON-12' \
    'title: A ticket' \
    'state: unstarted' \
    'priority: 2' \
    '---' \
    '' \
    '## Description' \
    '' \
    'Body text.' \
    > "$1"
}

# Seeds $D as a real git repo (repo root == tickets dir) on branch `main`,
# with CON-12.md already committed, and a throwaway identity scoped to this
# repo only (git config, not --global).
seed_git() {
  D="$(mktemp -d)"
  git -C "$D" init -q -b main
  git -C "$D" config user.email "concertino-test@example.invalid"
  git -C "$D" config user.name "Concertino Test"
  write_ticket_file "$D/CON-12.md"
  git -C "$D" add -- CON-12.md
  git -C "$D" commit -q -m "seed CON-12"
}

# --- commits the write when tickets-dir is a real git working tree ---------
seed_git
"$SCRIPT" "$D" CON-12 started >/dev/null
check "git repo: exactly one new commit" \
  "$(git -C "$D" log --oneline | wc -l | tr -d ' ')" "2"
check "git repo: commit touches only CON-12.md" \
  "$(git -C "$D" show --name-only --format= -1 | tr -d '[:space:]')" "CON-12.md"
check "git repo: working tree clean after commit" \
  "$(git -C "$D" status --porcelain)" ""
check "git repo: state actually rewritten" \
  "$(grep -c '^state: started$' "$D/CON-12.md")" "1"
rm -rf "$D"

# --- an unrelated uncommitted change is left exactly as it was -------------
seed_git
printf 'orig\n' > "$D/OTHER.md"
git -C "$D" add -- OTHER.md
git -C "$D" commit -q -m "seed OTHER"
printf 'orig\nchanged\n' > "$D/OTHER.md"
"$SCRIPT" "$D" CON-12 started >/dev/null 2>&1
check "unrelated file: still modified and uncommitted" \
  "$(git -C "$D" status --porcelain -- OTHER.md)" " M OTHER.md"
check "unrelated file: no ticket commit on a dirty checkout (CON-232)" \
  "$(git -C "$D" log -1 --format=%s)" "seed OTHER"
rm -rf "$D"

# =============================================================================
# CON-232: push is opt-in, the commit is conditional, writes are serialised.
# Every remote below is a local bare repository.
# =============================================================================

contains() { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1" "[$3] not in [$2]" ;; esac; }
commits()  { git -C "$1" rev-list --count HEAD; }
subject()  { git -C "$1" log -1 --format=%s; }
touched()  { git -C "$1" show --name-only --format= -1 | tr '\n' ' '; }

# Gives $D a local bare "origin" at $BARE holding the seed commit.
seed_remote() {
  BARE="$(mktemp -d)"
  git init -q --bare -b main "$BARE"
  git -C "$D" remote add origin "$BARE"
  git -C "$D" push -q origin HEAD:main
  SEED_TIP="$(git --git-dir="$BARE" rev-parse main)"
}

add_ticket() { # $1 = id; a second committed ticket in $D
  write_ticket_file "$D/$1.md"
  git -C "$D" add -- "$1.md"
  git -C "$D" commit -q -m "seed $1"
}

# --- default: no push, and nothing said about it -----------------------------
for setting in unset false TRUE 1; do
  seed_git; seed_remote
  if [ "$setting" = unset ]; then
    ERR="$("$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"
  else
    ERR="$(CONCERTINO_TICKET_STATE_PUSH="$setting" "$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"
  fi
  check "push $setting: committed locally" "$(subject "$D")" "tickets: CON-12 -> started"
  check "push $setting: the remote is unchanged" "$(git --git-dir="$BARE" rev-parse main)" "$SEED_TIP"
  check "push $setting: nothing on stderr" "$ERR" ""
  rm -rf "$D" "$BARE"
done

seed_git
ERR="$("$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"
check "no remote, default: nothing on stderr" "$ERR" ""
rm -rf "$D"

# --- opted in: push succeeds -------------------------------------------------
seed_git; seed_remote
ERR="$(CONCERTINO_TICKET_STATE_PUSH=true "$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"
check "push succeeds: remote branch has the new commit" \
  "$(git --git-dir="$BARE" log -1 --format=%s main)" "tickets: CON-12 -> started"
check "push succeeds: nothing on stderr" "$ERR" ""
rm -rf "$D" "$BARE"

# The opt-in as sync renders it: from .concertino.env beside the script.
seed_git; seed_remote
INSTALL="$(mktemp -d)"
mkdir -p "$INSTALL/lib"
cp "$SCRIPT" "$INSTALL/"
cp "$(dirname "$SCRIPT")/lib/ticket-state.sh" "$INSTALL/lib/"
printf "CONCERTINO_TICKET_STATE_PUSH=true\n" > "$INSTALL/.concertino.env"
"$INSTALL/set-ticket-state.sh" "$D" CON-12 started >/dev/null
check "opt-in from the env file beside the script: pushed" \
  "$(git --git-dir="$BARE" log -1 --format=%s main)" "tickets: CON-12 -> started"
rm -rf "$D" "$BARE" "$INSTALL"

seed_git
ERR="$(CONCERTINO_TICKET_STATE_PUSH=true "$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"; RC=$?
check "opted in, no remote: exit 0" "$RC" "0"
contains "opted in, no remote: one note" "$ERR" "no remote named origin"
check "opted in, no remote: committed" "$(subject "$D")" "tickets: CON-12 -> started"
rm -rf "$D"

# --- opted in: push is rejected (remote has moved ahead) ----------------------
seed_git; seed_remote
CLONE="$(mktemp -d)"
git clone -q -b main "$BARE" "$CLONE"
git -C "$CLONE" config user.email "concertino-test@example.invalid"
git -C "$CLONE" config user.name "Concertino Test"
printf 'divergent\n' > "$CLONE/DIVERGE.md"
git -C "$CLONE" add -- DIVERGE.md
git -C "$CLONE" commit -q -m "divergent commit"
git -C "$CLONE" push -q origin HEAD:main
check "push rejected: fixture's remote really moved" \
  "$(git --git-dir="$BARE" log -1 --format=%s main)" "divergent commit"
ERRFILE="$(mktemp)"
OUT="$(CONCERTINO_TICKET_STATE_PUSH=true "$SCRIPT" "$D" CON-12 started 2>"$ERRFILE")"; RC=$?
check "push rejected: exit 0" "$RC" "0"
check "push rejected: still reports OK" "$OUT" "OK CON-12 started"
check "push rejected: local commit still present" "$(subject "$D")" "tickets: CON-12 -> started"
check "push rejected: remote NOT force-pushed over" \
  "$(git --git-dir="$BARE" log -1 --format=%s main)" "divergent commit"
contains "push rejected: a stderr note was printed" "$(cat "$ERRFILE")" "did not land"
rm -rf "$D" "$BARE" "$CLONE"
rm -f "$ERRFILE"

# --- detached HEAD / off base: no commit, no push, a usable note -------------
for where in detached feature; do
  seed_git; seed_remote
  if [ "$where" = detached ]; then git -C "$D" checkout -q --detach
  else git -C "$D" checkout -q -b feature; fi
  OUT="$(CONCERTINO_TICKET_STATE_PUSH=true "$SCRIPT" "$D" CON-12 started 2>"$D.err")"; RC=$?
  ERR="$(cat "$D.err")"; rm -f "$D.err"
  check "$where: exit 0" "$RC" "0"
  check "$where: still reports OK" "$OUT" "OK CON-12 started"
  check "$where: file rewritten" "$(grep -c '^state: started$' "$D/CON-12.md")" "1"
  check "$where: no commit" "$(commits "$D")" "1"
  check "$where: the remote is unchanged" "$(git --git-dir="$BARE" rev-parse main)" "$SEED_TIP"
  contains "$where: note names the reason" "$ERR" "base branch main"
  # The printed command, run once back on the base branch, commits the write.
  git -C "$D" checkout -q main
  eval "${ERR##*on branch main: }" >/dev/null
  check "$where: the recovery command works" "$(subject "$D")" "tickets: CON-12 -> started"
  check "$where: recovery leaves a clean tree" "$(git -C "$D" status --porcelain)" ""
  rm -rf "$D" "$BARE"
done

# A configured base branch other than main is the one that commits.
seed_git
git -C "$D" checkout -q -b trunk
CONCERTINO_BASE_BRANCH=trunk "$SCRIPT" "$D" CON-12 started >/dev/null
check "base branch trunk: committed" "$(subject "$D")" "tickets: CON-12 -> started"
rm -rf "$D"

# --- another tracked change: no commit ----------------------------------------
for how in modified staged; do
  seed_git
  printf 'orig\n' > "$D/OTHER.md"
  git -C "$D" add -- OTHER.md
  git -C "$D" commit -q -m "seed OTHER"
  printf 'changed\n' > "$D/OTHER.md"
  [ "$how" = staged ] && git -C "$D" add -- OTHER.md
  BEFORE="$(git -C "$D" status --porcelain -- OTHER.md)"
  ERR="$("$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"; RC=$?
  check "other file $how: exit 0" "$RC" "0"
  check "other file $how: no commit" "$(commits "$D")" "2"
  check "other file $how: it is left as it was" "$(git -C "$D" status --porcelain -- OTHER.md)" "$BEFORE"
  check "other file $how: ticket rewritten" "$(grep -c '^state: started$' "$D/CON-12.md")" "1"
  contains "other file $how: note names the reason" "$ERR" "other uncommitted changes"
  rm -rf "$D"
done

# A ticket file edited beyond its state line is not a pending state write.
seed_git; add_ticket CON-13
printf 'a new paragraph\n' >> "$D/CON-13.md"
"$SCRIPT" "$D" CON-12 started >/dev/null 2>&1
check "another ticket's body edit: no commit" "$(subject "$D")" "seed CON-13"
rm -rf "$D"

# --- untracked files -----------------------------------------------------------
seed_git
printf 'x\n' > "$D/stray.txt"
"$SCRIPT" "$D" CON-12 started >/dev/null
check "unrelated untracked file: still commits" "$(subject "$D")" "tickets: CON-12 -> started"
rm -rf "$D"

seed_git
write_ticket_file "$D/CON-99.md"
ERR="$("$SCRIPT" "$D" CON-99 started 2>&1 >/dev/null)"; RC=$?
check "untracked ticket: exit 0" "$RC" "0"
check "untracked ticket: no commit" "$(commits "$D")" "1"
contains "untracked ticket: note names the reason" "$ERR" "not tracked"
eval "${ERR##*on branch main: }" >/dev/null
check "untracked ticket: the recovery command works" "$(subject "$D")" "tickets: CON-99 -> started"
rm -rf "$D"

# --- a later write after a skipped one ----------------------------------------
seed_git; add_ticket CON-13
git -C "$D" checkout -q -b feature
"$SCRIPT" "$D" CON-12 started >/dev/null 2>&1
git -C "$D" checkout -q main
"$SCRIPT" "$D" CON-13 started >/dev/null
check "after a skip, another ticket: commits its own file only" "$(touched "$D")" "CON-13.md "
check "after a skip, another ticket: the pending write stays pending" \
  "$(git -C "$D" status --porcelain)" " M CON-12.md"
"$SCRIPT" "$D" CON-12 completed >/dev/null
check "after a skip, same ticket: committed" "$(subject "$D")" "tickets: CON-12 -> completed"
check "after a skip, same ticket: tree clean" "$(git -C "$D" status --porcelain)" ""
rm -rf "$D"

# A staged pending write is ignored too, and stays staged.
seed_git; add_ticket CON-13
"$SCRIPT" "$D" CON-13 backlog >/dev/null
git -C "$D" reset -q --soft HEAD~1
"$SCRIPT" "$D" CON-12 started >/dev/null
check "staged pending write: the other ticket commits alone" "$(touched "$D")" "CON-12.md "
check "staged pending write: still staged" "$(git -C "$D" status --porcelain)" "M  CON-13.md"
rm -rf "$D"

# Nothing to commit, nothing to say.
seed_git
printf 'x\n' > "$D/OTHER.md"; git -C "$D" add -- OTHER.md
ERR="$("$SCRIPT" "$D" CON-12 unstarted 2>&1 >/dev/null)"
check "same state on a dirty checkout: no note" "$ERR" ""
rm -rf "$D"

# --- an inherited GIT_DIR (a git hook) does not redirect the write ------------
seed_git; DECOY="$D"
seed_git
GIT_DIR="$DECOY/.git" "$SCRIPT" "$D" CON-12 started >/dev/null 2>&1
check "inherited GIT_DIR: committed in the ticket's repository" "$(subject "$D")" "tickets: CON-12 -> started"
check "inherited GIT_DIR: the other repository is untouched" "$(commits "$DECOY")" "1"
rm -rf "$D" "$DECOY"

# --- a failed commit says what git said ----------------------------------------
seed_git
: > "$D/.git/index.lock"
ERR="$("$SCRIPT" "$D" CON-12 started 2>&1 >/dev/null)"; RC=$?
check "commit fails: exit 0" "$RC" "0"
contains "commit fails: the note carries git's own message" "$ERR" "index.lock"
rm -rf "$D"

# --- the lock ------------------------------------------------------------------
seed_git
: > "$D/.git/concertino-ticket-state.lock"
OUT="$(CONCERTINO_TICKET_LOCK_WAIT_SEC=1 "$SCRIPT" "$D" CON-12 started 2>&1)"; RC=$?
check "lock held: exit 1" "$RC" "1"
contains "lock held: names the lock" "$OUT" "concertino-ticket-state.lock"
check "lock held: ticket unchanged" "$(git -C "$D" status --porcelain)" ""
check "lock held: not stolen" "$([ -e "$D/.git/concertino-ticket-state.lock" ] && echo yes)" "yes"
rm "$D/.git/concertino-ticket-state.lock"
"$SCRIPT" "$D" CON-12 started >/dev/null
check "lock released after success" "$([ -e "$D/.git/concertino-ticket-state.lock" ] && echo held || echo free)" "free"
printf '%s\n' '---' 'title: no state line' '---' > "$D/CON-13.md"
"$SCRIPT" "$D" CON-13 started >/dev/null 2>&1
check "lock released after a failure" "$([ -e "$D/.git/concertino-ticket-state.lock" ] && echo held || echo free)" "free"
# One lock for every worktree of the repository.
LINKED="$(mktemp -d)/wt"
git -C "$D" worktree add -q -b linked "$LINKED" main
: > "$D/.git/concertino-ticket-state.lock"
CONCERTINO_TICKET_LOCK_WAIT_SEC=1 "$SCRIPT" "$LINKED" CON-12 completed >/dev/null 2>&1; RC=$?
check "lock held: a linked worktree is blocked too" "$RC" "1"
rm -rf "$D" "$(dirname "$LINKED")"

# A writer waits for the holder rather than failing.
seed_git
: > "$D/.git/concertino-ticket-state.lock"
CONCERTINO_TICKET_LOCK_WAIT_SEC=30 "$SCRIPT" "$D" CON-12 started >/dev/null 2>&1 &
WRITER=$!
sleep 1
check "lock held: the writer has not written yet" "$(grep -c '^state: unstarted$' "$D/CON-12.md")" "1"
rm "$D/.git/concertino-ticket-state.lock"
wait "$WRITER"; RC=$?
check "lock released: the waiting writer succeeds" "$RC/$(subject "$D")" "0/tickets: CON-12 -> started"
rm -rf "$D"

# The lock must not lean on mkdir(1) failing for an existing directory: uutils
# mkdir 0.10.0 (Ubuntu 26.04) checks, then creates, and reports success when
# another process made the directory in between, so two writers both held it.
# The function below is that lost race, made certain.
LIB="$(dirname "$SCRIPT")/lib/ticket-state.sh"
seed_git
OUT="$(CONCERTINO_TICKET_LOCK_WAIT_SEC=1 bash -c '
  mkdir() { command mkdir -p "$@"; }
  . "$1"
  ts_lock_acquire "$2" || { echo "first refused"; exit; }
  ( TS_LOCK_FILE=""; ts_lock_acquire "$2" 2>/dev/null && echo "two holders" || echo "second refused" )
' _ "$LIB" "$D")"
check "lock: exclusive even when mkdir succeeds on an existing directory" "$OUT" "second refused"
rm -rf "$D"

# And with the system's own tools: many acquisitions, never two holders.
seed_git
for w in 1 2 3; do
  bash -c '
    . "$1"
    for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
      ts_lock_acquire "$2" || { echo refused; exit; }
      [ -e "$2/inside" ] && echo overlap
      : > "$2/inside"; sleep 0.02; rm -f "$2/inside"
      echo taken
      ts_lock_release
    done
  ' _ "$LIB" "$D" > "$D.$w" 2>&1 &
done
wait
check "lock stress: every acquisition succeeded" "$(cat "$D".[123] | grep -c '^taken$')" "45"
check "lock stress: never two holders" "$(cat "$D".[123] | grep -v '^taken$')" ""
rm -rf "$D" "$D".[123]

# Concurrent writers for different tickets.
seed_git; add_ticket CON-13; add_ticket CON-14
PIDS=""
for t in CON-12 CON-13 CON-14; do
  "$SCRIPT" "$D" "$t" started >/dev/null 2>"$D/.git/writer-$t.err" &
  PIDS="$PIDS $!"
done
FAILED=0
for p in $PIDS; do wait "$p" || FAILED=$((FAILED+1)); done
# A writer that exits 0 without committing says why only here.
check "concurrent writers: none printed a note" "$(cat "$D"/.git/writer-*.err)" ""
check "concurrent writers: all succeed" "$FAILED" "0"
check "concurrent writers: one commit each" "$(commits "$D")" "6"
check "concurrent writers: each commit is one file" \
  "$(git -C "$D" log -3 --name-only --format= | grep . | sort | tr '\n' ' ')" "CON-12.md CON-13.md CON-14.md "
check "concurrent writers: tree clean" "$(git -C "$D" status --porcelain)" ""
rm -rf "$D"

# --- REQUIRED regression (design.md Decision 2): relative <tickets-dir> ----
# Mirrors the orchestrator's actual production call shape exactly:
# `set-ticket-state.sh tickets "$TICKET_ID" started` with cwd = the repo
# root. A naive `git -C "$DIR" add -- "$FILE"` implementation (reusing the
# already-$DIR-prefixed $FILE variable as the pathspec) fails here with
# "pathspec 'tickets/CON-12.md' did not match any files" because -C tickets
# already changed the root the pathspec resolves against — this case is the
# only one in this file that can catch that defect; every other case above
# uses an absolute mktemp -d path and would pass either way.
REPO="$(mktemp -d)"
git -C "$REPO" init -q -b main
git -C "$REPO" config user.email "concertino-test@example.invalid"
git -C "$REPO" config user.name "Concertino Test"
mkdir -p "$REPO/tickets"
write_ticket_file "$REPO/tickets/CON-12.md"
git -C "$REPO" add -- tickets/CON-12.md
git -C "$REPO" commit -q -m "seed CON-12"
OUT="$(cd "$REPO" && "$SCRIPT" tickets CON-12 started)"; RC=$?
check "relative tickets-dir: exit 0" "$RC" "0"
check "relative tickets-dir: reports OK" "$OUT" "OK CON-12 started"
check "relative tickets-dir: commit landed" \
  "$(git -C "$REPO" log -1 --format=%s)" "tickets: CON-12 -> started"
check "relative tickets-dir: commit touches only tickets/CON-12.md" \
  "$(git -C "$REPO" show --name-only --format= -1 | tr -d '[:space:]')" "tickets/CON-12.md"
check "relative tickets-dir: working tree clean after commit" \
  "$(git -C "$REPO" status --porcelain)" ""
rm -rf "$REPO"

echo "  ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
