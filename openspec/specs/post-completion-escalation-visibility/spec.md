# post-completion-escalation-visibility Specification

## Purpose
Says how the reducer treats an escalation raised after a run's `run.end` has already fired (e.g. the orchestrator's one-shot post-cleanup follow-up). The reducer takes optional per-run liveness data (`window.alive`); the rules below are about that data.
## Requirements
### Requirement: A live escalation raised after `run.end` is not treated as stale merely because the run ended
`lib/ui/reducer.js`'s `escalationStale` computation SHALL consider an
escalation stale if and only if the run's liveness data says it is not
alive (`run.window` present and `run.window.alive === false`) or there is no
liveness data for the run at all. It SHALL NOT additionally treat
`run.endStatus` being set (i.e. a `run.end` event already logged) as, on its
own, sufficient to mark a live run's escalation stale.

#### Scenario: An escalation raised after run.end, with the run alive, is not stale
- **GIVEN** a run's event log contains a `run.end` event
- **AND** that run's event log subsequently contains an `escalation.raised`
  event
- **AND** the run's liveness data says it is alive
- **WHEN** the reducer folds this run's events
- **THEN** `run.escalationStale` is `false`

#### Scenario: An escalation raised after run.end, with no liveness data, is stale
- **GIVEN** a run's event log contains a `run.end` event followed by an
  `escalation.raised` event
- **AND** no liveness data exists for this run
- **WHEN** the reducer folds this run's events
- **THEN** `run.escalationStale` is `true`

#### Scenario: An escalation raised after run.end, for a dead run, is stale
- **GIVEN** a run's event log contains a `run.end` event followed by an
  `escalation.raised` event
- **AND** the run's liveness data says it is not alive
- **WHEN** the reducer folds this run's events
- **THEN** `run.escalationStale` is `true`

### Requirement: A run with a live post-completion escalation reports status `needs-you`, not `done`/`failed`
`lib/ui/reducer.js`'s `deriveStatus` SHALL return `needs-you` for a run that
has a non-stale escalation (per the requirement above), even when
`run.endStatus` is set, for as long as the run remains alive and the
escalation remains unanswered. Once the escalation is answered or times out
(clearing `run.escalation`) or the run is no longer alive (making it stale), the
existing `endStatus` precedence applies.

#### Scenario: A delivered run with a live follow-up escalation is needs-you
- **GIVEN** a run's event log contains a `run.end` event with
  `status=delivered`
- **AND** a subsequent `escalation.raised` event with the run alive
- **WHEN** the reducer folds this run's events
- **THEN** this run's `status` is `needs-you`

#### Scenario: Once answered, the same run reverts to done
- **GIVEN** the run from the scenario above
- **WHEN** an `escalation.answered` event is subsequently logged
- **THEN** `run.escalation` is cleared and `run.status` returns to `done`
  (from `run.endStatus`)

#### Scenario: A plain delivered run with no escalation is unaffected
- **GIVEN** a run's event log contains only a `run.start` and a `run.end`
  event with `status=delivered`, and no escalation was ever raised
- **WHEN** the reducer folds this run's events
- **THEN** `run.status` is `done`
