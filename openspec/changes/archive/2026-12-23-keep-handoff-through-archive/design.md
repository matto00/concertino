## Context

`lib/cli/render.js`'s `specArchive` block renders
`rm -f <changeDir>/files-modified.md` before the archive command.
`squash-branch.sh` (run before the archive) reads that file as the declared
touched-file set. `openspec archive` moves the whole change directory, extra
files included (checked with a real archive on openspec 1.10.0: reports move as
100% renames).

## Goals / Non-Goals

**Goals:** nothing is deleted at archive time; the handoff has a name that says
what it is; no audit record is lost.

**Non-Goals:** proving the harness warning is gone (not reproduced, see
ticket.md); probing the harness classifier; changing how reports are relocated
(`openspec archive` owns that move); editing already-archived changes; any
guard, permission or settings change.

## Decisions

1. **Rename to `changed-files.md`.** Same format, so the squash parser is
   unchanged. `.txt` was considered; keeping `.md` leaves the parser, the
   backtick-bullet convention and rendering as they are.
2. **Delete nothing.** Remove the `rm -f` line and its explanation from the
   archive block and say that the handoff is archived with the change. The only
   stated reason for the `rm` was spec-hygiene checks. `openspec` ignores extra
   files, as it already does for the reports.
3. **Legacy fallback in `squash-branch.sh`.** The declaration is
   `changed-files.md`, unless it exists neither on disk nor in the index and
   `files-modified.md` does exist. Every existing refusal (on disk but unstaged, index and
   worktree differ, no usable declaration) applies unchanged to whichever name
   was chosen, and messages name that file. The fallback never merges the two
   and never widens the allowlist. Without it, a run whose executor wrote the old
   name before a sync would fail closed at Delivery.
4. **Relocation left as is.** A `git mv` would not change what `openspec
   archive` does (it also updates specs), and there is no evidence it matters.

## Risks / Trade-offs

- A consumer's own hygiene hook might reject an unexpected file in an archived
  change. Not checked: consumer repos are out of bounds for this run. It would
  fail loudly at commit, not silently.
- The warning may still appear (relocation may be the trigger). Stated as
  unverified.

## Verification

Tests: the rendered archive block contains no deletion of the handoff; the squash
guard passes with `changed-files.md`, with only the legacy name, and prefers the
new name when both exist; existing refusals still fire under the new name. A real
`openspec archive` in a temporary scratch repo, following the new rendered
commands, shows the handoff present in the archive directory and every other file
present, with no deletion in the commit.
