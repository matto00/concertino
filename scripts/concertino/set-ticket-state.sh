#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/set-ticket-state.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# set-ticket-state.sh — set a local ticket's state.
#
# CON-44. The status write-back seam for ticketProvider.kind "local": the
# orchestrator under that provider has Bash and no MCP tools, and this repo
# puts every state mutation behind a canonical script rather than letting an
# agent hand-roll it (see emit-event.sh, persist-evidence.sh).
#
# Usage:
#   set-ticket-state.sh <tickets-dir> <TICKET_ID> <state>
#
# <tickets-dir> exists only so this script's own test suite
# (test/scripts/set-ticket-state.test.sh) can exercise it against an
# isolated mktemp -d scratch directory, never to let production choose a
# different tickets location — the design doc's Decision 3 documents this
# as a deliberate exception, and the only production call site
# (lib/cli/render.js's rendered orchestrator prose) always passes the
# literal string "tickets". See
# docs/superpowers/specs/2026-08-07-local-ticket-provider-design.md.
#
# <state> is one of: backlog unstarted started completed canceled
# — Linear's own state.type vocabulary, shared so both providers agree.
#
# Rewrites ONLY the `state:` line inside the leading `---` frontmatter block.
# A `state:` occurring in the body is never touched. Writes via a temp file
# and rename so a crash mid-write leaves the previous file intact, the same
# discipline lib/ui/cache.js#write uses.
#
# CRLF-safe: lib/ui/tickets/local.js's FRONTMATTER_RE accepts `\r?\n` line
# endings, so this script has to accept and preserve them too, rather than
# rejecting a CRLF ticket the store itself parses fine. `read -r` leaves any
# trailing \r attached to `$line` (it only strips the \n delimiter), so every
# passed-through line already carries the file's own ending; the one line
# this script GENERATES (the rewritten `state:` line) explicitly re-appends
# the same \r so a CRLF file is not silently downgraded to mixed endings.
#
# CON-232: inside a git working tree the check, write, commit and push run
# under one per-repository lock. The rewrite is committed (that one file only)
# when the checkout is on the base branch (CONCERTINO_BASE_BRANCH, default
# main), is clean apart from other pending state writes, and tracks the ticket
# file; otherwise the file is left uncommitted and a stderr note says why. It
# is pushed only when CONCERTINO_TICKET_STATE_PUSH is exactly `true`
# (ticketProvider.pushStateChanges, default false).
#
# Exit 0 with `OK <id> <state>` on success; exit 1 with a message on stderr
# for a missing file, an unknown state, a malformed <TICKET_ID>, a file with no
# frontmatter `state:` line to rewrite, or a lock that stays held (nothing is
# changed then). The orchestrator treats a non-zero exit exactly as it treats
# any other FAIL -> BLOCKER.
# ===========================================================================

STATES="backlog unstarted started completed canceled"

die() { echo "set-ticket-state: $*" >&2; exit 1; }

[ "$#" -eq 3 ] || die "usage: set-ticket-state.sh <tickets-dir> <TICKET_ID> <state>"

DIR="$1"
ID="$2"
STATE="$3"

case " $STATES " in
  *" $STATE "*) ;;
  *) die "unknown state \"$STATE\" — expected one of: $STATES" ;;
esac

# The id feeds directly into FILE below; unvalidated, a traversal shape
# (`../secret/OTHER-1`) walks outside <tickets-dir> and rewrites a file
# nowhere near it. This is not a privilege boundary — the orchestrator
# invoking this script already has Bash and could write anywhere directly —
# but a typo'd or mis-derived id must fail loudly rather than silently
# rewrite an unrelated file.
#
# The pattern below is the project's CANONICAL ticket shape, byte-identical to
# lib/ui/ticket.js's TICKET_RE and the copies in assert-phase.sh,
# start-servers.sh, emit-event.sh and persist-evidence.sh — guarded against
# drift by test/scripts/ticket-pattern.test.sh. This script originally shipped
# its own looser variant that also accepted dots, which is exactly the shape
# ticket.js documents as breaking tmux's `session:window.pane` addressing, and
# which would have let this script write a state to a file the dashboard and
# the delivery scripts both refuse to touch.
#
# The explicit ".." case stays as defence in depth: the pattern already
# excludes dots, but this reports the traversal attempt by name rather than as
# a generic shape mismatch.
case "$ID" in
  *..*) die "invalid ticket id \"$ID\" — must not contain \"..\"" ;;
