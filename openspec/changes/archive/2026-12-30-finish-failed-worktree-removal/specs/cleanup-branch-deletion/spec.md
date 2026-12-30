## MODIFIED Requirements

### Requirement: The worktree is removed before the branch it used is deleted
`core/scripts/cleanup.sh --phase4` SHALL remove the worktree using the ticket branch before
attempting to delete that branch, since `git branch -D` fails while a worktree still has the
branch checked out. When the worktree folder could not be removed, it SHALL delete no branch,
locally or on the remote.

#### Scenario: Branch deletion is attempted only after worktree removal
- **WHEN** `cleanup.sh --phase4` runs on a worktree still checked out to the ticket branch
- **THEN** the worktree removal step completes before any `git branch -D` call is attempted, and
  when the folder remains no such call is made and the `RESULT` line shows
  `branch_local=skipped branch_remote=skipped`
