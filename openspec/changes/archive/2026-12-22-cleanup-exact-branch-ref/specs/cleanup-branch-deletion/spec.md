## REMOVED Requirements

### Requirement: cleanup.sh resolves the ticket branch to delete even when the worktree is already gone
**Reason**: Its absent-worktree fallback selected the branch by a naming-convention glob, a pattern-matched target for a destructive step.
**Migration**: Replaced by "cleanup.sh deletes only an exactly identified ticket branch".

## ADDED Requirements

### Requirement: cleanup.sh deletes only an exactly identified ticket branch
`core/scripts/cleanup.sh --phase4` SHALL resolve which branch to delete via, in order: (1) when
`$WORKTREE_PATH` exists, the branch that worktree has checked out, captured before it is removed;
(2) when `$WORKTREE_PATH` does not exist, the exact branch recorded for the run: the `branch` of the
`run.start` events in the ticket's run log whose `worktree` is `$WORKTREE_PATH`. It SHALL NOT
select a branch by glob, suffix or any other pattern match. Step 2 SHALL resolve only when those
events name exactly one distinct branch and `refs/heads/<branch>` exists; otherwise it SHALL delete
no branch, print the reason on stderr, report `branch_local=skipped branch_remote=skipped`, and not
change its exit status for that reason.

#### Scenario: A worktree still present resolves its own checked-out branch
- **WHEN** `cleanup.sh --phase4` runs and `$WORKTREE_PATH` exists
- **THEN** the branch to delete is the one that worktree has checked out, captured before removal

#### Scenario: A worktree already gone resolves the recorded branch only
- **WHEN** `$WORKTREE_PATH` does not exist, the run log records one branch for it, and another
  local branch with a similar name also exists
- **THEN** only the recorded branch proceeds to the content-equality check and the other branch is
  untouched

#### Scenario: The recorded branch is gone and a look-alike exists
- **WHEN** `$WORKTREE_PATH` does not exist, the recorded branch no longer exists locally, and one
  other local branch ends in `/<TICKET_ID>`
- **THEN** no branch is deleted and the reason is printed

#### Scenario: No record, or conflicting records
- **WHEN** `$WORKTREE_PATH` does not exist and the run log is missing, has no matching `run.start`,
  or names more than one distinct branch for that worktree
- **THEN** `cleanup.sh --phase4` reports `branch_local=skipped`, prints the reason, and does not
  attempt any deletion
