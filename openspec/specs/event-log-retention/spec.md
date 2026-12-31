# event-log-retention Specification

## Purpose
Defines the configurable retention policy for `.concertino/runs/<TICKET>/events.jsonl` and the `concertino prune` operation that removes only terminal (`run.end`-emitting), expired run logs while never touching an active run's log.
## Requirements
### Requirement: Retention window is configurable with a documented default
`dashboard.retentionDays` in `concertino.config.json` SHALL bound how long a
terminal run's event log is kept under `.concertino/runs/<TICKET>/` before it
becomes eligible for pruning. When absent, the default SHALL be 30 days. The
field and default SHALL be documented in `docs/config-reference.md` and declared
in `config/concertino.schema.json` under the `dashboard` block.

#### Scenario: Default applies when unset
- **WHEN** `dashboard.retentionDays` is absent from `concertino.config.json`
- **THEN** pruning treats the retention window as 30 days

#### Scenario: Configured value overrides the default
- **WHEN** `dashboard.retentionDays` is set to a positive integer `N`
- **THEN** pruning treats the retention window as `N` days

### Requirement: A run without a terminal event is never pruned
Pruning SHALL only consider a run's log eligible for removal if the log
contains a `run.end` event. A log with no `run.end` event SHALL be treated as
belonging to an active run and SHALL never be removed, regardless of the
log file's age.

#### Scenario: Active run's log survives an aggressive retention window
- **GIVEN** a run's log has no `run.end` event
- **AND** the log file's mtime is older than the configured retention window
- **WHEN** pruning runs
- **THEN** the run's log directory is not removed

#### Scenario: Terminal run's log is pruned once past the retention window
- **GIVEN** a run's log contains a `run.end` event
- **AND** the log file's mtime is older than the configured retention window
- **WHEN** pruning runs
- **THEN** the run's entire `.concertino/runs/<TICKET>/` directory is removed

#### Scenario: Terminal run's log is kept while inside the retention window
- **GIVEN** a run's log contains a `run.end` event
- **AND** the log file's mtime is within the configured retention window
- **WHEN** pruning runs
- **THEN** the run's log directory is not removed

### Requirement: Pruning is exposed as an explicit command
Pruning SHALL be runnable with `concertino prune [--dry-run]`. A `--dry-run`
invocation SHALL report what would be removed without modifying disk.

#### Scenario: Explicit prune removes eligible logs
- **WHEN** a user runs `concertino prune`
- **THEN** every eligible run's log directory is removed and reported

#### Scenario: Dry run reports without deleting
- **WHEN** a user runs `concertino prune --dry-run`
- **THEN** eligible run directories are reported as would-be-removed
- **AND** no file or directory under `.concertino/runs/` is modified
