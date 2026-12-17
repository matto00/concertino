## ADDED Requirements

### Requirement: A blocked waiter takes only its own escalation's answer
`emit-event.sh escalation --await` SHALL resolve from `answer.json` only while its own raise is the latest of the ticket. When a newer escalation was raised, it SHALL resolve only from its own file under `answers/`, print that answer, exit 0, and write no second `escalation.answered`, because `concertino answer` already recorded it. Single-question and multi-part waiters SHALL both follow this rule.

#### Scenario: The newer escalation is answered first
- **GIVEN** `--await` waits for escalation `X` and escalation `Y` is raised later for the same ticket
- **WHEN** `Y` is answered
- **THEN** the waiter for `X` keeps waiting

#### Scenario: Its own answer arrives
- **GIVEN** the same two escalations
- **WHEN** `X` is answered by id with `concertino answer`
- **THEN** the waiter prints `X`'s answer and exits 0, and the log holds exactly one `escalation.answered` for `X`

## MODIFIED Requirements

### Requirement: `--await`'s poll loop only resolves a multi-part escalation once every sub-question is answered

When `--await` was invoked with `sub_questions`, its poll loop SHALL read, on every tick, `answer.json` while its own raise is the latest of the ticket, or its own file under `answers/` once a newer escalation was raised (see "A blocked waiter takes only its own escalation's answer"), and SHALL treat the escalation as resolved only when the file parses successfully and its `complete` field is `true`. A parseable `answer.json` with `complete: false` (or missing `complete`, or a `subAnswers` array shorter than `total`) SHALL be treated identically to the file not existing yet — the poll loop keeps waiting, exactly as it already does for a not-yet-existing file — and SHALL NOT emit `escalation.answered` or return control to the caller in that state.

#### Scenario: An incomplete answer file does not resolve the wait
- **GIVEN** `--await` is polling for a 3-sub-question escalation
- **WHEN** `answer.json` exists with `complete: false` after 2 of 3 sub-questions are answered
- **THEN** `--await` continues polling and does not emit `escalation.answered`

#### Scenario: A complete answer file resolves the wait
- **GIVEN** `--await` is polling for a 3-sub-question escalation that is the latest raise
- **WHEN** `answer.json` exists with `complete: true` and all 3 slots filled
- **THEN** `--await` emits `escalation.answered`, prints each sub-answer on its own line (in sub-question order) to stdout, and exits 0
