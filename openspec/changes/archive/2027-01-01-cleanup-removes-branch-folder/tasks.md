## 1. Reproduce

- [x] 1.1 Add `test/scripts/cleanup-branch-folder.test.sh`, with its own temporary repositories only, and show that the empty-folder case fails before the fix.

## 2. Fix

- [x] 2.1 `core/scripts/cleanup.sh`: remove the holding folder as design.md decisions 1 to 4 say. Local change, no restyling.
- [x] 2.2 Refresh the rendered copy `scripts/concertino/cleanup.sh` (it differs only by the banner line).

## 3. Verify

- [x] 3.1 The test covers: empty folder removed and the level above stays; folder with another worktree or a file stays and cleanup succeeds; one-part branch leaves the base; folder outside the base stays; base reached through a symlink; already-absent worktree.
- [x] 3.2 Run the gates.
