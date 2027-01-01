## Why

The merge auditor writes its report into the change folder, which is already archived by then. The write brings the
folder back with an untracked file, and the auditor's verdict is recorded with `clean: false`. Reproduced at script
level: `?? openspec/changes/x/auditor-report.md`, `"clean":false`.

## What Changes

- For a single PR, `core/roles/auditor.md` writes the report under the worktree's `.concertino/cache/`, the
  project's ignored working state, with a time stamp in the name, and persists it with `--no-clobber`.
- A stack's audit is unchanged.
- No script changes. The clean check is not touched.

## Capabilities

### New Capabilities
- (none)

### Modified Capabilities
- `agent-merge`: where the auditor writes its report before persisting it.

## Impact

`core/roles/auditor.md`, one test, one spec requirement. `lib/next/planning.js` still names `auditor-report.md`;
that stays correct for runs under way and is not edited (CON-343 is in `lib/next`).
