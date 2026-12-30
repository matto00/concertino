#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/next-report-number.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# next-report-number.sh — collision-safe, disk-derived filename number for
# the evaluator's/skeptic's next review report.
#
# Usage: next-report-number.sh <change-dir> <kind>
#   <kind> is one of: evaluation | skeptic-design | skeptic-final
#
# Why this exists (CON-81): the evaluator/skeptic used to number their report
# filenames off a run-local counter (EVAL_CYCLES/N) that always restarts at 1 for a
# new sub-run. A `fold-in` follow-up reopens an already-archived change in a
# freshly re-created worktree whose change directory already contains the
# first sub-run's evaluation-*.md/skeptic-*-*.md files — so the second
# sub-run's counter-derived filename landed on the exact same name and
# silently overwrote the first sub-run's review history. This script instead
# scans for what's actually already on disk and returns a number strictly
# higher than anything found, so it is correct for the 1st, 2nd, or Nth
# sub-run identically and needs no cross-sub-run state anywhere.
#
# Computes NEXT = (highest number of a file matching ^<kind>-([0-9]+)\.md$ in
# any counted folder, or 0) + 1. The counted folders (CON-256: reports are
# moved out of the worktree once persisted, and a change gets archived) are:
#   - <change-dir> itself (not its subfolders);
#   - <base>/<name> and <base>/archive/*-<name> in the working tree, where
#     <base>/<name> is <change-dir>, or, for <base>/archive/<date>-<name>, the
#     live folder it was archived from;
#   - in every <main checkout>/.concertino/runs/*/evidence/, at any depth, a
#     folder whose path ends in one of those paths relative to the working
#     tree. No ticket id is needed: a match from another run can only raise
#     the number. A report lying directly in runs/<T>/evidence/, or anywhere
#     else outside a matching path, is not counted. Symlinked folders inside
#     an evidence store are not followed.
# The evidence store is only looked for when <change-dir> is in a git
# repository (persist-evidence.sh refuses a source outside one).
#
# On success prints `READY number=<NEXT> path=<change-dir>/<kind>-<NEXT>.md`
# to stdout and exits 0.
#
# On failure prints `FAIL <reason>` to stderr and exits non-zero:
#   - <change-dir> missing or unreadable
#   - <kind> is not one of the three recognised values
#   - .concertino, the runs folder, a run folder, an evidence folder (or one
#     inside it) or a counted folder in the tree exists but cannot be read or
#     searched, or is a link that cannot be followed
#   - <change-dir> is in a git repository whose main checkout cannot be
#     resolved
#   - the computed target path unexpectedly already exists (should never
#     happen given the scan above — this is a safety re-check, not the
#     normal path; treated as a hard failure rather than silently returning
#     a number that would overwrite something)
# ===========================================================================

CHANGE_DIR="${1:?usage: next-report-number.sh <change-dir> <kind>}"
KIND="${2:?usage: next-report-number.sh <change-dir> <kind>}"

case "$KIND" in
  evaluation|skeptic-design|skeptic-final) ;;
  *)
    echo "FAIL unknown kind \"${KIND}\" (expected: evaluation|skeptic-design|skeptic-final)" >&2
    exit 1
    ;;
esac

fail() { echo "FAIL $1" >&2; exit 1; }

if [ ! -d "$CHANGE_DIR" ] || [ ! -r "$CHANGE_DIR" ] \
   || ! ABS="$(CDPATH='' cd -- "$CHANGE_DIR" 2>/dev/null && pwd)" \
   || ! PHYS="$(CDPATH='' cd -- "$CHANGE_DIR" 2>/dev/null && pwd -P)"; then
  fail "change directory missing or unreadable: ${CHANGE_DIR}"
fi

shopt -s nullglob dotglob

