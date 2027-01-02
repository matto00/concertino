#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/squash-branch.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# squash-branch.sh — canonical, guarded Delivery-phase squash (CON-129).
#
# Fixes the incident where an improvised `git reset --soft origin/main`
# staged an 85-file revert of a sibling run's freshly-merged work: when the
# base ref advances mid-run, resetting against its LIVE TIP stages every
# intervening commit as a deletion. This script instead resets against the
# branch's TRUE MERGE-BASE (never the base ref's current tip), and refuses to
# commit if the staged set contains anything outside the run's own declared
# touched-file set.
#
# Usage:
#   squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> \
#                     <CHANGE_DIR> [--allow-empty-declaration]
#
#   <WORKTREE_PATH>   path to the git worktree to operate in.
#   <BASE_REMOTE>     remote name the base branch lives on (e.g. origin).
#   <BASE_BRANCH>     base branch name (e.g. main).
#   <SUBJECT>         full commit message (subject + trailer) for the squash
#                     commit. Passed as a single argument; this script does
#                     not construct it.
#   <CHANGE_DIR>      the change directory, ALREADY SUBSTITUTED by the caller
#                     (e.g. openspec/changes/<name>, or whatever
#                     specProvider.changeDir resolves to for this project).
#                     NEVER hardcoded here: core/scripts/** is copied
#                     verbatim by lib/cli/emit.js with no variable
#                     substitution, while specProvider.changeDir is itself
#                     configurable (lib/cli/init.js emits a different default
#                     for specProvider.kind: 'none'). Mirrors
#                     next-report-number.sh's caller-passes-the-path
#                     convention.
#   --allow-empty-declaration   opt-in required when the declaration is
#                     missing, or parses to zero declared paths, while staged
#                     files outside the change-dir allowlist remain. Without
#                     it, that case is a loud stop, not a silent pass.
#
# Environment:
#   DRY_RUN=1         (CON-164) run every validation the normal path runs --
#                     merge-base computation, base-advancement logging,
#                     staged-file-set computation, the CON-162 staged-blob /
#                     on-disk / divergence checks, declaration parsing, and
#                     the allowlist comparison -- and return the same exit
#                     code the same invocation would have produced without
#                     the flag, for every guard verdict. Performs no `git
#                     reset`, no `git commit`, no HEAD movement, no index
#                     change. Exact string match against "1"; any other
#                     value (including "true") takes the normal, committing
#                     path. Matches helio's scripts/release/cut-release.sh
#                     convention.
#   REVIEWED_RUN=<id> (CON-238) the run whose reviews passed; set for the check
#                     before the squash. A refused file that differs between
#                     that run's reviewed commit (lib/gate-verdicts.cjs) and the
#                     index exits 4, never 3, and so does a list refusal when no
#                     reviewed commit can be read (an empty value included). A
#                     list only badly handed over exits 3 only when every staged
#                     file outside <CHANGE_DIR> is the reviewed one, else 4.
#
# Guard (design.md D2/D2a/D2b):
#   1. Reset target is ALWAYS `git merge-base --all HEAD <base-remote>/<base-
#      branch>` (D1) — never the base ref's tip directly. More than one
#      merge-base (criss-cross history) is a loud stop, not a guess.
#   2. Base-advancement is logged (commits between merge-base and base tip)
#      but never blocks or forces a rebase (D3) — D1 already makes the reset
#      safe regardless of how far the base advanced.
#   3. Before HEAD ever moves, the prospective staged file set
#      (`git diff --cached --no-renames --ignore-submodules=none --name-only
#      <merge-base>`, both names of a rename) is compared against the union of:
#        (a) the fixed allowlist glob `<CHANGE_DIR>/**`
#        (b) paths parsed from the declaration, `<CHANGE_DIR>/changed-files.md`
#            (CON-226: the legacy `<CHANGE_DIR>/files-modified.md` is read only
#            when it exists and changed-files.md is neither on disk nor in the
#            index; the two are never merged), extracting
#            ONLY lines matching `^\s*[-*]\s*` followed by a backtick-quoted
#            path (D2a) — lines carrying no leading bullet are never scanned,
#            so a continuation line declares nothing. On a qualifying bullet
#            EVERY backtick-quoted, path-shaped span counts, not merely the
#            first (D2a-ii), so a grouped bullet declares all of its paths.
#            A span is path-shaped if it contains `/` or a dotted extension.
#            (CON-325) A span with neither, such as `Dockerfile`, counts only
#            when the whole span (with or without a line annotation) is a path
#            in the prospective staged set, so it can only name a root file;
#            any other inline code span is never treated as a path.
#      Any staged path outside that union is a loud stop, no commit, and the
#      report says why a matching name in the declaration did not count.
#      Braces and globs are never expanded.
#      A missing/unparseable declaration while staged files remain
#      outside the allowlist is ALSO a loud stop, unless
#      --allow-empty-declaration was passed.
#   4. The staged file count + full list is ALWAYS printed before any commit,
#      unconditionally — not only on guard failure.
#
# On any stop: prints a clear report, exits non-zero, commits nothing. On
# success: creates the squash commit and exits 0.
#
# Exit codes (CON-238), the same with and without DRY_RUN:
#   0  the list is accepted (and, without DRY_RUN, committed)
#   3  `FAIL LIST-FORMAT`: the refused list is to be rewritten -- a non-blank
#      line is not "- `<path of a staged file>`" followed by nothing or by
#      " — " and a rationale -- or it is not staged as it stands on disk
#   4  `FAIL LIST-UNDECLARED`: a file is not declared and every line is in that
#      form (or there is no list), or it changed after the last review
#   1  anything else
# The choice between 3 and 4 reads lines only; it never accepts a path.
# ===========================================================================

WORKTREE_PATH="${1:?usage: squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> <CHANGE_DIR> [--allow-empty-declaration]}"
BASE_REMOTE="${2:?usage: squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> <CHANGE_DIR> [--allow-empty-declaration]}"
BASE_BRANCH="${3:?usage: squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> <CHANGE_DIR> [--allow-empty-declaration]}"
SUBJECT="${4:?usage: squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> <CHANGE_DIR> [--allow-empty-declaration]}"
CHANGE_DIR="${5:?usage: squash-branch.sh <WORKTREE_PATH> <BASE_REMOTE> <BASE_BRANCH> <SUBJECT> <CHANGE_DIR> [--allow-empty-declaration]}"
ALLOW_EMPTY_DECLARATION=0
if [ "${6:-}" = "--allow-empty-declaration" ]; then
  ALLOW_EMPTY_DECLARATION=1
