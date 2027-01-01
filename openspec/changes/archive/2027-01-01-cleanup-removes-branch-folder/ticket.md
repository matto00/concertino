# CON-119: Cleanup leaves no empty folder behind

## Description

After a ticket is cleaned up, the folder that held its worktree is gone too when nothing else is in it.

**Why:** A worktree lies in a folder named after its branch. Cleanup removes the worktree and leaves that folder, so one empty folder stays for every delivered ticket. About 90 in this repository on 2027-01-01.

## Done when

- After `cleanup.sh --phase4` removed a worktree, its branch folder is gone when it is empty. (fails today)
- A branch folder that holds anything else, such as another ticket's worktree, stays untouched, and cleanup still succeeds.
- The folder that holds all worktrees is never removed.

## Must not

- Delete a folder with any content, or a folder outside the worktree base.
- Clean up folders of earlier tickets.

## Notes

Surfaces: data deletion. Decide: none.
Agent notes (may be stale): `core/scripts/cleanup.sh`, after `git worktree remove`. `rmdir` refuses a folder that is not empty.
