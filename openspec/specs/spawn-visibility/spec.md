# spawn-visibility Specification

## Purpose
Says how readers treat the `run.spawn` event that older run logs hold. Nothing writes it now.
## Requirements
### Requirement: `run.spawn` does not change what `run.telemetry` means
The reducer SHALL record a `run.spawn` event's timestamp on the run (as `spawnedAt`) without classifying it as tier-2 or tier-3 telemetry. `run.telemetry` SHALL continue to reflect only the presence of `run.start`/`gate.result` (`'partial'`) or `phase.enter`/etc. (`'full'`) events; a run whose only event is `run.spawn` SHALL still report `telemetry: 'none'`.

#### Scenario: A spawn-only run still reports no telemetry
- **WHEN** a run's event log contains only a `run.spawn` event
- **THEN** `run.telemetry` is `'none'`, and `run.spawnedAt` is set to that event's timestamp

### Requirement: A spawn-only run is never pruned as terminal
A run whose event log contains a `run.spawn` event but no `run.end` event SHALL never be selected for retention pruning (`retention.js`), the same guarantee given to any other run with no `run.end`.

#### Scenario: A spawn-only run is not pruned by retention
- **WHEN** a run's only event is `run.spawn` and no `run.end` has ever been recorded
- **THEN** retention pruning treats this run as ineligible for deletion, regardless of the log file's age
