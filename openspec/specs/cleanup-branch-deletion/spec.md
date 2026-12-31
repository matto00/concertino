# cleanup-branch-deletion Specification

## Purpose
cleanup.sh --phase4 deletes the ticket's merged local and remote branch by content-equality against the fetched base, never by merge-ancestry, and only after the worktree using it has been removed.

## Requirements

### Requirement: cleanup.sh deletes the ticket branch by content-equality, not merge-ancestry
`core/scripts/cleanup.sh --phase4` SHALL determine whether the ticket branch is safe to delete
by comparing its content against the fetched base branch — `git diff <base_remote>/<base_branch>
<branch>` (two-dot form) being empty — NOT by `git branch -d`'s merge-ancestry check, and NOT by
the three-dot form `git diff <base_remote>/<base_branch>...<branch>` (merge-base-relative, not
content-equality — non-empty for exactly the squash-merge case this requirement exists to
handle). It SHALL NOT treat a `git branch -d` refusal, or an equivalent ancestry-based signal, as
proof that unmerged work exists.

#### Scenario: A squash-merged branch is recognized as safe to delete
- **WHEN** the ticket branch was squash-merged into the base branch (so its commits are not
  ancestors of the base branch's tip, but its content is identical)
- **THEN** `cleanup.sh --phase4` deletes the branch, because content-equality confirms it, even
  though `git branch -d` would have refused

#### Scenario: A branch with genuinely unmerged content is left alone
- **WHEN** `git diff <base_remote>/<base_branch> <branch>` (two-dot form) is non-empty
- **THEN** `cleanup.sh --phase4` does not delete the branch and reports `branch_local=skipped` in
  its `RESULT` line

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

### Requirement: cleanup.sh never deletes the base branch
`core/scripts/cleanup.sh --phase4` SHALL NOT attempt to delete the configured base branch
(`CONCERTINO_BASE_BRANCH`, default `main`), regardless of what branch a worktree reports as
checked out.

#### Scenario: A worktree misconfigured onto the base branch is not deleted
- **WHEN** the worktree's checked-out branch happens to equal the configured base branch
- **THEN** `cleanup.sh --phase4` does not attempt to delete it and reports `branch_local=skipped`

### Requirement: Remote branch deletion is best-effort and does not fail the run
`core/scripts/cleanup.sh --phase4` SHALL attempt to delete the ticket branch on the configured
base remote once local content-equality has been confirmed, but a failure to do so (including the
remote branch already being absent, e.g. via the host's "delete branch on merge" default) SHALL
NOT cause the script to exit non-zero.

#### Scenario: The remote branch is already gone
- **WHEN** the remote branch was already deleted (e.g. by GitHub's delete-on-merge setting) before
  `cleanup.sh --phase4` runs
- **THEN** the remote-delete attempt fails harmlessly, `branch_remote=fail_or_absent` is reported
  in the `RESULT` line, and the script's exit code is unaffected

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

### Requirement: cleanup.sh refuses a stack that is not closed

For a `STACK-<n>` run whose stack is open, partly merged or unreadable, `cleanup.sh --phase4` SHALL remove nothing and record no `run.end`, and SHALL name `stack.sh close`. `--force-teardown` SHALL override it, as it overrides the other refusals.

#### Scenario: An open stack
- **WHEN** cleanup runs for a stack that is open, partly merged or whose log cannot be read
- **THEN** it fails, and the worktree, the branch and the log are untouched

#### Scenario: A closed or landed stack
- **WHEN** cleanup runs for a stack that is closed or has landed as a whole
- **THEN** it cleans up as for any run
