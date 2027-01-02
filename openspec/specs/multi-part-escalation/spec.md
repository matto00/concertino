# multi-part-escalation Specification

## Purpose
Let an orchestrator raise several genuinely independent sub-questions as one escalation, answered together by one form, alongside the single-question escalation.

## Requirements

### Requirement: `escalation.raised` may carry an ordered list of sub-questions

`core/scripts/emit-event.sh escalation --raise-only` SHALL accept an optional `sub_questions` field whose value is a JSON-encoded array of objects, each with a `question` string and an `options` array of strings, in the order they are to be answered. When present, the resulting `escalation.raised` event line SHALL carry this array (JSON-encoded, as any other string-typed field on this event) as `sub_questions`, alongside — never in place of — the event's existing `question`/`options`/`context` fields.

#### Scenario: A caller raises a multi-part escalation
- **WHEN** an agent calls `emit-event.sh escalation --raise-only ticket=<ID> sub_questions='[{"question":"Keep foo?","options":["yes","no"]},{"question":"Rename bar?","options":["rename","keep"]}]'`
- **THEN** the appended `escalation.raised` event line contains a `sub_questions` field that, once JSON-parsed, yields the two sub-questions in the order given

#### Scenario: A single-question caller
- **WHEN** an agent raises with `question=` and `options=` and no `sub_questions` field
- **THEN** the appended `escalation.raised` event line has no `sub_questions` field

#### Scenario: An oversized `sub_questions` payload fails the raise rather than dropping it silently
- **GIVEN** a `sub_questions` payload large enough that the event line cannot fit within the byte cap, with or without a `context` field
- **WHEN** the caller raises the escalation
- **THEN** the raise fails (non-zero exit, no `escalation.raised` line written) rather than writing a line with `sub_questions` silently dropped
