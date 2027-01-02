#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/persist-evidence.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# persist-evidence.sh — copy an evidence artifact into the main checkout and
# return a durable ref.
#
# Usage: persist-evidence.sh <TICKET_ID> <SOURCE_PATH> [--no-clobber]
#
# Callers (the orchestrator's per-planning-artifact `evidence` event, and the
# evaluator/skeptic's `verdict.ref`) all write their artifact under
# WORKTREE_PATH — but `cleanup.sh --phase4` destroys the worktree while the
# event log survives it. A ref built from that worktree-relative path becomes
# a dangling reference at exactly the moment a run succeeds, which is when a
# human is most likely to want to read it. This script exists to make that
# impossible: it copies the artifact into
#   <main checkout>/.concertino/runs/<TICKET_ID>/evidence/
# — never touched by cleanup.sh — and prints back the absolute, durable path.
#
# Destination naming: DEST_PATH preserves SOURCE_PATH's path relative to the
# top-level of the git working tree that contains it (creating whatever
# intermediate directories that relative path implies), rather than the
# source's basename alone. Two sources that share a basename but live in
# different directories (e.g. two spec deltas both named `spec.md`) therefore
# land at distinct destinations instead of silently clobbering each other.
# Re-persisting the same source always resolves to the same worktree-relative
# path, so the idempotency contract below is unaffected.
#
# On success prints `READY ref=<absolute destination path>` to stdout and
# exits 0. On failure (missing/unreadable source, source not inside any git
# working tree, or the copy cannot be written) prints `FAIL <reason>` to
# stderr, prints no `READY` line, and exits non-zero — an unresolvable ref is
# worse than no evidence event, so a caller must only emit one once this
# script has confirmed the copy exists at a collision-safe destination.
#
# Idempotent/re-runnable when `--no-clobber` is omitted (the default, and
# every existing caller's behavior, unchanged): re-persisting the same source
# overwrites the previous copy with its current content unconditionally.
#
# Mtime preservation (CON-160): the copy preserves the source's mtime (`cp
# -p`), not the copy time. Evidence review that cites "when was this
# captured" from the persisted file's timestamp reflects the original
# capture time, not whenever persist-evidence.sh happened to run. This does
# NOT apply to the --no-clobber no-op-success path above, which never
# touches the destination at all.
#
# `--no-clobber` (CON-81, opt-in, optional third argument): when the
# destination already exists, compare its content to the source instead of
# overwriting blindly. Identical content → proceed to the same `READY ref=`
# success path as a no-op (this is what a genuine retried call for the same
# artifact looks like — nothing is actually at risk). Different content →
# `FAIL <reason>` to stderr, no `READY` line, non-zero exit, destination left
# untouched. This exists so a report that is write-once by contract (the
# evaluator's/skeptic's `verdict.ref` persist call) can't silently overwrite
# an earlier sub-run's persisted evidence copy on a `fold-in` reopen — see
# `next-report-number.sh` for the filename-collision half of that fix. Every
# other caller (planning artifacts, which are legitimately revised and
# re-persisted to the same destination during planning) omits the flag and
# keeps today's unconditional-overwrite behavior exactly as above.
#
# Write order (CON-261): the content is staged in a dot-named temp file in the
# destination's directory, given the source's mode and mtime, and renamed over
# DEST_PATH. A failure or an interrupt removes the staged file and leaves an
# earlier DEST_PATH untouched; the raw source never touches the destination.
#
# Redaction (CON-261): the copy is run through redact-secrets.cjs, which masks
# secret-shaped strings (known token formats, private key blocks, URL
# passwords, values assigned to secret-named variables) as [REDACTED:<kind>].
# The source is never changed. A file with no match is copied exactly as before
# (byte for byte, mtime kept). A note on stderr gives the count of masked
# strings and never a value; stdout stays the single READY line. If the
# redactor cannot run (missing, or no node), this prints FAIL and copies
# nothing: evidence is never stored unmasked by accident. With --no-clobber the
# destination is compared with the masked source, so a retry still succeeds.
# ===========================================================================