HIGHEST=0
count_reports() {
  local f base n
  for f in "$1"/"$KIND"-*.md; do
    [ -e "$f" ] || [ -L "$f" ] || continue
    base="$(basename "$f")"
    if [[ "$base" =~ ^${KIND}-([0-9]+)\.md$ ]]; then
      n="${BASH_REMATCH[1]}"
      # Strip any leading zeros before the arithmetic comparison so a
      # zero-padded name (e.g. evaluation-01.md) is compared numerically
      # rather than tripping bash's octal interpretation of a leading 0.
      n=$((10#$n))
      [ "$n" -gt "$HIGHEST" ] && HIGHEST="$n"
    fi
  done
}

# 0: a folder that can be listed and searched. 1: nothing there to count.
# Anything that exists and cannot be judged ends the run.
usable_dir() {
  if [ ! -e "$1" ]; then
    [ -L "$1" ] && fail "link cannot be followed: $1"
    return 1
  fi
  [ -d "$1" ] || return 1
  { [ -r "$1" ] && [ -x "$1" ]; } || fail "folder cannot be read or searched: $1"
}

# The change's live folder is <BASE>/<NAME>; an archived one is
# <BASE>/archive/<date>-<NAME>.
NAME="${ABS##*/}"
BASE="${ABS%/*}"
ARCHIVED=""
if [ "${BASE##*/}" = "archive" ] && [[ "$NAME" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-(.+)$ ]]; then
  ARCHIVED="$NAME"
  NAME="${BASH_REMATCH[1]}"
  BASE="${BASE%/*}"
fi

count_reports "$CHANGE_DIR"
if usable_dir "${BASE}/${NAME}"; then count_reports "${BASE}/${NAME}"; fi
if usable_dir "${BASE}/archive"; then
  for d in "${BASE}/archive/"*-"${NAME}"; do
    if usable_dir "$d"; then count_reports "$d"; fi
  done
fi

# --- the evidence stores of the main checkout --------------------------------

# Folder paths, relative to a working tree, that an evidence folder may end in.
EXACT=()     # the change directory and its live folder
ARCHIVES=()  # the archive/ folder of its base
add_paths() { # <absolute change dir> <working tree top>
  local abs="$1" top="$2" base
  case "$abs" in
    "$top") EXACT+=(""); return ;;
    "$top"/*) EXACT+=("${abs#"$top"/}") ;;
    *) return ;;
  esac
  base="${abs%/*}"
  [ -n "$ARCHIVED" ] && base="${base%/*}"
  case "$base" in
    "$top") base="" ;;
    "$top"/*) base="${base#"$top"/}/" ;;
    *) return ;;
  esac
  EXACT+=("${base}${NAME}")
  ARCHIVES+=("${base}archive")
}

matches() { # <folder path relative to an evidence folder, "" for itself>
  local path="/$1" p
  for p in "${EXACT[@]}"; do
    case "$path" in *"/$p") return 0 ;; esac
  done
  [[ "${path##*/}" == *-"$NAME" ]] || return 1
  for p in ${ARCHIVES[@]+"${ARCHIVES[@]}"}; do
    case "${path%/*}" in *"/$p") return 0 ;; esac
  done
  return 1
}

# Bash globs, not `find`: a staging file another run renames mid-walk must not
# turn into a failure.
walk() { # <folder> <its path relative to the evidence folder>
  local d
  usable_dir "$1" || return 0
  if matches "$2"; then count_reports "$1"; fi
  for d in "$1"/*/; do
    d="${d%/}"
    [ -L "$d" ] && continue
    walk "$d" "${2:+$2/}${d##*/}"
  done
}

dir="$PHYS"
while [ -n "$dir" ] && [ ! -e "$dir/.git" ]; do dir="${dir%/*}"; done

if [ -n "$dir" ] || [ -e /.git ]; then
  # shellcheck source=lib/git-child-env.sh
  . "$(dirname "${BASH_SOURCE[0]}")/lib/git-child-env.sh" \
    || fail "cannot resolve the main checkout: lib/git-child-env.sh is missing"
  TOP="$(git_child -C "$PHYS" rev-parse --show-toplevel 2>/dev/null)" && [ -n "$TOP" ] \
    && COMMON="$(git_child -C "$PHYS" rev-parse --git-common-dir 2>/dev/null)" && [ -n "$COMMON" ] \
    && ROOT="$(CDPATH='' cd -- "$PHYS" && CDPATH='' cd -- "$COMMON" && cd .. && pwd -P)" \
    || fail "cannot resolve the main checkout of: ${CHANGE_DIR}"

  # Both spellings: persist-evidence.sh keeps a link inside the tree as written.
  add_paths "$ABS" "$TOP"
  add_paths "$PHYS" "$TOP"

  CONCERTINO="${ROOT%/}/.concertino"
  # .concertino only has to be searchable: everything below is reached by name.
  if [ -d "$CONCERTINO" ] && [ ! -x "$CONCERTINO" ]; then
    fail "folder cannot be searched: ${CONCERTINO}"
  fi
  [ -L "$CONCERTINO" ] && [ ! -e "$CONCERTINO" ] && fail "link cannot be followed: ${CONCERTINO}"
  if [ "${#EXACT[@]}" -gt 0 ] && usable_dir "$CONCERTINO/runs"; then
    for run in "$CONCERTINO/runs/"*; do
      if usable_dir "$run"; then walk "$run/evidence" ""; fi
    done
  fi
fi

NEXT=$((HIGHEST + 1))
TARGET="${CHANGE_DIR}/${KIND}-${NEXT}.md"

if [ -e "$TARGET" ]; then
  echo "FAIL computed target already exists (scan/regex bug?): ${TARGET}" >&2
  exit 1
fi

echo "READY number=${NEXT} path=${TARGET}"
