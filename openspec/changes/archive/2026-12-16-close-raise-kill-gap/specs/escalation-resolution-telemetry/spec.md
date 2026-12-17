## ADDED Requirements

### Requirement: A killed `--await` call closes exactly the question it raised

From the moment its `escalation.raised` line is in the log, an `emit-event.sh escalation --await` call that receives `TERM` or `INT` SHALL leave exactly one closing event for that question: one `escalation.timeout`, or, once the call has begun to poll, `escalation.answered` when an answer to it was already stored. A signal received before the line is written SHALL leave no event, except that a signal received in the instant of the append MAY leave the question together with its timeout. There SHALL never be a timeout for a question that is not in the log, nor a question in the log that a signal left without a closing event. Further signals, to the call or to its whole process group, SHALL NOT add an event or damage one. Neither a signal nor the deadline SHALL write `escalation.timeout` when the log already holds `escalation.answered` for that question at the time the call checks it. An answer that `concertino answer` recorded MAY be recorded a second time by the call that waits for it; such a pair still counts as one closing. This applies equally to single-question, multi-part and oversized escalations.

#### Scenario: Killed right after the question is written
- **GIVEN** an `--await` call has written its `escalation.raised` line and has not yet begun to poll
- **WHEN** it receives `TERM`
- **THEN** exactly one `escalation.timeout` is recorded for that question, with its `escalation_id` when the raise line carries one, and the call exits 1

#### Scenario: Killed before the question is written
- **WHEN** an `--await` call receives `TERM` before it starts to append its `escalation.raised` line
- **THEN** no event is written

#### Scenario: Two signals
- **WHEN** an `--await` call receives a second `TERM` or `INT` while it handles the first
- **THEN** exactly one `escalation.timeout` is recorded, as a complete line

#### Scenario: Killed after an answer was recorded
- **GIVEN** `concertino answer` has recorded `escalation.answered` for the question of a waiting `--await` call
- **WHEN** that call receives `TERM`
- **THEN** no `escalation.timeout` is recorded, also when a second signal goes to its whole process group meanwhile

#### Scenario: Killed while an answer is stored but not yet read
- **GIVEN** the dashboard has written a complete `answer.json` for the question of a polling `--await` call
- **WHEN** that call receives `TERM` before or while it records the answer
- **THEN** exactly one `escalation.answered` is recorded and no `escalation.timeout`

#### Scenario: A leftover answer is not taken on a kill
- **GIVEN** an `answer.json` that was there before the question was raised
- **WHEN** the `--await` call receives `TERM` before it has begun to poll
- **THEN** the leftover answer is not recorded as the answer to the question

## MODIFIED Requirements

### Requirement: `escalation.timeout` means no human answered and carries no resolution channel

An `escalation.timeout` event SHALL mean exactly "the wait for this escalation ended with no answer recorded", because its deadline was reached or because the waiting `--await` call was killed, and SHALL NOT carry a `resolution_channel` field. A resolution that arrives after a timeout was already recorded SHALL be written as an ordinary `escalation.answered` carrying the same `escalation_id` and its own `resolution_channel` — the late answer SHALL NOT be suppressed, and the earlier `escalation.timeout` SHALL NOT be rewritten or retracted. The presence of both events against one `escalation_id` is therefore the structural record of "timed out on the dashboard, then answered elsewhere", distinguishable from a timeout that was never answered at all.

#### Scenario: A timeout carries no channel
- **WHEN** an `escalation.timeout` event is emitted
- **THEN** it has an `escalation_id` and no `resolution_channel` field

#### Scenario: A chat answer after a timeout is recorded, not suppressed
- **GIVEN** `escalation.timeout` was already recorded for `escalation_id` `X`
- **WHEN** the human's answer is subsequently collected in chat and recorded
- **THEN** an `escalation.answered` event carrying `escalation_id` `X` and `resolution_channel` `"chat"` is appended, and the earlier `escalation.timeout` event is left exactly as written

#### Scenario: An unanswered timeout is distinguishable from an answered-elsewhere one
- **WHEN** a consumer reads a run whose log has an `escalation.timeout` for `escalation_id` `X` and no `escalation.answered` for `X`
- **THEN** that escalation is identifiable as never answered, whereas a log that also has an `escalation.answered` for `X` is identifiable as answered off-dashboard