TICKET_ID="${1:?usage: persist-evidence.sh <TICKET_ID> <SOURCE_PATH> [--no-clobber]}"
SOURCE_PATH="${2:?usage: persist-evidence.sh <TICKET_ID> <SOURCE_PATH> [--no-clobber]}"
NO_CLOBBER="${3:-}"
if [ -n "$NO_CLOBBER" ] && [ "$NO_CLOBBER" != "--no-clobber" ]; then
  echo "FAIL unknown third argument: ${NO_CLOBBER} (expected: --no-clobber)" >&2
  exit 1
fi

# A ticket id feeds directly into DEST_DIR below; unvalidated, a traversal
# shape (`../../../..`) walks out of the runs directory. Same pattern
# assert-phase.sh/start-servers.sh/cleanup.sh already carry — checked before
# anything else in this script touches the filesystem.
looks_like_ticket() { [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; }

# shellcheck disable=SC1091
source "$(dirname "${BASH_SOURCE[0]}")/lib/ticket-id.sh" || { echo "FAIL lib/ticket-id.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
TICKET_ID="$(ticket_id_canonical "$TICKET_ID")" || exit 1

if ! looks_like_ticket "$TICKET_ID"; then
  echo "FAIL invalid TICKET_ID: ${TICKET_ID}" >&2
  exit 1
fi

# Resolve the main checkout. `git rev-parse --git-common-dir` points at the
# shared .git directory from a worktree as well as from the main checkout, but
# it is RELATIVE on some git versions and absolute on others — normalise both.
# Duplicated from emit-event.sh's main_checkout(); there is no shared lib/
# version of it.
main_checkout() {
  local common
  common="$(git rev-parse --git-common-dir 2>/dev/null)" || return 1
  [ -z "$common" ] && return 1
  case "$common" in
    /*) ;;
     *) common="$(cd "$common" 2>/dev/null && pwd)" || return 1 ;;
  esac
  ( cd "$(dirname "$common")" 2>/dev/null && pwd ) || return 1
}

if [ ! -f "$SOURCE_PATH" ] || [ ! -r "$SOURCE_PATH" ]; then
  echo "FAIL source artifact missing or unreadable: ${SOURCE_PATH}" >&2
  exit 1
fi

# Resolve SOURCE_PATH to an absolute, symlink-free path via `cd` + `pwd` —
# same approach as main_checkout(), no external `realpath` dependency.
SRC_DIR="$(cd "$(dirname "$SOURCE_PATH")" 2>/dev/null && pwd)"
if [ -z "${SRC_DIR:-}" ]; then
  echo "FAIL could not resolve source path: ${SOURCE_PATH}" >&2
  exit 1
fi
SRC_ABS="${SRC_DIR}/$(basename "$SOURCE_PATH")"

# Resolve the top-level of the git working tree that CONTAINS the source —
# this is the worktree's own toplevel (e.g. WORKTREE_PATH), not
# main_checkout()'s shared git-common-dir. It is what every caller's artifact
# path is naturally relative to (e.g. `openspec/changes/<change>/...`).
SRC_TOPLEVEL="$(git -C "$SRC_DIR" rev-parse --show-toplevel 2>/dev/null)"
if [ -z "${SRC_TOPLEVEL:-}" ]; then
  echo "FAIL source is not inside any git working tree: ${SOURCE_PATH}" >&2
  exit 1
fi
SRC_TOPLEVEL="$(cd "$SRC_TOPLEVEL" 2>/dev/null && pwd)"
if [ -z "${SRC_TOPLEVEL:-}" ]; then
  echo "FAIL could not resolve source's git working tree top-level: ${SOURCE_PATH}" >&2
  exit 1
fi

case "$SRC_ABS" in
  "$SRC_TOPLEVEL"/*) SRC_REL="${SRC_ABS#"$SRC_TOPLEVEL"/}" ;;
  *)
    echo "FAIL source path is not under its own git working tree top-level: ${SOURCE_PATH}" >&2
    exit 1
    ;;
esac

ROOT="$(main_checkout)"
if [ -z "${ROOT:-}" ]; then
  echo "FAIL could not resolve main checkout (not inside a git repo?)" >&2
  exit 1
fi

DEST_DIR="${ROOT}/.concertino/runs/${TICKET_ID}/evidence"
DEST_PATH="${DEST_DIR}/${SRC_REL}"

# Mask secret-shaped strings (CON-261). RED_TMP holds the masked copy, if any.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd)"
REDACTOR="${HERE}/redact-secrets.cjs"
RED_TMP=""
RED_ERR=""
STAGE=""
trap 'rm -f "$RED_TMP" "$RED_ERR" "$STAGE"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [ ! -f "$REDACTOR" ] || ! command -v node >/dev/null 2>&1; then
  echo "FAIL redaction is unavailable (redact-secrets.cjs or node is missing); evidence not copied: ${SOURCE_PATH}" >&2
  exit 1
fi
RED_TMP="$(mktemp 2>/dev/null)" && RED_ERR="$(mktemp 2>/dev/null)" || {
  echo "FAIL could not create a temporary file for redaction" >&2
  exit 1
}
node "$REDACTOR" "$SOURCE_PATH" "$RED_TMP" 2>"$RED_ERR"
RED_RC=$?
CMP_SRC="$SOURCE_PATH"
case "$RED_RC" in
  0) CMP_SRC="$RED_TMP"; cat "$RED_ERR" >&2 ;;
  3) ;;
  *) echo "FAIL redaction failed; evidence not copied: ${SOURCE_PATH}" >&2; exit 1 ;;
esac

if [ "$NO_CLOBBER" = "--no-clobber" ] && [ -e "$DEST_PATH" ]; then
  if cmp -s "$CMP_SRC" "$DEST_PATH"; then
    # Identical content: this is a harmless retried call for the same
    # artifact, not a collision — proceed as a no-op success below. Note
    # this path never touches the destination, so its mtime is whatever
    # the FIRST successful persist left behind, not the current source's.
    echo "READY ref=${DEST_PATH}"
    exit 0
  fi
  echo "FAIL --no-clobber: destination already exists with different content: ${DEST_PATH}" >&2
  exit 1
fi

if ! mkdir -p "$(dirname "$DEST_PATH")" 2>/dev/null; then
  echo "FAIL could not create evidence directory: $(dirname "$DEST_PATH")" >&2
  exit 1
fi

# Both paths stage the content in a dot-named temp file inside the destination's own
# directory, give it the source's mode and mtime, and move it over DEST_PATH with one
# rename. The raw source is never written to the destination, a failure at any step
# removes the staged file and leaves an earlier DEST_PATH exactly as it was, and an
# interrupted run leaves nothing a reader of the evidence directory would take for
# evidence (the staged name starts with a dot and the EXIT, INT and TERM traps remove it).
STAGE="$(mktemp "$(dirname "$DEST_PATH")/.persist-evidence.XXXXXX" 2>/dev/null)" || {
  echo "FAIL could not create a staging file beside ${DEST_PATH}" >&2
  exit 1
}
SRC_MODE="$(stat -c %a "$SOURCE_PATH" 2>/dev/null || stat -f %Lp "$SOURCE_PATH" 2>/dev/null)"
if [ -z "$SRC_MODE" ] \
   || ! cp -f "$CMP_SRC" "$STAGE" 2>/dev/null \
   || ! chmod "$SRC_MODE" "$STAGE" 2>/dev/null \
   || ! touch -r "$SOURCE_PATH" "$STAGE" 2>/dev/null \
   || ! mv -f "$STAGE" "$DEST_PATH" 2>/dev/null; then
  echo "FAIL could not copy ${SOURCE_PATH} to ${DEST_PATH}" >&2
  exit 1
fi
STAGE=""

echo "READY ref=${DEST_PATH}"
