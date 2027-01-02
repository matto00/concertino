# escalation-resolution-telemetry Specification

## Purpose
Defines the `escalation_id` / `resolution_channel` / `answer_source` field contract on the escalation event family, so a raise can be paired to the resolution that actually answered it by identity rather than by time order.

## Requirements

### Requirement: `escalation.raised` carries a stable, unique `escalation_id`

Every `escalation.raised` event written by `core/scripts/emit-event.sh` SHALL include an `escalation_id` field: a non-empty string, generated once at raise time, unique across every escalation raised for the same ticket — including two raises made in the same whole second, and concurrent raises from separate processes. The id SHALL NOT be derived from the question text, the options, or the sub-question list, so that re-raising a byte-identical question yields a distinct id.

#### Scenario: A single-question raise carries an id
- **WHEN** an agent calls `emit-event.sh escalation --raise-only ticket=<ID> question="Approve?" options=yes,no`
- **THEN** the appended `escalation.raised` event line has a non-empty `escalation_id` field

#### Scenario: A multi-part raise carries one id for the whole escalation
- **WHEN** an agent raises an escalation with a `sub_questions` array of three entries
- **THEN** exactly one `escalation.raised` event is written, carrying exactly one `escalation_id` for the whole escalation, not one per sub-question

#### Scenario: Two raises in the same second get different ids
- **WHEN** two `escalation.raised` events for the same ticket are written within the same whole second
- **THEN** their `escalation_id` values differ

#### Scenario: A re-raised identical question gets a new id
- **WHEN** the same ticket raises a byte-identical `question`/`options` pair a second time
- **THEN** the second `escalation.raised` event's `escalation_id` differs from the first's

### Requirement: Every resolution event references the `escalation_id` it resolves

The form hook's and `concertino rule`'s `escalation.answered` events SHALL carry the `escalation_id` of the escalation answered, which need not be the most recent raise. A discarded stale `answer.json` SHALL be recorded as `escalation.answer_discarded` with the id of the raise that discarded it.

#### Scenario: A discarded stale answer references the raise it was checked against
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** the one-time stale-`answer.json` discard check fires
- **THEN** the `escalation.answer_discarded` event carries `escalation_id` `X`

### Requirement: `escalation.answered` states the channel and the source of the answer

Every `escalation.answered` event that closes an escalation SHALL carry a `resolution_channel`: `chat` on the form hook's event and `cli` on a driver ruling. `answer_source` SHALL be `owner` only on the form hook's event and `driver` only for a ruling recorded by `concertino rule`. `emit-event.sh` SHALL refuse a `resolution_channel` other than `dashboard`, `cli`, `chat` or `self-approved` (the values older logs hold), and any `answer_source` argument other than `driver`, `form-hook` or `agent-default`, so `owner` and `human` in particular. It SHALL judge each argument, and the event kind, as it would be written: control characters it drops from a line SHALL be dropped before any check. No code path SHALL write `human`; older events that carry `human` or `agent-default` SHALL still read.

#### Scenario: An illegal channel value is refused rather than recorded
- **WHEN** a caller supplies a `resolution_channel` value outside the four legal values
- **THEN** the command fails with a non-zero exit and a message naming the legal values, and no event is appended

#### Scenario: A caller supplies an owner answer
- **WHEN** `emit-event.sh` is called with `answer_source=owner` or `answer_source=human`
- **THEN** it exits non-zero and appends nothing

#### Scenario: A control character in the key or the value
- **WHEN** either holds a control character that the written line would drop
- **THEN** the refusal is the same

### Requirement: Consumers tolerate older events

Historical events SHALL NOT be rewritten or migrated. Every consumer of the escalation event family SHALL keep a defined, non-crashing behavior for an `escalation.raised` or resolution event that carries no `escalation_id`, and for the `escalation.timeout` and `escalation.malformed` events older logs hold.

#### Scenario: A pre-change log still renders
- **WHEN** a consumer reads a run whose escalation events carry no `escalation_id`
- **THEN** it renders that run's escalation history without error, using its documented id-less fallback behavior

#### Scenario: A mixed log renders
- **WHEN** a run's log contains both id-bearing and id-less escalation events
- **THEN** both are rendered, each by the path appropriate to it