fi
DRY_RUN_MODE=0
if [ "${DRY_RUN:-0}" = "1" ]; then
  DRY_RUN_MODE=1
fi

if [ ! -d "$WORKTREE_PATH" ]; then
  echo "FAIL worktree path does not exist: ${WORKTREE_PATH}" >&2
  exit 1
fi

BASE_REF="${BASE_REMOTE}/${BASE_BRANCH}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib/git-child-env.sh
source "${SCRIPT_DIR}/lib/git-child-env.sh"
# shellcheck source=./lib/ticket-id.sh
source "${SCRIPT_DIR}/lib/ticket-id.sh" || { echo "FAIL lib/ticket-id.sh is missing (run \`concertino sync\`)" >&2; exit 1; }

git_wt() { git_child -C "$WORKTREE_PATH" "$@"; }

# --- D1: compute the true merge-base, refuse to guess under criss-cross ---
MERGE_BASES="$(git_wt merge-base --all HEAD "$BASE_REF" 2>/dev/null)"
if [ -z "$MERGE_BASES" ]; then
  echo "FAIL could not compute merge-base between HEAD and ${BASE_REF}" >&2
  exit 1
fi
MERGE_BASE_COUNT="$(printf '%s\n' "$MERGE_BASES" | grep -c .)"
if [ "$MERGE_BASE_COUNT" -gt 1 ]; then
  echo "FAIL ambiguous merge-base (criss-cross history) between HEAD and ${BASE_REF}:" >&2
  printf '%s\n' "$MERGE_BASES" >&2
  echo "Refusing to guess which one is correct. Resolve manually." >&2
  exit 1
fi
MERGE_BASE="$MERGE_BASES"

# --- D3: log base advancement, never gate on it ---
BASE_TIP="$(git_wt rev-parse "$BASE_REF" 2>/dev/null || true)"
if [ -n "$BASE_TIP" ] && [ "$BASE_TIP" != "$MERGE_BASE" ]; then
  ADVANCED_COUNT="$(git_wt rev-list --count "${MERGE_BASE}..${BASE_TIP}" 2>/dev/null || echo "?")"
  echo "INFO base ${BASE_REF} has advanced ${ADVANCED_COUNT} commit(s) past the merge-base since this branch diverged (${MERGE_BASE}). Squashing against the merge-base, not the live tip."
else
  echo "INFO base ${BASE_REF} has not advanced past the merge-base."
fi

# --- Staged file set (prospective: computed against the merge-base without
# moving HEAD, so a refusal never leaves the branch reset) ---
# CON-352: --no-renames lists the old name of a renamed file too,
# --ignore-submodules=none a submodule move whatever .gitmodules says, and a
# listing that fails is not an empty one.
if ! STAGED_FILES="$(git_wt diff --cached --no-renames --ignore-submodules=none --name-only "$MERGE_BASE")"; then
  echo "FAIL could not list the staged files against ${MERGE_BASE} (git error)" >&2
  exit 1
fi
STAGED_COUNT=0
if [ -n "$STAGED_FILES" ]; then
  STAGED_COUNT="$(printf '%s\n' "$STAGED_FILES" | grep -c .)"
fi

# --- D2: build allowlist = <CHANGE_DIR>/** union declared paths ---
# Normalize CHANGE_DIR: strip any trailing slash for consistent prefix match.
CHANGE_DIR_NORM="${CHANGE_DIR%/}"

# CON-226: the declaration is changed-files.md. The legacy name is chosen only
# when it exists (on disk or in the index) and changed-files.md does not (a run
# started before the rename). Exactly one of the two is ever read, and every
# check below applies unchanged to whichever was chosen.
declaration_exists() {
  [ -e "${WORKTREE_PATH%/}/${CHANGE_DIR_NORM}/$1" ] \
    || git_wt cat-file -e ":${CHANGE_DIR_NORM}/$1" 2>/dev/null
}
DECLARATION_NAME="changed-files.md"
if ! declaration_exists "$DECLARATION_NAME" && declaration_exists files-modified.md; then
  DECLARATION_NAME="files-modified.md"
fi

DECLARATION_PATH="${WORKTREE_PATH%/}/${CHANGE_DIR_NORM}/${DECLARATION_NAME}"
DECLARATION_INDEX_PATH="${CHANGE_DIR_NORM}/${DECLARATION_NAME}"

# reviewed_commit: the commit of run REVIEWED_RUN's recorded review -- the final
# gate's when it passed or was cleared, else the evaluator's (a stack member has
# no final gate). Fails when none can be read.
reviewed_commit() {
  local common root ticket judged line status sha gate run
  # CON-308: `#12` is the run GH-12 on a GitHub project.
  run="$(ticket_id_canonical "$REVIEWED_RUN")" || return 1
  [[ "$run" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]] || return 1
  common="$(git_wt rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 1
  root="$(dirname "$common")"
  ticket="$(printf '%s' "$run" | tr '[:lower:]' '[:upper:]')"
  judged="$(node "${SCRIPT_DIR}/lib/gate-verdicts.cjs" "${root}/.concertino/runs/${ticket}/events.jsonl" \
    "${root}/.concertino/runs" "$run" 2>/dev/null)" || return 1
  for gate in final evaluator; do
    line="$(grep "^GATE|${gate}|" <<< "$judged")" || continue
    IFS='|' read -r _ _ status _ sha _ <<< "$line"
    case "$status" in ok|override) ;; *) continue ;; esac
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || return 1
    git_wt cat-file -e "${sha}^{commit}" 2>/dev/null || return 1
    printf '%s' "$sha"
    return 0
  done
  return 1
}

