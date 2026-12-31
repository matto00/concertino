## ADDED Requirements

### Requirement: A form question is answered only by the owner or a ruling
For a question raised with `answer_via=form`, `concertino next` SHALL count only an `escalation.answered` with `answer_source` `owner` or `driver`; any other leaves the question open. Questions without the stamp SHALL be read as before.

#### Scenario: An unverified line
- **WHEN** a stamped question has only an answer with no `answer_source`
- **THEN** `next` treats the question as open
