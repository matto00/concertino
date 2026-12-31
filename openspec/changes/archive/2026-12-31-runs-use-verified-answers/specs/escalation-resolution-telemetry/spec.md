## REMOVED Requirements

### Requirement: A chat-collected answer is recorded through the guarded authority, not a hand-written event
**Reason**: It told the orchestrator role to record a chat answer with `concertino answer`. A run no longer records answers.
**Migration**: "The chat channel stays on the command" below; the role follows `verified-answer-flow`.

## ADDED Requirements

### Requirement: The chat channel stays on the command
`concertino answer` SHALL accept `--channel=chat`, writing `answer.json` through `lib/ui/store.js`'s guard with the same first-write-wins refusal and recording `escalation.answered` with `resolution_channel` `"chat"`. No role SHALL tell an agent to record an answer with it.

#### Scenario: A second chat answer is refused
- **WHEN** an answered escalation is answered again through the chat channel
- **THEN** the command reports "already answered" and appends no event

## MODIFIED Requirements

### Requirement: `escalation.answered` states the channel and the source of the answer

Every `escalation.answered` event that closes an escalation SHALL carry a `resolution_channel` of `dashboard`, `cli`, `chat` or `self-approved`. `answer_source` SHALL be `owner` only on the form hook's event and `driver` only for a ruling recorded by `concertino rule`. `concertino answer` and the poll loop SHALL write no `answer_source`, and `emit-event.sh` SHALL refuse any `answer_source` argument other than `driver`, `form-hook` or `agent-default`, so `owner` and `human` in particular, and SHALL judge each argument, and the event kind, as it would be written: control characters it drops from a line SHALL be dropped before any check. No code path SHALL write `human`; older events that carry `human` or `agent-default` SHALL still read. `concertino answer` SHALL refuse the `self-approved` channel and name `concertino rule`. A poll loop SHALL write no event when one that closes the escalation is already logged.

#### Scenario: A dashboard answer is labelled
- **WHEN** `--await`'s poll loop observes a complete `answer.json` with no logged answer
- **THEN** its event has `resolution_channel` `"dashboard"` and no `answer_source`

#### Scenario: A CLI answer is labelled
- **WHEN** `concertino answer CON-1 approve` resolves an escalation with no channel selector, with or without a `--wait-only` poll running
- **THEN** exactly one `escalation.answered` is logged, with `resolution_channel` `"cli"` and no `answer_source`

#### Scenario: A chat answer is labelled
- **WHEN** an answer is recorded through `concertino answer`'s chat channel selector
- **THEN** the emitted event has `resolution_channel` `"chat"` and no `answer_source`

#### Scenario: A self-approval is refused
- **WHEN** `concertino answer` is called with `--channel=self-approved`
- **THEN** it exits non-zero, records nothing and names `concertino rule`

#### Scenario: An illegal channel value is refused rather than recorded
- **WHEN** a caller supplies a `resolution_channel` value outside the four legal values
- **THEN** the command fails with a non-zero exit and a message naming the legal values, and no `escalation.answered` event is appended

#### Scenario: A self-approval is distinguishable from a human answer
- **WHEN** an older `escalation.answered` event records a decision the loop took on its own default
- **THEN** that event has `resolution_channel` `"self-approved"` and `answer_source` `"agent-default"`

#### Scenario: A caller supplies an owner answer
- **WHEN** `emit-event.sh` is called with `answer_source=owner` or `answer_source=human`
- **THEN** it exits non-zero and appends nothing

#### Scenario: A control character in the key or the value
- **WHEN** either holds a control character that the written line would drop
- **THEN** the refusal is the same
