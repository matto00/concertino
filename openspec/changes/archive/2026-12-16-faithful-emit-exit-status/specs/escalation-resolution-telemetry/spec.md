## MODIFIED Requirements

### Requirement: Adding these fields preserves every existing escalation contract

Adding `escalation_id`, `resolution_channel` and `answer_source` SHALL NOT change `emit-event.sh`'s existing stdout contract on any path (the answer text printed by a resolving `--await`, one line per sub-answer in sub-question order for a multi-part resolution), its exit codes once an escalation has been raised, the resolution semantics of `answer.json`'s `complete` field, or the number of events emitted for any escalation. A multi-part escalation SHALL continue to resolve with exactly one `escalation.answered` event. A telemetry failure while writing any of these fields SHALL NOT change a delivery run's outcome, and SHALL NOT fail any calling script, with one exception: `concertino answer`, whose purpose is to record the answer, SHALL report a lost `escalation.answered` write with its own exit status (see `escalation-answer-cli`). The answer is still stored, and the gate it would clear fails closed, as it would with no answer at all.

#### Scenario: Resolving stdout is unchanged
- **WHEN** a single-question `--await` call is resolved by an answer
- **THEN** it prints exactly the answer text to stdout and exits 0, byte-for-byte as before this change

#### Scenario: Multi-part resolving stdout is unchanged
- **WHEN** a multi-part `--await` call is resolved by a complete `answer.json`
- **THEN** it prints one sub-answer per line in sub-question order and exits 0, exactly as before this change

#### Scenario: A multi-part escalation still resolves exactly once
- **WHEN** a three-sub-question escalation is fully answered
- **THEN** exactly one `escalation.answered` event is appended for it, carrying the full `sub_answers` array and the parent `escalation_id`

#### Scenario: An incomplete answer file still does not resolve
- **WHEN** `answer.json` for a multi-part escalation has `complete: false`
- **THEN** the poll loop keeps waiting and emits no `escalation.answered`, exactly as before this change
