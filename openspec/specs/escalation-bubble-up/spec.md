# escalation-bubble-up Specification

## Purpose
Defines how a raised escalation is written without the raising agent waiting for it: the run raises it, and the answer comes from the form in the driver session.

## Requirements

### Requirement: `emit-event.sh escalation` raises and never waits
`scripts/concertino/emit-event.sh escalation --raise-only` SHALL write `escalation.raised`, including its one-time stale-`answer.json` discard, and exit 0 without polling. `--await` and `--wait-only` SHALL exit non-zero with a reason that names `--raise-only` and `concertino ask`, and SHALL write nothing.

#### Scenario: `--raise-only` writes and returns without blocking
- **WHEN** `emit-event.sh escalation --raise-only ticket=CON-1 question=... options=a,b` is called
- **THEN** an `escalation.raised` event is appended and the call returns exit 0

#### Scenario: A waiting mode is refused
- **WHEN** `emit-event.sh escalation --await ticket=CON-1 question=... options=a,b` is called, or the same with `--wait-only`
- **THEN** it exits non-zero and neither the log nor `answer.json` changes

### Requirement: An answer written after the raise line is visible is never discarded
The one-time stale-`answer.json` removal of a raising call SHALL happen immediately before the append of that call's `escalation.raised` line, after the line has been built. If the append fails the file SHALL be restored. The call SHALL NOT delete an `answer.json` written after that line is visible. A removed stale answer SHALL still be recorded as `escalation.answer_discarded`.

#### Scenario: A stale answer is still discarded
- **GIVEN** an `answer.json` left from before the raise
- **WHEN** a new escalation is raised for the ticket
- **THEN** it is removed and `escalation.answer_discarded` is recorded after the raise line

#### Scenario: An answer written while the raise is still being built is stale
- **GIVEN** a raise whose line takes a long time to build (a large or slow-to-persist context)
- **WHEN** an `answer.json` is written before the `escalation.raised` line is appended
- **THEN** it is discarded and recorded, and does not resolve the new escalation
