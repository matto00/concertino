## MODIFIED Requirements

### Requirement: `concertino answer` records `escalation.answered` when, and only when, its write resolves the escalation
`concertino answer` SHALL, after a successful `writeAnswer`/`writeSubAnswer`, record `escalation.answered` through `emit-event.sh`'s generic event write, only when that write resolves the escalation, with the `escalation_id` read from the raise and a `resolution_channel` (`cli` by default, or the one given), and no `answer_source`. It SHALL build no event line of its own. An unrecognized channel SHALL be refused before any write. An escalation raised with `answer_via=form` SHALL be refused before any write, naming `concertino ask`.

#### Scenario: A resolving single-question answer records `escalation.answered`
- **WHEN** `concertino answer CON-1 approve` succeeds against a single-question escalation
- **THEN** `events.jsonl` gains an `escalation.answered` event for `CON-1` carrying `answer: "approve"`

#### Scenario: A completing multi-part sub-answer records `escalation.answered` with the full set of sub-answers
- **WHEN** the sub-answer that fills the last slot is written
- **THEN** the event carries the full `sub_answers` array

#### Scenario: A partial multi-part sub-answer records nothing in `events.jsonl`
- **WHEN** a sub-answer leaves a slot open
- **THEN** `events.jsonl` gains no event from this command and the escalation remains open

#### Scenario: A refused write records nothing in `events.jsonl`
- **WHEN** a second answer to an answered escalation is refused
- **THEN** `events.jsonl` gains no event from this command

#### Scenario: The recorded event references the escalation it resolved
- **GIVEN** an escalation raised with `escalation_id` `X`
- **WHEN** `concertino answer CON-1 approve` succeeds
- **THEN** the emitted event carries `escalation_id` `X`

#### Scenario: A CLI answer defaults to the `cli` channel
- **WHEN** `concertino answer CON-1 approve` succeeds with no channel selector
- **THEN** the event has `resolution_channel` `"cli"` and no `answer_source`

#### Scenario: A chat-collected answer is recorded as the `chat` channel
- **WHEN** the channel selector is set to chat
- **THEN** the event has `resolution_channel` `"chat"` and no `answer_source`

#### Scenario: An unrecognized channel is refused before any write
- **WHEN** the channel selector is outside the legal set
- **THEN** the command exits non-zero naming the legal values, and neither `answer.json` nor `events.jsonl` is modified

#### Scenario: A form question is refused
- **WHEN** `concertino answer` targets an escalation raised with `answer_via=form`
- **THEN** it exits non-zero, names `concertino ask`, and writes neither `answer.json` nor an event