# require_reviewed <files> (design decision 6): with REVIEWED_RUN, a file that
# differs between the reviewed commit and the index is no writing fault. Every
# doubt gives 4.
require_reviewed() {
  local sha f changed=""
  [ -n "${REVIEWED_RUN+set}" ] || return 0
  if ! sha="$(reviewed_commit)"; then
    LIST_EXIT=4
    LIST_WORD="LIST-UNDECLARED"
    echo "REVIEWED_RUN='${REVIEWED_RUN}': no readable reviewed commit, so no file counts as reviewed." >&2
    return 0
  fi
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    # git quotes an unusual name, and the quoted text matches no pathspec.
    case "$f" in
      \"*) ;;
      *) git_wt diff-index --cached --quiet --ignore-submodules=none "$sha" -- ":(literal)${f}" 2>/dev/null && continue ;;
    esac
    changed="${changed}"$'\n'"  ${f}"
  done <<< "$1"
  if [ -n "$changed" ]; then
    LIST_EXIT=4
    LIST_WORD="LIST-UNDECLARED"
    echo "Changed after the last review (reviewed ${sha}):${changed}" >&2
  fi
}

# classify_handover: LIST_EXIT and LIST_WORD for a list that is only badly
# handed over. No file is judged by name yet, so with REVIEWED_RUN every staged
# file outside the change directory must be the reviewed one.
classify_handover() {
  local f outside=""
  LIST_EXIT=3
  LIST_WORD="LIST-FORMAT"
  while IFS= read -r f; do
    case "$f" in
      "${CHANGE_DIR_NORM}"/*) ;;
      *) outside="${outside}${f}"$'\n' ;;
    esac
  done <<< "$STAGED_FILES"
  require_reviewed "$outside"
}

# --- CON-162 D1/D2/D4/D4a: read the declaration from the STAGED BLOB, not the
# worktree copy, so the bytes the guard validates are the bytes the prospective
# commit will capture. The single on-disk-presence test below is the ONLY
# `[ -f "$DECLARATION_PATH" ]` branch-routing control in this script (per
# design.md D2/D7 -- on-disk presence is evaluated first and routes control;
# everything downstream reuses this one boolean rather than re-testing).
FILE_ON_DISK=0
if [ -f "$DECLARATION_PATH" ]; then
  FILE_ON_DISK=1
fi

STAGED_BLOB=""
STAGED_BLOB_PRESENT=0
if STAGED_BLOB="$(git_wt show ":${DECLARATION_INDEX_PATH}" 2>/dev/null)"; then
  STAGED_BLOB_PRESENT=1
fi

if [ "$FILE_ON_DISK" -eq 1 ] && [ "$STAGED_BLOB_PRESENT" -eq 0 ]; then
  # D4: on disk but not staged -- it will not be committed, so treating its
  # contents as the declaration is the same defect in a different costume.
  # This refusal is unconditional: neither ALLOW_EMPTY_DECLARATION nor any
  # other flag suppresses it (D5).
  classify_handover
  echo "FAIL ${LIST_WORD} ${DECLARATION_NAME} exists on disk at ${DECLARATION_PATH} but has no staged blob in the index (untracked, or staged for deletion)." >&2
  echo "It will not be part of the prospective commit, so its on-disk content cannot be validated as the declaration." >&2
  echo "Remedy: git add ${DECLARATION_INDEX_PATH}" >&2
  echo "        then re-run." >&2
  exit "$LIST_EXIT"
fi

if [ "$FILE_ON_DISK" -eq 1 ] && [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then
  # D2/D7: divergence check, gated on FILE_ON_DISK (per D2's precondition --
  # `git diff --quiet` exits 1 for a worktree deletion, so running this
  # ungated would misfire on the D4a shape below). This refusal is also
  # unconditional: ALLOW_EMPTY_DECLARATION does not suppress it (D5).
  if ! git_wt diff --quiet -- "$DECLARATION_INDEX_PATH"; then
    classify_handover
    echo "FAIL ${LIST_WORD} ${DECLARATION_NAME} differs between the staged index and the worktree copy." >&2
    echo "The guard must validate the same bytes the commit will capture, and cannot silently pick a side (index or worktree) when they disagree." >&2
    echo "Remedy: stage the corrected declaration (git add ${DECLARATION_INDEX_PATH}), or revert the worktree copy to match what is staged, then re-run." >&2
    exit "$LIST_EXIT"
  fi
fi

if [ "$FILE_ON_DISK" -eq 0 ] && [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then
  # D4a: staged blob present, no worktree copy. Not a divergence -- parse and
  # enforce the blob, exactly as D1 requires. Noted here (not silently) so the
  # one exemption in this design is visible in a transcript.
  echo "INFO ${DECLARATION_NAME} declaration read from the index; no worktree copy is present."
fi

DECLARED_PATHS=""
if [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then

  # D2a: a path is declared by a backtick-quoted span that comes
  # IMMEDIATELY (after only whitespace) at the start of either (a) a
  # bulleted line ('-'/'*' then the backtick), or (b) a continuation line,
  # ONLY while chained to a preceding line by that preceding line's
  # trailing (whitespace-trimmed) comma. Both anchors require the backtick
  # to be the first non-whitespace content -- prose before it
  # ("* Did not modify `lib/b.ts`", "- Deliberately did NOT touch
  # `secret.ts`") never opens a declaration, and a prose continuation line
  # ("  the unrelated `lib/b.ts` file (not touched).") never extends a
  # chain even when the previous line ended in a comma. This is the fix
  # for a cold-review finding against an earlier draft of this parser: it
  # had loosened the bullet test to "bullet + backtick anywhere on the
  # line" and opened the comma-chain on ANY trailing comma, both of which
  # let prose mentioning an untouched file's name in backticks be read as
  # a declaration. Restoring "backtick immediately, on either anchor" closes
  # both false-accepts while still reading CON-149's real comma-joined,
  # line-wrapped bullet in full.
  #
  # D2a-ii (CON-151): a qualifying line declares EVERY backtick-quoted span
  # on it, not just the first, so a grouped bullet declares all of its
  # paths.
  #
  # Before classifying a span, a trailing line-range annotation is
  # stripped (CON-158): `:<line>`, `:<line>-<line>`, or a comma-list of
  # either (`file.ts:111,184,220`, `file.ts:12-40,55`) all declare the
  # bare path. This is the ONLY line-annotation grammar accepted --
  # `#L12`-style GitHub anchors and a bare trailing `:` with no digits are
  # deliberately NOT stripped (never seen in this repo's own convention;
  # accepting them silently would make an actually-different suffix look
  # declared). The FAIL diagnostic below names these specifically rather
  # than lumping them into "no match".
  #
  # Both the RAW span (exact, unstripped) and its STRIPPED form (if
  # different) are added to DECLARED_PATHS -- so a staged path that
  # happens to contain a literal `:<digits>` in its own filename (rare,
  # but the stripping regex cannot tell it apart from a line annotation
  # without this) still matches via its untouched raw form.
  #
  # A span left with no `/` after stripping, but ending in a dotted
  # extension, is kept as a literal, AND is additionally resolved by
  # inheriting the directory of
  # the NEAREST full-path span declared earlier in the SAME comma chain
  # (CON-149) -- e.g. `` `scripts/concertino/a.sh`, `b.sh` `` resolves
  # `b.sh` to `scripts/concertino/b.sh`. This is deterministic (last
  # full-path span wins, never a fuzzy "search everywhere and hope for a
  # unique match"), so there is no ambiguity heuristic to get wrong, and
  # it NEVER consults the staged file set -- a second cold-review finding
  # against an earlier draft did exactly that (matched a bare basename
  # against $STAGED_FILES), which let a bullet like "Deliberately did NOT
  # touch `secret.ts`" accidentally declare whatever staged file happened
  # to share that basename. Resolution now depends only on text that is
  # actually, unambiguously part of the declaration itself.
  #
  # CON-325: a span with no `/` and no dotted extension (`Dockerfile`,
  # `LICENSE`, but also a flag or a type name) is the one shape that does
  # consult $STAGED_FILES, and only to NARROW: it is a declaration only when
  # the whole span is exactly a staged path. It has no slash, so that is a
  # root file written whole. It never inherits a directory, never sets one,
  # and follows the same position rules as any other bare span.
  is_staged_path() {
    # -- : a flag span starts with '-'. Here-string, not a pipe, so
    # pipefail cannot turn a match into a miss.
    [ -n "$1" ] && grep -Fxq -- "$1" <<< "$STAGED_FILES"
  }
  ANY_ELIGIBLE=0
  LIST_OPEN=0
  CURRENT_DIR=""
  UNIT_FIRST_SPAN_SEEN=0
  DECLARED_LIST=""
  DIAG_RECORDS=""
  # DIAG_FS: field separator for DIAG_RECORDS. NOT a tab -- bash's `read`
  # treats tab as "IFS whitespace" and collapses ADJACENT tab delimiters
  # even when IFS is set to exactly one tab character, silently merging an
  # empty field (e.g. an empty AFTER_CTX) into its neighbor and shifting
  # every field after it. \x1f (ASCII Unit Separator) is not whitespace,
  # so bash's `read` never collapses it -- verified directly against this
  # exact shape (an empty middle field) before relying on it here.
  DIAG_FS=$'\x1f'
  strip_line_suffix() {
    printf '%s' "$1" | sed -E 's/:[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*$//'
  }
  # is_clean_connector: text between two list items may contain nothing but
  # whitespace, commas, and the word "and" -- anything else (an em-dash, a
  # negation like "did NOT touch", a parenthetical, "mirrors the approach
  # in") means the text is prose, not a list separator.
  is_clean_connector() {
    local stripped
    # cold-review cycle 4: '/' accepted alongside comma/"and" as a clean
    # list separator for a BARE span's before/after context (this
    # function is no longer consulted for full-path spans at all -- see
    # ELIGIBLE below -- but a bare basename following a full path via
    # "`a.tsx` / `b.css`"-style separation should read the same way a
    # comma would).
    stripped="$(printf '%s' "$1" | sed -E 's/[,/]//g; s/\band\b//g; s/[[:space:]]//g')"
    [ -z "$stripped" ]
  }
  # ELIGIBLE model (cold-review cycles 2-3): which spans count as declared
  # list items, decided PER SPAN as it is encountered, in document order:
  #
  #   1. The very first span of the whole declaration UNIT (the bullet's
  #      own anchor, right after "-"/"*") is ALWAYS eligible, regardless of
  #      what surrounds it -- a lone declared path with trailing
  #      description (CON-158's own `` `file.ts:187` — disambiguated ``)
  #      is the single most common shape in this repo's declarations and
  #      must keep working unconditionally. UNIT_FIRST_SPAN_SEEN tracks
  #      this, reset to 0 at every bullet-open line (alongside CURRENT_DIR).
  #   2. The first span on a CONTINUATION line (chained by a trailing
  #      comma from the line before) is eligible only when BOTH its before
  #      AND after connectors are clean -- a continuation line has no
  #      anchor exemption of its own, so a lone item trailed by prose
  #      ("`helper.ts` untouched (reverted)") is excluded even though nothing
  #      else on the line competes with it (cold-review cycle-3 finding 1,
  #      repro 2).
  #   3. Every OTHER span (a later span sharing a bullet-open line with the
  #      anchor, or a later span sharing a continuation line with its own
  #      first span) is eligible only when its BEFORE connector is clean --
  #      trailing content after the LAST span on a line is never checked,
  #      which is what lets Scenario 5a's `` `gamma.txt` — all three
  #      rewritten together `` and CON-149's real wrapped lists keep
  #      working: nothing ever follows the final list item that needs a
  #      connector to be judged.
  #
  # This applies uniformly to FULL and BARE spans alike (cold-review
  # cycle-3 finding 1's realistic repro was a FULL path -- `Panel.test.tsx`
  # mentioned in prose on the SAME line as the real anchor -- so gating
  # only bare-span directory-inheritance, as an earlier draft did, missed
  # it entirely). An ineligible span is excluded outright: no literal
  # addition, no CURRENT_DIR update, no inheritance -- "must be refused as
  # undeclared" per the fix direction, never guessed at.
  while IFS= read -r LINE; do
    TRIMMED="$(printf '%s' "$LINE" | sed -E 's/[[:space:]]+$//')"
    IS_BULLET_OPEN=0
    IS_CONT_OPEN=0
    if grep -qE '^[[:space:]]*[-*][[:space:]]*`[^`]+`' <<< "$LINE"; then
      IS_BULLET_OPEN=1
    elif grep -qE '^[[:space:]]*`[^`]+`' <<< "$LINE"; then
      IS_CONT_OPEN=1
    fi
    SCAN=0
    if [ "$IS_BULLET_OPEN" -eq 1 ]; then
      SCAN=1
      CURRENT_DIR=""
      UNIT_FIRST_SPAN_SEEN=0
    elif [ "$IS_CONT_OPEN" -eq 1 ] && [ "$LIST_OPEN" -eq 1 ]; then
      SCAN=1
    fi
    # Split the line on the backtick delimiter itself, so odd indices
    # (1, 3, 5, ...) are the spans and even indices (0, 2, 4, ...) are
    # the plain text immediately surrounding them -- PARTS[i-1] is the
    # connector BEFORE span i, PARTS[i+1] the connector AFTER it (an
    # index past the end of the array means "nothing there", clean).
    # Computed for EVERY line (not just SCAN=1 ones) so DIAG_RECORDS below
    # can describe a span's real position/connector context even when the
    # line never qualified as a declaration at all.
    IFS='`' read -ra PARTS <<< "$LINE"
    PARTS_COUNT="${#PARTS[@]}"
    SPAN_I=1
    LINE_SPAN_INDEX=0
    while [ "$SPAN_I" -lt "$PARTS_COUNT" ]; do
      RAW="${PARTS[$SPAN_I]}"
      if [ -n "$RAW" ]; then
        BEFORE_CTX="${PARTS[$((SPAN_I - 1))]}"
        AFTER_CTX=""
        if [ "$((SPAN_I + 1))" -lt "$PARTS_COUNT" ]; then
          AFTER_CTX="${PARTS[$((SPAN_I + 1))]}"
        fi
        # DIAG_STRIPPED/IS_FULL computed FIRST (cold-review cycle 4): the
        # eligibility decision itself now branches on full-vs-bare, so this
        # can no longer be deferred to the "if ELIGIBLE" block below.
        DIAG_STRIPPED="$(strip_line_suffix "$RAW")"
        IS_FULL_SPAN=0
        case "$DIAG_STRIPPED" in
          */*) IS_FULL_SPAN=1 ;;
        esac
        # ELIGIBLE (cold-review cycle 4, fixing an over-narrowing from
        # cycle 3): a FULL path (already contains "/") is ALWAYS eligible
        # on any scanned line, regardless of what surrounds it or how many
        # other spans share the line -- this restores CON-151's original,
        # always-true design ("every backtick-quoted, path-shaped span on
        # a qualifying bullet counts") for the one span shape that carries
        # no inheritance risk. A real helio commit (d847fd31) declared
        # `` `a.tsx` / `a.css` `` -- two full paths separated by " / ",
        # neither a comma nor "and" -- and main has always accepted both;
        # cycle 3's connector-cleanliness gate, applied uniformly to every
        # span, wrongly narrowed that to exactly comma/"and" separators
        # and started refusing it.
        #
        # The connector-cleanliness gate remains, UNCHANGED, for BARE
        # spans only -- those are the only ones needing directory
        # inheritance, so they are the only ones where a dirty separator
        # (prose, a negation, an em-dash) is actually unsafe to trust (the
        # cycle-2/3 false-accepts were all bare-span cases).
        ELIGIBLE=0
        if [ "$SCAN" -eq 1 ]; then
          if [ "$IS_FULL_SPAN" -eq 1 ]; then
            ELIGIBLE=1
          elif [ "$UNIT_FIRST_SPAN_SEEN" -eq 0 ]; then
            ELIGIBLE=1
          elif [ "$IS_CONT_OPEN" -eq 1 ] && [ "$LINE_SPAN_INDEX" -eq 0 ]; then
            if is_clean_connector "$BEFORE_CTX" && is_clean_connector "$AFTER_CTX"; then
              ELIGIBLE=1
            fi
          else
            if is_clean_connector "$BEFORE_CTX"; then
              ELIGIBLE=1
            fi
          fi
          # UNIT_FIRST_SPAN_SEEN tracks "has any span in this unit been
          # processed yet", regardless of which branch granted eligibility
          # above -- it must be set unconditionally here (not only in the
          # bare/anchor branch), or a bullet whose very first span happens
          # to be a full path would never mark the unit as started, and a
          # later BARE span could wrongly treat itself as the anchor too.
          UNIT_FIRST_SPAN_SEEN=1
        fi
        # PROSPECTIVE_FULL: what this span would resolve to if it WERE
        # eligible -- itself, if already a full path; otherwise CURRENT_DIR
        # (as of this point in the document) + this span, or just the bare
        # span if no directory context exists yet. Computed regardless of
        # actual eligibility so the diagnostic below can tell "this bare
        # mention IS the same file, just blocked by a dirty connector"
        # apart from "this really is a different file that happens to
        # share a basename" -- a bare span's raw text alone can never
        # answer that on its own.
        # An extensionless bare span never inherits (CON-325), so it only
        # ever resolves to itself.
        PROSPECTIVE_FULL="$DIAG_STRIPPED"
        if [ "$IS_FULL_SPAN" -eq 0 ] && [ -n "$CURRENT_DIR" ]; then
          case "$DIAG_STRIPPED" in
            *.[A-Za-z0-9]*) PROSPECTIVE_FULL="${CURRENT_DIR}/${DIAG_STRIPPED}" ;;
          esac
        fi
        # DIAG_RECORDS (cold-review cycle 3, finding 2): one record per
        # backtick span EVERYWHERE in the file, tab-separated
        # RAW\tSCAN\tELIGIBLE\tBEFORE\tAFTER\tPROSPECTIVE_FULL -- used ONLY
        # by the FAIL diagnostic below to say the SPECIFIC, accurate reason
        # a span did not resolve (prose position vs. dirty connector vs. a
        # genuinely different file), never to gate acceptance.
        DIAG_RECORDS="${DIAG_RECORDS}${RAW}${DIAG_FS}${SCAN}${DIAG_FS}${ELIGIBLE}${DIAG_FS}${BEFORE_CTX}${DIAG_FS}${AFTER_CTX}${DIAG_FS}${PROSPECTIVE_FULL}
