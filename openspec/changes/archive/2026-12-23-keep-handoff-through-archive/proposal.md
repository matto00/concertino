## Why

The Delivery archive step deletes the executor's `files-modified.md` just before
moving the change directory. A working artifact with a record-like name that is
removed from disk can read as evidence being destroyed, and the deletion loses a
record the run produced (CON-226).

## What Changes

- The executor's handoff is renamed to `changed-files.md`.
- The archive step no longer deletes it. `openspec archive` carries it into the
  archive directory with the reports.
- The squash guard reads `changed-files.md`, and falls back to the legacy
  `files-modified.md` when no `changed-files.md` exists, so an in-flight run
  started under the old name still delivers.
- Role and law texts that name the handoff are updated.

## Capabilities

### New Capabilities

- `archive-handoff-preservation`: the archive step keeps every file of the
  change directory, the executor's handoff included.

### Modified Capabilities

- `delivery-squash-guard`: the declaration the guard reads is `changed-files.md`,
  with a legacy fallback.

## Impact

`lib/cli/render.js` (archive block), `core/roles/{executor,evaluator,skeptic,orchestrator}.md`,
`core/laws/systematic-debugging.md`, `core/scripts/squash-branch.sh` and its
rendered copy, and tests. Consumers pick this up on their next `concertino sync`.
Whether this silences the harness warning is not established.
