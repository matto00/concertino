## Why

With the worktree already absent, `cleanup.sh --phase4` picks the branch to delete (locally and on the remote) by the glob `*/<TICKET_ID>`. A destructive step should act only on a ref the run is known to own. The run records it in its `run.start` event.

## What Changes

- The worktree-absent path resolves the branch from the run's recorded `run.start` events, not from a glob.
- When no single exact ref can be resolved, no branch is deleted and the reason is printed.
- The content-equality diff and the remote delete name the fully qualified `refs/heads/<branch>`.
- Tests for the absent-worktree path are updated and extended.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cleanup-branch-deletion`: how the branch is resolved when the worktree is gone.

## Impact

`core/scripts/cleanup.sh`, its tracked rendered copy `scripts/concertino/cleanup.sh`, `test/scripts/cleanup.test.sh`. A run whose event log is missing now leaves its branch behind where the glob would have deleted it.
