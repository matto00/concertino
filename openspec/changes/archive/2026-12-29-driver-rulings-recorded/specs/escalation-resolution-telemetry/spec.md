## MODIFIED Requirements

### Requirement: `escalation.answered` states the channel and the source of the answer

Every `escalation.answered` event that closes an escalation SHALL carry a `resolution_channel` field whose value is exactly one of `dashboard`, `cli`, `chat`, or `self-approved`, identifying the path that collected the answer, and an `answer_source` field whose value is one of `human`, `driver` or `agent-default`. `answer_source` SHALL be `human` when a person supplied the decision (the `dashboard`, `cli` and `chat` channels of an owner's answer), `driver` for a ruling recorded by `concertino rule` (channel `cli`), and `agent-default` only on older records where the loop proceeded on its own default (the `self-approved` channel). `concertino answer` SHALL refuse the `self-approved` channel and name `concertino rule`. An answer resolved by `emit-event.sh`'s own poll loop observing an owner's `answer.json` SHALL be recorded as `dashboard`; an answer file written by a driver ruling SHALL NOT be recorded a second time.

#### Scenario: A dashboard answer is labelled
- **WHEN** `--await`'s poll loop observes a complete `answer.json` and emits `escalation.answered`
- **THEN** that event has `resolution_channel` `"dashboard"` and `answer_source` `"human"`

#### Scenario: A CLI answer is labelled
- **WHEN** `concertino answer CON-1 approve` resolves an escalation with no explicit channel selector
- **THEN** the emitted `escalation.answered` event has `resolution_channel` `"cli"` and `answer_source` `"human"`

#### Scenario: A chat answer is labelled
- **WHEN** an answer collected in chat is recorded through `concertino answer`'s chat channel selector
- **THEN** the emitted `escalation.answered` event has `resolution_channel` `"chat"` and `answer_source` `"human"`

#### Scenario: A self-approval is refused
- **WHEN** `concertino answer` is called with `--channel=self-approved`
- **THEN** it exits non-zero, records nothing and names `concertino rule`

#### Scenario: An illegal channel value is refused rather than recorded
- **WHEN** a caller supplies a `resolution_channel` value outside the four legal values
- **THEN** the command fails with a non-zero exit and a message naming the legal values, and no `escalation.answered` event is appended

#### Scenario: A self-approval is distinguishable from a human answer
- **WHEN** an older `escalation.answered` event records a decision the loop took on its own default rather than from a human
- **THEN** that event has `resolution_channel` `"self-approved"` and `answer_source` `"agent-default"`
