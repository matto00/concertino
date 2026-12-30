## Why

When `git worktree remove --force` fails after git has already unregistered the worktree, `cleanup.sh --phase4` exits on the spot: files stay on disk and local `main` is never fast-forwarded. The `RESULT` line also says `worktree=not-attempted` although a removal was attempted.

## What Changes

- A failed removal no longer ends the script at once. When something remains on disk it reports `worktree=fail`, skips branch deletion, still attempts the fast-forward, and then exits non-zero without `run.end` and without the `READY` line. When nothing remains, the run continues as a clean one.
- When git failed and every safety condition can be shown (see design), the script finishes the removal with `rm -rf` and the run then continues as a clean one.
- Otherwise the folder is left in place, with its exact path and the unmet condition printed.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `cleanup-failure-visibility`: a failed worktree removal may be finished by a guarded fallback; a remaining folder fails the run after the fast-forward instead of at once.
- `cleanup-branch-deletion`: no branch is deleted when the worktree removal failed.

## Impact

`core/scripts/cleanup.sh`, its rendered copy `scripts/concertino/cleanup.sh`, and a new test file under `test/scripts/`.