esac
[[ "$ID" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]] || \
  die "invalid ticket id \"$ID\" — expected the canonical ticket shape (letters/digits/#/_/-, ending in a digit)"

FILE="$DIR/$ID.md"
[ -f "$FILE" ] || die "no ticket at $FILE"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-state.sh" || die "missing ${SCRIPT_DIR}/lib/ticket-state.sh — run concertino sync"
# shellcheck disable=SC1091
[ -f "${SCRIPT_DIR}/.concertino.env" ] && source "${SCRIPT_DIR}/.concertino.env"
# A git hook exports these, and they beat `git -C "$DIR"`.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY \
  GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE

# Every git command below is run with `-C "$DIR"`, and pathspecs are the file's
# BASENAME only ("$ID.md"), never $FILE (which already carries the $DIR/ prefix
# and would double-prefix against -C "$DIR" whenever $DIR is relative — the
# exact shape the orchestrator's real call site uses).
BASE_BRANCH="${CONCERTINO_BASE_BRANCH:-main}"
IN_GIT="$(git -C "$DIR" rev-parse --is-inside-work-tree 2>/dev/null)" || IN_GIT=""
SKIP_REASON=""
TRACKED=0
BRANCH=""
if [ "$IN_GIT" = "true" ]; then
  trap ts_lock_release EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  ts_lock_acquire "$DIR" || die "nothing changed: could not take the ticket-state lock"

  # The commit gate is judged BEFORE the rewrite.
  TOP="$(git -C "$DIR" rev-parse --show-toplevel)" || die "cannot find the work tree of $DIR"
  PREFIX="$(git -C "$DIR" rev-parse --show-prefix)" || die "cannot find the work tree of $DIR"
  BRANCH="$(git -C "$DIR" symbolic-ref --quiet --short HEAD 2>/dev/null)" || BRANCH=""
  git -C "$DIR" ls-files --error-unmatch -- "$ID.md" >/dev/null 2>&1 && TRACKED=1
  if [ -z "$BRANCH" ]; then
    SKIP_REASON="HEAD is detached, not on the base branch $BASE_BRANCH"
  elif [ "$BRANCH" != "$BASE_BRANCH" ]; then
    SKIP_REASON="the checkout is on $BRANCH, not the base branch $BASE_BRANCH"
  elif [ "$TRACKED" -ne 1 ]; then
    SKIP_REASON="the ticket file is not tracked by git"
  elif ! ts_is_clean "$TOP" "$PREFIX"; then
    SKIP_REASON="the checkout has other uncommitted changes to tracked files"
  fi
fi

# The frontmatter block is the text between the first line (which must be
# `---`, optionally CRLF-terminated) and the next such line. Everything
# after it is body and is copied through untouched. CR (the CRLF file's own
# line-ending remainder `read -r` leaves attached to the line) is captured
# into $CR so the rewritten `state:` line below can reuse it.
FIRST_LINE="$(head -n 1 "$FILE")"
case "$FIRST_LINE" in
  ---)      CR="" ;;
  $'---\r') CR=$'\r' ;;
  *)        die "$FILE has no frontmatter block" ;;
esac

TMP="$FILE.$$.tmp"
FOUND=0

{
  # Line 1 is the opening ---, emitted as-is (already carries \r if present).
  IFS= read -r line || true
  printf '%s\n' "$line"

  # Frontmatter: rewrite `state:`, stop at the closing --- — matched with or
  # without a trailing \r, same as the opening fence above.
  while IFS= read -r line; do
    case "$line" in
      ---|$'---\r')
        printf '%s\n' "$line"
        break
        ;;
      state:*)
        # $CR reuses the file's own line ending rather than hardcoding \n,
        # so a CRLF file is never silently downgraded to mixed endings.
        printf 'state: %s%s\n' "$STATE" "$CR"
        FOUND=1
        ;;
      *)
        printf '%s\n' "$line"
        ;;
    esac
  done

  # Body: verbatim.
  cat
} < "$FILE" > "$TMP"