"
        if [ "$ELIGIBLE" -eq 1 ]; then
          ANY_ELIGIBLE=1
          STRIPPED="$(strip_line_suffix "$RAW")"
          case "$STRIPPED" in
            */*)
              # full path (possibly with a stripped line annotation)
              DECLARED_LIST="${DECLARED_LIST}${RAW}
${STRIPPED}
"
              CURRENT_DIR="$(dirname -- "$STRIPPED")"
              ;;
            *.[A-Za-z0-9]*)
              # bare, path-shaped span -- literal, plus directory
              # inheritance when a directory has been established.
              DECLARED_LIST="${DECLARED_LIST}${RAW}
"
              if [ -n "$CURRENT_DIR" ]; then
                DECLARED_LIST="${DECLARED_LIST}${CURRENT_DIR}/${STRIPPED}
"
              fi
              ;;
            *)
              # not path-shaped: counts only as the whole path of a staged
              # file (CON-325). A flag or type name that is not one adds
              # nothing, so it never makes a declaration "usable".
              if is_staged_path "$RAW"; then
                DECLARED_LIST="${DECLARED_LIST}${RAW}
"
              fi
              if [ "$STRIPPED" != "$RAW" ] && is_staged_path "$STRIPPED"; then
                DECLARED_LIST="${DECLARED_LIST}${STRIPPED}
"
              fi
              ;;
          esac
        fi
        LINE_SPAN_INDEX=$((LINE_SPAN_INDEX + 1))
      fi
      SPAN_I=$((SPAN_I + 2))
    done
    if [ "$SCAN" -eq 1 ]; then
      case "$TRIMMED" in
        *,) LIST_OPEN=1 ;;
        *)  LIST_OPEN=0 ;;
      esac
    else
      LIST_OPEN=0
    fi
  done <<< "$STAGED_BLOB"

  DECLARED_PATHS="$DECLARED_LIST"
fi
DECLARED_COUNT=0
if [ -n "$DECLARED_PATHS" ]; then
  DECLARED_COUNT="$(printf '%s\n' "$DECLARED_PATHS" | grep -c .)"
fi

is_allowed() {
  local f="$1"
  # (a) change-dir allowlist
  case "$f" in
    "${CHANGE_DIR_NORM}"/*|"${CHANGE_DIR_NORM}") return 0 ;;
  esac
  # (b) declared in the declaration
  if [ -n "$DECLARED_PATHS" ]; then
    while IFS= read -r d; do
      [ -z "$d" ] && continue
      if [ "$f" = "$d" ]; then
        return 0
      fi
    done <<< "$DECLARED_PATHS"
  fi
  return 1
}

UNEXPECTED=""
if [ -n "$STAGED_FILES" ]; then
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    if ! is_allowed "$f"; then
      UNEXPECTED="${UNEXPECTED}${f}
"
    fi
  done <<< "$STAGED_FILES"
fi

# --- Always print staged count + list before any commit ---
echo "Staged file count: ${STAGED_COUNT}"
if [ "$STAGED_COUNT" -gt 0 ]; then
  echo "Staged files:"
  printf '%s\n' "$STAGED_FILES" | sed 's/^/  /'
else
  echo "Staged files: (none)"
fi

# describe_unexpected_span_issue: CON-158 -- name the SPECIFIC reason a raw
# declaration span, if any, did not resolve to a given unexpected file,
# rather than a fixed hypothesis or a wrongly-general "ambiguous match".
# Echoes nothing (caller checks $? / captures stdout) when it finds no span
# whose basename corresponds at all.
describe_unexpected_span_issue() {
  local ubase="$1" uf="$2" raw scan eligible before after prospective
  local stripped core loose loose_core
  if [ -z "$DIAG_RECORDS" ]; then
    return 1
  fi
  # PASS 1 (cold-review cycle 3, finding 2): look FIRST for a record whose
  # PROSPECTIVE full path (itself, if already full; otherwise what it
  # would resolve to via directory-inheritance, computed regardless of
  # actual eligibility) is the EXACT SAME path as the unexpected file --
  # not merely the same basename, and not merely its own raw (possibly
  # bare) text. This must win over "a different file with the same
  # basename" whenever it applies: a prose mention of the exact staged
  # path ("Deliberately did NOT touch `lib/helper.ts`", a bare basename
  # that WOULD have inherited the right directory had it been eligible, a
  # trailing-comma-then-prose continuation) is not a different file at
  # all, and saying so is false in two ways at once -- it claims something
  # was "declared" when it wasn't, and claims "a different file" when it's
  # the identical path.
  while IFS="$DIAG_FS" read -r raw scan eligible before after prospective; do
    [ -z "$raw" ] && continue
    if [ "$prospective" != "$uf" ]; then
      continue
    fi
    if [ "$scan" -eq 0 ]; then
      echo "found \`${raw}\` (the exact same path) elsewhere in ${DECLARATION_NAME}, but on a line this parser does not treat as a declaration position -- prose, or a line that neither opens a bulleted item nor continues one chained by a trailing comma."
      return 0
    fi
    if [ "$eligible" -eq 0 ]; then
      echo "found \`${raw}\` (the exact same path) on a line the parser DOES scan, but the text immediately around it (before: \"${before}\", after: \"${after}\") is not a clean comma/'and' list separator -- it reads as prose mentioning the file, not a declaration of it."
      return 0
    fi
    # Scanned and eligible, yet still unexpected: this should not normally
    # be reachable (the main parser would have accepted it too) -- report
    # honestly rather than fall through to a wrong-cause guess.
    echo "found \`${raw}\` (the exact same path) in what looks like a valid declaration position -- if this file is still being refused, please treat this as a parser inconsistency and report it."
    return 0
  done <<< "$DIAG_RECORDS"
  # CON-325: the two ways an extensionless name is written that PASS 2 would
  # describe wrongly (it would call an uncounted span "declared", or call
  # `./LICENSE` a different file from LICENSE).
  case "$ubase" in
    *.[A-Za-z0-9]*) ;;
    *)
      while IFS="$DIAG_FS" read -r raw scan eligible before after prospective; do
        [ -z "$raw" ] && continue
        stripped="$(strip_line_suffix "$raw")"
        if [ "$uf" != "$ubase" ]; then
          if [ "$stripped" = "$ubase" ]; then
            echo "found \`${raw}\`, but a name without a slash or extension counts only as the whole path of a changed file and takes no directory -- write \`${uf}\` in full."
            return 0
          fi
        elif [ "$stripped" != "$uf" ]; then
          local word words
          IFS=$' \t"\'()=,;' read -ra words <<< "$raw"
          for word in ${words[@]+"${words[@]}"}; do
            word="$(strip_line_suffix "$word")"
            if [ "$word" = "$uf" ] || [ "$word" = "./$uf" ]; then
              echo "found \`${raw}\`, but a name without a slash or extension must stand alone in its backticks -- write \`${uf}\`."
              return 0
            fi
          done
        fi
      done <<< "$DIAG_RECORDS"
      ;;
  esac
  # PASS 2: no exact-path match anywhere. Now check for a genuinely
  # DIFFERENT file that merely shares the basename (16g's case) -- never
  # called ambiguous, since it plainly is not this file.
  while IFS="$DIAG_FS" read -r raw scan eligible before after prospective; do
    [ -z "$raw" ] && continue
    stripped="$(strip_line_suffix "$raw")"
    case "$stripped" in
      */*) core="$(basename -- "$stripped")" ;;
      *)   core="$stripped" ;;
    esac
    if [ "$core" = "$ubase" ]; then
      # cold-review cycle 4 (clerical): a BARE span that was itself
      # ineligible (blocked by a dirty connector) was never actually
      # accepted as declaring ANYTHING -- "declared as X" would be false
      # for it even though X (its prospective, constructed-if-eligible
      # path) is a genuinely different file from the unexpected one.
      # Only claim "declared" for a span the parser actually accepted.
      if [ "$eligible" -eq 1 ]; then
        echo "declared as \`${prospective}\` (from raw span \`${raw}\`) -- a different file with the same basename, not this one. Not ambiguous: the two are simply different paths."
      else
        echo "would resolve to \`${prospective}\` (from raw span \`${raw}\`) if it had been eligible, but it was not accepted as a declaration at all -- and that prospective path is a different file from this one regardless. Not ambiguous: the two are simply different paths."
      fi
      return 0
    fi
    # Strict grammar found no basename match. Try a LOOSE strip
    # (also handles a bare trailing ':' with no digits, and a trailing
    # '#L<n>' anchor) purely to detect a near-match for diagnostic
    # purposes -- this never affects acceptance, only the message.
    loose="$(printf '%s' "$raw" | sed -E 's/#L?[0-9]+(-[0-9]+)?$//; s/:[0-9]*(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*$//')"
    case "$loose" in
      */*) loose_core="$(basename -- "$loose")" ;;
      *)   loose_core="$loose" ;;
    esac
    if [ "$loose_core" != "$ubase" ]; then
      continue
    fi
    if grep -qE ':$' <<< "$raw"; then
      echo "found as \`${raw}\`, but a bare trailing ':' with no line number is not stripped by this parser (accepted: ':<line>', ':<line>-<line>', or a comma-list of either). If this is a line annotation, add the number; if ':' is part of the literal filename, the exact staged path must be written verbatim."
      return 0
    fi
    if grep -qE '#L?[0-9]+(-[0-9]+)?$' <<< "$raw"; then
      echo "found as \`${raw}\`, but a trailing '#L<n>'-style anchor is not a recognized line annotation here (accepted: ':<line>' / ':<line>-<line>', optionally comma-listed). Rewrite as \`<path>:<line>\` if this was meant to disambiguate a line."
      return 0
    fi
    echo "found as \`${raw}\`, but not in a position this parser treats as a declaration: the backtick must be the first non-whitespace content of either a bulleted line, or a continuation line chained to one by a trailing comma on the line before it."
    return 0
  done <<< "$DIAG_RECORDS"
  return 1
}

# print_unexpected_reasons: each unexpected file, followed by why a matching
# name in the declaration did not count.
print_unexpected_reasons() {
  local uf ubase reason
  while IFS= read -r uf; do
    [ -z "$uf" ] && continue
    ubase="$(basename -- "$uf")"
    echo "  ${uf}" >&2
    if reason="$(describe_unexpected_span_issue "$ubase" "$uf")" && [ -n "$reason" ]; then
      echo "    ${reason}" >&2
    else
      echo "    no span matching basename '${ubase}' found anywhere in ${DECLARATION_NAME}." >&2
    fi
  done <<< "$UNEXPECTED"
}

# print_unsupported_spans (CON-325): name, once each, the brace forms and
# globs written in the declaration. Message text only -- nothing is expanded
# and no verdict depends on it.
#   brace form: {a,b} or {1..3} with no space inside the braces.
#   glob: '*', '?' or '[...]' in a span that LOOKS LIKE A PATH, meaning it has
#   no whitespace and has a '/' or a dotted extension (so `Option[T]` or
#   `a ? b : c` are not listed).
# A span that is itself a staged file (`app/[id]/page.tsx`) is never listed.
print_unsupported_spans() {
  local raw rest stripped found="" seen=$'\n'
  local brace_re='\{[^{}[:space:]]*(,|\.\.)[^{}[:space:]]*\}'
  local glob_re='[*?]|\[[^]]+\]'
  [ -n "$DIAG_RECORDS" ] || return 0
  while IFS="$DIAG_FS" read -r raw rest; do
    [ -z "$raw" ] && continue
    stripped="$(strip_line_suffix "$raw")"
    if is_staged_path "$raw" || is_staged_path "$stripped"; then
      continue
    fi
    if ! [[ "$raw" =~ $brace_re ]]; then
      [[ "$raw" =~ [[:space:]] ]] && continue
      case "$stripped" in
        */*|*.[A-Za-z0-9]*) ;;
        *) continue ;;
      esac
      [[ "$stripped" =~ $glob_re ]] || continue
    fi
    case "$seen" in
      *$'\n'"$raw"$'\n'*) continue ;;
    esac
    seen="${seen}${raw}"$'\n'
    found="${found} \`${raw}\`"
  done <<< "$DIAG_RECORDS"
  if [ -n "$found" ]; then
    echo "Braces and globs are not expanded, so these declare no changed file:${found} -- write each path in full." >&2
  fi
}

