## ADDED Requirements

### Requirement: cleanup.sh refuses a stack that is not closed

For a `STACK-<n>` run whose stack is open, partly merged or unreadable, `cleanup.sh --phase4` SHALL remove nothing and record no `run.end`, and SHALL name `stack.sh close`. `--force-teardown` SHALL override it, as it overrides the other refusals.

#### Scenario: An open stack
- **WHEN** cleanup runs for a stack that is open, partly merged or whose log cannot be read
- **THEN** it fails, and the worktree, the branch and the log are untouched

#### Scenario: A closed or landed stack
- **WHEN** cleanup runs for a stack that is closed or has landed as a whole
- **THEN** it cleans up as for any run
