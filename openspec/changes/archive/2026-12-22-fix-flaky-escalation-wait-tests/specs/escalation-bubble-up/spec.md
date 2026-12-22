## ADDED Requirements

### Requirement: A `--wait-only` call polls at least once
`--wait-only` SHALL check for an answer at least once before it returns exit 2, whatever its `max_wait_sec` and wherever the call starts relative to a clock second.

#### Scenario: An answer already on disk is not missed
- **GIVEN** an open escalation whose answer is already written
- **WHEN** `--wait-only max_wait_sec=1` is called and a second boundary passes before its first poll
- **THEN** the call resolves exit 0 with that answer

### Requirement: An answer written after the raise line is visible is never discarded
The one-time stale-`answer.json` removal of a raising call (`--await`, `--raise-only`) SHALL happen immediately before the append of that call's `escalation.raised` line, after the line has been built. If the append fails the file SHALL be restored. The call SHALL NOT delete an `answer.json` written after that line is visible. A removed stale answer SHALL still be recorded as `escalation.answer_discarded`.

#### Scenario: An immediate answer resolves the wait
- **WHEN** an answer is written as soon as the `escalation.raised` line can be read
- **THEN** `--await` resolves exit 0 with that answer and records no `escalation.answer_discarded`

#### Scenario: A stale answer is still discarded
- **GIVEN** an `answer.json` left from before the raise
- **WHEN** a new escalation is raised for the ticket
- **THEN** it is removed, `escalation.answer_discarded` is recorded after the raise line, and it does not resolve the new escalation

#### Scenario: An answer written while the raise is still being built is stale
- **GIVEN** a raise whose line takes a long time to build (a large or slow-to-persist context)
- **WHEN** an `answer.json` is written before the `escalation.raised` line is appended
- **THEN** it is discarded and recorded, and does not resolve the new escalation
