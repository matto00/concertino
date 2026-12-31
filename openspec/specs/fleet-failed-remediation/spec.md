# fleet-failed-remediation Specification

## Purpose
Says how a run's log records a manual status override.
## Requirements
### Requirement: A run with a `run.override` event reports that overridden status, at the highest precedence
`lib/ui/reducer.js`'s `deriveStatus` SHALL return the status carried by a
run's most recently-applied `run.override` event, ahead of every other
precedence branch (live escalation, `endStatus`, window liveness), for as
long as that event is present in the run's log. `applyEvent` SHALL set
`run.override` from a `run.override` event's `status` field.

#### Scenario: A failed run with a `run.override` status of done reports as done
- **GIVEN** a run's event log contains a `run.end` event with a non-delivered
  status (e.g. `escalated`)
- **AND** the log subsequently contains a `run.override` event with
  `status: 'done'`
- **WHEN** the reducer folds this run's events
- **THEN** `run.status` is `'done'`

#### Scenario: A run with no `run.override` event is unaffected
- **GIVEN** a run's event log contains no `run.override` event
- **WHEN** the reducer folds this run's events
- **THEN** `run.status` is derived exactly as before this change
