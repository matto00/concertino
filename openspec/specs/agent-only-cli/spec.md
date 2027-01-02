# agent-only-cli Specification

## Purpose
What the CLI, scripts and fleet pane do now that there is no terminal dashboard and no second answer path.

## Requirements

### Requirement: Concertino has no terminal dashboard

The CLI SHALL offer no interactive dashboard. Bare `concertino` SHALL print the fleet snapshot, and
`concertino watch` SHALL exit non-zero with a message that names `concertino fleet`.

#### Scenario: Bare command
- **WHEN** `concertino` runs with no subcommand
- **THEN** it prints what `concertino fleet` prints and exits with the same status

#### Scenario: Removed watch command
- **WHEN** `concertino watch` runs
- **THEN** it exits non-zero, starts nothing, and names `concertino fleet`

### Requirement: There is one answer path

`concertino answer` SHALL exit non-zero and record nothing, naming `concertino ask` and `concertino sync`.
`emit-event.sh` SHALL refuse `--await` and `--wait-only` with a non-zero exit and write nothing.

#### Scenario: An older project records a chat answer
- **WHEN** `concertino answer CON-1 yes` runs
- **THEN** it exits non-zero, writes no file or event, and says how to get the question answered

#### Scenario: A removed wait mode
- **WHEN** `emit-event.sh escalation --await ...` runs
- **THEN** it exits non-zero and the run log is unchanged

### Requirement: Cleanup never asks about a fast-forward

When the local base branch cannot be fast-forwarded, cleanup SHALL print a warning, record it as `gate.warning`,
leave the branch as it is and continue.

#### Scenario: Dirty base
- **WHEN** the base worktree has uncommitted changes at cleanup
- **THEN** cleanup warns, raises no escalation, and waits for nothing

### Requirement: The fleet pane shows an open question and cannot draft an answer

The pane SHALL show an open question and its options and SHALL offer no control that composes or submits an answer.

#### Scenario: Open question
- **WHEN** a lane has an open question
- **THEN** its text and options are shown and no option button, input or draft button is rendered

### Requirement: The driver runs address-failure

`/concertino-address-failure <TICKET_ID>` SHALL work when the driver session runs it, for a run that stopped before
delivery, without any dashboard state.

#### Scenario: A stopped run
- **WHEN** the driver runs the command for a run with no live agent
- **THEN** the orchestrator runs the Address-Failure entry point from the run log and worktree

### Requirement: Old config and old logs stay valid

A config that sets a `dashboard` key only the dashboard read SHALL still pass `validate` and `sync`. Events written
by earlier versions SHALL still be read by `fleet` and `report`.

#### Scenario: helio's config
- **WHEN** a config sets `dashboard.launchPad.enabled`
- **THEN** `validate` passes and the key has no effect
