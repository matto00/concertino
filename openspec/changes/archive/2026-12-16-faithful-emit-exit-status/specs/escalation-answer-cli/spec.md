## ADDED Requirements

### Requirement: concertino answer reports a failed escalation.answered write
When `concertino answer` stores an answer that resolves the escalation, but the `escalation.answered` event it then writes is not recorded (the emitter exits non-zero), the command SHALL say that the answer is stored and the event was not logged, SHALL include the emitter's reason, SHALL NOT print "recorded" or "answered", and SHALL exit with a status distinct from both "nothing was recorded" (1) and "already answered" (2).

#### Scenario: The log cannot be written
- **WHEN** `concertino answer <TICKET> approve` resolves an open escalation while the run's log is read-only
- **THEN** answer.json holds the answer, stdout does not contain "recorded" or "answered", stderr says escalation.answered was not logged and how to recover, and the exit status is 3

#### Scenario: A normal answer is unchanged
- **WHEN** the log is writable
- **THEN** the command prints and exits exactly as before this change