# FOUND is set in the same subshell-free block above, but the `{ } < f > t`
# grouping keeps it in this shell, so it is readable here.
if [ "$FOUND" -ne 1 ]; then
  rm -f "$TMP"
  die "$FILE has no frontmatter \"state:\" line to set"
fi

mv "$TMP" "$FILE" || { rm -f "$TMP"; die "could not replace $FILE"; }

# CON-90/CON-232: make the write durable where that is safe. Nothing below is a
# precondition for success — the file rewrite already succeeded — so a skipped
# or failed commit or push is noted on stderr and never exits non-zero.

# skip_note: why the write stays uncommitted, and the command that commits it.
skip_note() {
  local rel="${PREFIX}${ID}.md" recover
  recover="git -C '${TOP}' commit -m \"tickets: $ID -> $STATE\" -- '${rel}'"
  [ "$TRACKED" -eq 1 ] || recover="git -C '${TOP}' add -- '${rel}' && ${recover}"
  echo "set-ticket-state: wrote $ID -> $STATE but did not commit it: ${SKIP_REASON}. To commit it, on branch ${BASE_BRANCH}: ${recover}" >&2
}

# commit_ticket: commit this one file. On failure COMMIT_ERROR holds what git
# (or a commit hook) said. A file, not $(...): a hook that leaves a background
# process holding stderr would otherwise hang the script with the lock held.
COMMIT_ERROR=""
commit_ticket() {
  local log rc=0
  log="$(mktemp)" || log=/dev/null
  git -C "$DIR" commit -q -m "tickets: $ID -> $STATE" -- "$ID.md" >"$log" 2>&1 || rc=$?
  if [ "$rc" -ne 0 ] && [ "$log" != /dev/null ]; then
    COMMIT_ERROR="$(tr '\n' ' ' < "$log")"
  fi
  [ "$log" = /dev/null ] || rm -f "$log"
  return "$rc"
}

push_base() {
  local remote="${CONCERTINO_BASE_REMOTE:-origin}"
  if ! git -C "$DIR" remote get-url "$remote" >/dev/null 2>&1; then
    echo "set-ticket-state: committed $ID -> $STATE locally; no remote named $remote, so nothing was pushed" >&2
    return 0
  fi
  # Nothing may sit on a prompt while the lock is held.
  export GIT_TERMINAL_PROMPT=0
  if [ -z "${GIT_SSH_COMMAND:-}" ] && [ -z "${GIT_SSH:-}" ] \
     && ! git -C "$DIR" config --get core.sshCommand >/dev/null 2>&1; then
    export GIT_SSH_COMMAND='ssh -o BatchMode=yes'
  fi
  git -C "$DIR" push "$remote" "HEAD:$BRANCH" </dev/null >/dev/null 2>&1 || \
    echo "set-ticket-state: committed $ID -> $STATE locally, but push to $remote/$BRANCH did not land (offline, no access, or the branch has diverged) — commit remains local-only" >&2
}

if [ "$IN_GIT" = "true" ]; then
  if [ "$TRACKED" -eq 1 ] && git -C "$DIR" diff --quiet HEAD -- "$ID.md" >/dev/null 2>&1; then
    # Nothing differs from HEAD, so there is nothing to commit. Where the gate
    # passed, also drop any staged older state of this file.
    [ -n "$SKIP_REASON" ] || git -C "$DIR" add -- "$ID.md" >/dev/null 2>&1 || true
  elif [ -n "$SKIP_REASON" ]; then
    skip_note
  elif commit_ticket; then
    [ "${CONCERTINO_TICKET_STATE_PUSH:-}" = "true" ] && push_base
  else
    echo "set-ticket-state: wrote $ID -> $STATE but could not commit it in $DIR — change is uncommitted in the working tree; git said: ${COMMIT_ERROR:-nothing}" >&2
  fi
fi

echo "OK $ID $STATE"
