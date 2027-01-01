## Why

A worktree lies at `<worktree base>/<branch>`, usually `<base>/<type>/<slug>/<TICKET>`. `cleanup.sh --phase4` removes the worktree and leaves the `<slug>` folder, so one empty folder stays for every delivered ticket.

## What Changes

- `core/scripts/cleanup.sh`: once the worktree is gone (`WT_OK=ok`), run a plain `rmdir` on the one folder that held it, only when that folder lies strictly inside the worktree base. A failing `rmdir` changes nothing else.
- The rendered copy `scripts/concertino/cleanup.sh` is refreshed to match.
- A new test file reproduces the leftover folder and covers the cases that must stay.

## Capabilities

### New Capabilities
- `cleanup-branch-folder`: what `cleanup.sh --phase4` does with the folder that held the removed worktree.

### Modified Capabilities

## Impact

`core/scripts/cleanup.sh`, its rendered copy, one test file, one new spec. No change to exit status or the `RESULT` line.
