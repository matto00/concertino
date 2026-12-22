# cleanup-target-resolution Specification

## Purpose
Defines how Phase-4 cleanup identifies the repository it operates on: from its worktree argument, never from the caller's working directory.

## Requirements

### Requirement: Cleanup targets the repository of the worktree argument
`cleanup.sh` SHALL derive the repository it operates on from its `WORKTREE_PATH` argument and SHALL NOT derive it from the caller's working directory. Lease checks and emitted events SHALL resolve to that same repository, whatever `GIT_*` variables are set. When the target repository has its own `scripts/concertino/` helpers and configuration, those SHALL be used and another repository's configuration SHALL NOT apply to it.

#### Scenario: Cwd in another repository
- **WHEN** `cleanup.sh --phase4` runs with cwd in repository A and a worktree of repository B as argument
- **THEN** B's worktree and merged branch are removed, `run.end` is written under B's `.concertino/runs`, and A is unchanged

#### Scenario: Auditor lease held in the target repository
- **WHEN** repository B holds an auditor lease on the worktree and cleanup runs with cwd in repository A
- **THEN** cleanup refuses and the worktree remains

#### Scenario: Worktree already absent
- **WHEN** the worktree directory is gone and its path lies inside repository B
- **THEN** cleanup resolves B from that path and completes, whatever the cwd

#### Scenario: Ambient git environment points elsewhere
- **WHEN** `GIT_DIR` names repository A and cleanup runs on a worktree of repository B
- **THEN** B's lease is honoured and `run.end` is written under B

#### Scenario: Derived checkout does not own the worktree
- **WHEN** the parent of the worktree's common git directory is not a checkout sharing that directory
- **THEN** cleanup fails as for an underivable repository

### Requirement: Underivable repository fails without side effects
When the repository cannot be derived from the arguments, `cleanup.sh` SHALL exit non-zero with a message naming the path, report every RESULT field as `not-attempted`, and SHALL NOT stop servers, remove anything, delete any branch or emit `run.end`.

#### Scenario: Path outside any repository while cwd is inside one
- **WHEN** the argument is not a worktree and no repository can be derived from it, and cwd is inside a repository
- **THEN** cleanup fails as above and the cwd repository is unchanged