# classify_refusal (CON-238): set LIST_EXIT and LIST_WORD for a list refusal:
# 3 when a non-blank line is not in the documented form, else 4 (no list too).
# It reads lines only; what the guard accepts is decided elsewhere.
classify_refusal() {
  local line form='^- `([^`]+)`( — .*)?$'
  LIST_EXIT=4
  LIST_WORD="LIST-UNDECLARED"
  if [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then
    while IFS= read -r line; do
      [[ "$line" =~ ^[[:space:]]*$ ]] && continue
      [[ "$line" =~ $form ]] && is_staged_path "${BASH_REMATCH[1]}" && continue
      LIST_EXIT=3
      LIST_WORD="LIST-FORMAT"
      echo "Not in the documented form: ${line}" >&2
    done <<< "$STAGED_BLOB"
    [ "$LIST_EXIT" -ne 3 ] || echo "Documented form, one line per changed file and nothing else: - \`full/path\` — rationale" >&2
  fi
  require_reviewed "$UNEXPECTED"
}

# --- D2a/D2b: unparseable/missing declaration while unexpected files remain ---
if [ "$DECLARED_COUNT" -eq 0 ] && [ -n "$UNEXPECTED" ]; then
  if [ "$ALLOW_EMPTY_DECLARATION" -ne 1 ]; then
    classify_refusal
    echo "FAIL ${LIST_WORD} no usable declaration in ${DECLARATION_NAME} while staged files remain outside the allowlist (${CHANGE_DIR_NORM}/**)." >&2
    if [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then
      echo "--- raw ${DECLARATION_NAME} content (staged) ---" >&2
      printf '%s\n' "$STAGED_BLOB" >&2
      echo "------------------------------------------------" >&2
      # CON-325: only when no span was in a position to count; otherwise the
      # per-file reasons below say what was wrong and this would be false.
      if [ -n "$DIAG_RECORDS" ] && [ "$ANY_ELIGIBLE" -eq 0 ]; then
        echo "Note: the file above DOES contain backtick-quoted, path-shaped spans -- none of" >&2
        echo "them are in a position this parser recognizes as a declaration (a bulleted line, or" >&2
        echo "a continuation line chained to one by a trailing comma). Check formatting before" >&2
        echo "assuming this file declares nothing at all." >&2
      fi
    else
      echo "(no staged declaration blob exists at ${DECLARATION_INDEX_PATH})" >&2
    fi
    echo "Staged paths outside the allowlist:" >&2
    if [ "$STAGED_BLOB_PRESENT" -eq 1 ]; then
      print_unexpected_reasons
      print_unsupported_spans
    else
      printf '%s' "$UNEXPECTED" | sed 's/^/  /' >&2
    fi
    echo "Pass --allow-empty-declaration to proceed anyway, or append the real paths to ${DECLARATION_NAME} and re-run." >&2
    exit "$LIST_EXIT"
  fi
  # --allow-empty-declaration explicitly opts in for this case: proceed to
  # commit without the generic "unexpected staged file" hard stop below,
  # which exists to guard the case where a declaration WAS parseable.
else
  # --- Any staged path outside the allowed union is a hard stop ---
  if [ -n "$UNEXPECTED" ]; then
    classify_refusal
    echo "FAIL ${LIST_WORD} staged file set exceeds the run's declared touched-file set. Unexpected file(s):" >&2
    print_unexpected_reasons
    print_unsupported_spans
    echo "(allowed: ${CHANGE_DIR_NORM}/** plus paths declared in the staged declaration at ${DECLARATION_INDEX_PATH})" >&2
    echo "Declaration format: a path is declared by a backtick-quoted span whose backtick is the" >&2
    echo "FIRST non-whitespace content of either a bulleted line ('-'/'*'), or a continuation line" >&2
    echo "chained to one by a trailing comma on the line before it -- the chain breaks the moment a" >&2
    echo "scanned line does not end in a comma. An optional trailing ':<line>' or ':<line>-<line>'" >&2
    echo "(comma-listed combinations of either) is stripped before matching. A bare basename in a" >&2
    echo "comma-joined list resolves only by inheriting the directory of the nearest full-path span" >&2
    echo "declared earlier in the SAME chain -- never against the staged file set. A name with no" >&2
    echo "slash and no extension (such as Dockerfile) counts only when the whole span is the path of" >&2
    echo "a changed root file. Braces and globs are not expanded." >&2
    echo "Refusing to commit. Investigate before re-running." >&2
    exit "$LIST_EXIT"
  fi
fi

# --- Guard passed: reset against the merge-base, never the base ref's live
# tip, then create the squash commit ---
if [ "$DRY_RUN_MODE" = "1" ]; then
  echo "READY dry run: guard passed, nothing committed (DRY_RUN=1)"
  exit 0
fi

# --- CON-170 D2: record the pre-reset HEAD so any non-success exit below
# this point can restore the branch to exactly the state it held when the
# script was invoked. Fail loudly if it cannot be read -- proceeding without
# a restore point would silently reintroduce the stranding defect this
# change exists to fix. ---
if ! PRE_SQUASH_HEAD="$(git_wt rev-parse HEAD 2>/dev/null)" || [ -z "$PRE_SQUASH_HEAD" ]; then
  echo "FAIL could not record pre-squash HEAD before resetting; refusing to proceed" >&2
  exit 1
fi

# restore_pre_squash_head: `--soft` back to the recorded HEAD. `--soft` only
# moves the ref -- it never touches the index or working tree -- so this is
# always a safe, non-destructive undo of the forward `--soft` reset below
# (D2). A hook that mutated the index before failing (e.g. `lint --fix` +
# `git add`) is not undone by this -- the script performs no index mutation
# of its own and restores the ref faithfully; it cannot unilaterally
# guarantee a third party made none.
restore_pre_squash_head() {
  if ! git_wt reset --soft "$PRE_SQUASH_HEAD" >/dev/null 2>&1; then
    CURRENT_HEAD="$(git_wt rev-parse HEAD 2>/dev/null || echo "<unreadable>")"
    echo "FAIL could not restore HEAD to ${PRE_SQUASH_HEAD} (current HEAD: ${CURRENT_HEAD})." >&2
    echo "The branch may be left at an intermediate state. Recover manually via the reflog (git reflog)." >&2
    return 1
  fi
  return 0
}

# --- CON-170 D2: arm an EXIT trap covering the reset->commit interval, so an
# abnormal, catchable termination (SIGTERM/SIGINT/SIGHUP; a harness kill or a
# closed terminal) between the reset and the commit also restores the branch
# rather than leaving it stranded at the merge-base. SIGKILL is uncatchable
# and is outside this guarantee. Disarmed immediately after a successful
# commit so it can never fire on the success path. ---
trap 'restore_pre_squash_head' EXIT

if ! git_wt reset --soft "$MERGE_BASE" >/dev/null 2>&1; then
  echo "FAIL git reset --soft ${MERGE_BASE} failed" >&2
  exit 1
fi

if ! git_wt commit -q -m "$SUBJECT" >/dev/null 2>&1; then
  echo "FAIL git commit failed after guard passed" >&2
  if restore_pre_squash_head; then
    echo "Branch restored to pre-squash HEAD ${PRE_SQUASH_HEAD}." >&2
  fi
  exit 1
fi

trap - EXIT

echo "READY squash commit created on $(git_wt rev-parse --abbrev-ref HEAD 2>/dev/null || echo HEAD)"
exit 0
