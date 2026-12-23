# delivery-commit-wait Specification

## Purpose
Make a Delivery commit that outlasts its tool call waitable in-turn, counting it done only when the command succeeded and HEAD moved.

## Requirements

### Requirement: A Delivery commit wait asserts that HEAD moved

The system SHALL provide a wait for a commit command that reports success only when that command has ended with status 0 and the worktree's HEAD differs from the HEAD recorded before the command started. The presence of a sentinel file or of `COMMIT_EDITMSG` alone MUST NOT count as success.

#### Scenario: HEAD did not move
- **WHEN** the command ends with status 0 and HEAD equals the recorded sha
- **THEN** the wait fails

#### Scenario: The pre-commit hook fails
- **WHEN** the hook makes the commit fail
- **THEN** the wait fails and names the command's exit status

#### Scenario: HEAD moved before the command ended
- **WHEN** HEAD differs from the recorded sha but the command has not reported a status
- **THEN** the wait reports it is still pending, not success

### Requirement: The wait is bounded on wall clock and returns in-turn

Each wait call SHALL end within its stated bound, reporting pending when the command is still running, and the total wait from the start SHALL be bounded on wall-clock time, after which it fails.

#### Scenario: Hook outlasts one call
- **WHEN** the hook is still running at the end of a wait call
- **THEN** the call reports pending, and a later call reports success once the commit lands

#### Scenario: Status never arrives
- **WHEN** the total bound passes with no status
- **THEN** the wait fails as blocked

### Requirement: Delivery instructions use the wait

The orchestrator's Delivery instructions SHALL run each commit through the wait, SHALL state that ending a turn while a commit or CI poll is outstanding is a stall, and SHALL forbid re-running a commit as a recovery, stating that this overrides the generic long-command rule's permission to re-run a command that ended without a result.

#### Scenario: Rendered for any harness
- **WHEN** a consumer is synced
- **THEN** the rendered orchestrator doc carries the Delivery commit wait and the no-stall and no-re-run rules
