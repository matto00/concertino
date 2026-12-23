# local-ticket-state-durability Specification

## Purpose
Make `set-ticket-state.sh`'s local-provider status write-backs durable — committed to git history when the checkout is clean and on the base branch, and pushed only when the project opts in — without leaving the main checkout dirty for the whole run or making cleanup report divergence.

## Requirements

### Requirement: set-ticket-state.sh commits its own write when the tickets directory is a git working tree
`core/scripts/set-ticket-state.sh` SHALL, when `<tickets-dir>` is inside a git
working tree, commit **only** the rewritten ticket file (never a whole-tree
commit), with a message identifying the ticket id and new state, if and only if
all of these held before the rewrite: the checked-out branch is the configured
base branch (`CONCERTINO_BASE_BRANCH`, default `main`); the working tree is
clean; and the ticket file is tracked. Clean means no uncommitted difference in
any tracked file, ignoring pending state writes (a ticket file whose only
difference from `HEAD` is its frontmatter `state:` line); untracked files never
count. When any does not hold, the script SHALL still rewrite the file, SHALL
NOT commit or push, SHALL print a stderr note naming the reason and the recovery
command, and SHALL exit 0 with `OK <id> <state>`. Outside a git working tree it
SHALL only rewrite the file.

#### Scenario: A later write after a skipped one
- **WHEN** one ticket has an uncommitted pending state write and the checkout is
  otherwise clean on the base branch
- **THEN** a write to another ticket commits only that ticket's file, and a
  write to the same ticket commits it

#### Scenario: Tickets directory is a real git working tree
- **WHEN** the script runs in a clean checkout on the base branch
- **THEN** only the ticket file is committed and the tree is left clean

#### Scenario: An unrelated dirty file in the same checkout is left untouched
- **WHEN** an unrelated tracked file has an uncommitted change
- **THEN** that change is neither staged nor committed

#### Scenario: Checkout has an unrelated tracked change
- **WHEN** another tracked file is modified or staged
- **THEN** the ticket file is rewritten but nothing is committed or pushed, the
  other change is untouched, and a note names the reason

#### Scenario: Checkout is not on the base branch
- **WHEN** `HEAD` is another branch or detached
- **THEN** the ticket file is rewritten, no commit is made, and a note names
  the reason

#### Scenario: Tickets directory is not a git working tree
- **WHEN** `<tickets-dir>` has no enclosing git repository
- **THEN** the file is rewritten, no git write is attempted, and it exits 0

### Requirement: set-ticket-state.sh makes one best-effort push attempt after committing
The script SHALL NOT push unless `CONCERTINO_TICKET_STATE_PUSH` is exactly
`true`, rendered from `ticketProvider.pushStateChanges` (boolean, default
`false`). When opted in, it SHALL after a successful commit make exactly one
non-forced push of the base branch to `CONCERTINO_BASE_REMOTE` (default
`origin`), never retrying, rebasing or forcing; a failed push SHALL NOT change
the exit code or the `OK <id> <state>` output and SHALL print a stderr note.
`concertino validate` SHALL reject a non-boolean `pushStateChanges`.

#### Scenario: Default configuration
- **WHEN** a commit is made and the opt-in is unset or `false`
- **THEN** no push is attempted and nothing is printed about pushing, whether
  or not a remote exists

#### Scenario: Push succeeds
- **WHEN** the opt-in is `true` and the remote accepts the push
- **THEN** the remote branch includes the ticket-state commit

#### Scenario: Push is rejected
- **WHEN** the opt-in is `true` and the remote has moved ahead
- **THEN** the remote is unchanged, the commit stays local, a note is printed,
  and the script exits 0

#### Scenario: Detached HEAD at the tickets directory
- **WHEN** the tickets checkout has a detached `HEAD`
- **THEN** no commit and no push are made, a note names the reason, and the
  script exits 0

### Requirement: Ticket-state writes are serialised per repository
Inside a git working tree the script SHALL hold a lock shared by every worktree
of the repository across its check, write, commit and push. If the lock is not
obtained within a bounded wait it SHALL change nothing, print the lock's path
and exit 1.

#### Scenario: Concurrent writers
- **WHEN** several invocations for different tickets run at once in one checkout
- **THEN** all succeed, each gets its own single-file commit, and the tree is
  left clean

#### Scenario: Lock held by another process
- **WHEN** the lock stays held for the whole bounded wait
- **THEN** the ticket file is unchanged and the script exits 1 naming the lock

### Requirement: Cleanup reconciles a base that is ahead only by ticket-state commits
`cleanup.sh` SHALL, when every local-only commit on the base branch is a
single-parent ticket-state commit changing only the `state:` line of that
ticket's file, not escalate `diverged`: if the remote tip is already an ancestor
of the local tip it SHALL report the base as current and change nothing;
otherwise it SHALL, under the same lock, replay those commits onto the remote
tip and report the base as updated, whether the base is checked out clean or
checked out nowhere. If replay is not possible it SHALL leave every ref and file
as it was and escalate as before. Any other local-only commit SHALL leave the
existing `diverged` behaviour unchanged. It SHALL NOT push.

#### Scenario: Local is only ahead by ticket-state commits
- **WHEN** the remote base has not moved and the local base holds unpushed
  ticket-state commits
- **THEN** nothing is rewritten and no escalation is raised, even with other
  uncommitted changes present

#### Scenario: Base branch is checked out nowhere
- **WHEN** both moved and no worktree has the base branch checked out
- **THEN** the base branch ref is moved to the replayed tip without escalation

#### Scenario: An untracked file is present
- **WHEN** both moved and the base worktree holds an untracked file
- **THEN** the replay still happens and the untracked file is untouched

#### Scenario: Only ticket-state commits are local
- **WHEN** the remote base has advanced and the local base holds only unpushed
  ticket-state commits
- **THEN** cleanup leaves the local base at the remote tip plus those commits,
  raises no escalation, and the remote is unchanged

#### Scenario: A non-ticket commit is also local
- **WHEN** the local-only range holds any other commit
- **THEN** the local base is not rewritten and `diverged` is handled as before

#### Scenario: Replay conflicts
- **WHEN** the remote changed the same ticket line
- **THEN** the local base tip and files are unchanged, and `diverged` is handled
  as before
