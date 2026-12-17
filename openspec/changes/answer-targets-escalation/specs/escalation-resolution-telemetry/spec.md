## MODIFIED Requirements

### Requirement: Every resolution event references the `escalation_id` it resolves

Every event that resolves, or reports on the resolution of, an escalation — `escalation.answered`, `escalation.timeout`, `escalation.answer_discarded`, and `escalation.malformed` — SHALL carry the `escalation_id` of the escalation it refers to. An `escalation.answered` written by `concertino answer` SHALL carry the id of the escalation that command answered, which need not be the most recent raise. Every other writer SHALL use the raise it waits for or, when it made none itself, the most recent `escalation.raised` event for that ticket. This SHALL hold regardless of which path writes the event: `emit-event.sh`'s own `--await`/`--wait-only` poll loops, and `concertino answer`'s post-write emission. When no `escalation.raised` event exists for the ticket at all, the event SHALL still be written, with `escalation_id` omitted rather than written as an empty or placeholder value — a missing raise is a caller error that SHALL NOT suppress the resolution record.

#### Scenario: A dashboard-resolved answer references its raise
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** `answer.json` is written and `--await`'s poll loop resolves it
- **THEN** the emitted `escalation.answered` event carries `escalation_id` `X`

#### Scenario: A timeout references its raise
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** the escalation's real deadline is reached with no answer recorded
- **THEN** the emitted `escalation.timeout` event carries `escalation_id` `X`

#### Scenario: A CLI-resolved answer references its raise
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** `concertino answer CON-1 approve` resolves it
- **THEN** the emitted `escalation.answered` event carries `escalation_id` `X`

#### Scenario: A discarded stale answer references the raise it was checked against
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** the one-time stale-`answer.json` discard check fires and writes `escalation.answer_discarded`
- **THEN** that event carries `escalation_id` `X`

#### Scenario: A malformed answer file reports against the raise
- **GIVEN** a multi-part escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** a malformed `answer.json` causes `escalation.malformed` to be written
- **THEN** that event carries `escalation_id` `X`

#### Scenario: A resolution with no prior raise is still recorded
- **WHEN** a resolution event is written for a ticket whose log contains no `escalation.raised` event at all
- **THEN** the event is still appended, with no `escalation_id` field present, rather than being suppressed or written with an empty id

#### Scenario: An answer to an older raise references that raise
- **GIVEN** escalations `X` and then `Y` were raised for `CON-1`
- **WHEN** `concertino answer CON-1 approve --escalation-id X` succeeds
- **THEN** the emitted `escalation.answered` event carries `escalation_id` `X`
