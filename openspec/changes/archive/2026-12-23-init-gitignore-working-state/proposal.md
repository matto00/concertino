## Why

After `concertino init`, a consuming project's `.concertino/` (worktrees, run logs, a cache of full ticket text) is untracked but not ignored, so `git add -A` can commit it. Nothing warns about it.

## What Changes

- `concertino init` appends a marked block to `<out>/.gitignore` for Concertino working state and config-derived files. Append-only and idempotent.
- `concertino doctor` warns when git does not ignore `.concertino/` working state.
- Docs describe the block and how it relates to the two rendered-output setups.

## Capabilities

### New Capabilities

- `init-gitignore`: what `init` ignores in a consuming project and how `doctor` reports a missing ignore.

### Modified Capabilities

None.

## Impact

`lib/cli/init.js`, a new `lib/cli/gitignore.js`, `lib/cli/doctor.js`, `docs/config-reference.md`, `docs/adapting-to-your-project.md`, tests. No script under `core/`, no agent guard change, no `.claude/settings.json` change, and this repository's own `.gitignore` is not edited.
