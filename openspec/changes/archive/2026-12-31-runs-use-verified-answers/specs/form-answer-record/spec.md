## MODIFIED Requirements

### Requirement: Recording by hook

The plugin hook SHALL record an answer only when the question matches a registration word for word, storing option, raw answer, notes, commit, session and tool call, and appending one `escalation.answered` event per escalation. For a question raised with `answer_via=form`, that event SHALL carry `answer_source=owner` and close the question, unless the question offers a gate option and a part was answered in free text. Every other record's event SHALL carry `answer_source=form-hook` and close nothing.

#### Scenario: Two tickets in one form
- **WHEN** one form holds questions from two tickets
- **THEN** each escalation gets its own record and event

#### Scenario: Free text
- **WHEN** the answer is not an option label
- **THEN** it is stored word for word with no option

#### Scenario: Free text on a gate question
- **WHEN** a stamped question offering a gate option is answered in free text
- **THEN** the question stays open and can be asked again

#### Scenario: The message matches what the record did
- **WHEN** a stamped question is recorded
- **THEN** the hook tells the driver to send `RESUME <ticket>` only if the record closed the question, and otherwise to ask the same id again

#### Scenario: One answer, one event
- **WHEN** a stamped question is answered in the form
- **THEN** the log holds exactly one `escalation.answered` for it

#### Scenario: No answer
- **WHEN** the form is declined, unanswered or closed by the timeout
- **THEN** nothing is recorded and the question stays open

### Requirement: The record clears no gate

The hook's event and record SHALL clear no gate by themselves: a gate accepts an answer only after it is verified against the session transcript. For a question without the `answer_via=form` stamp, the existing answer paths SHALL keep working after a record.

#### Scenario: Gate-passing choice recorded by the hook
- **WHEN** the hook records `proceed-to-delivery` and no transcript confirms it
- **THEN** the gate verdict check still fails

#### Scenario: Question stays open
- **WHEN** the hook has recorded an answer to a question without the stamp
- **THEN** the dashboard still shows the escalation and a waiting `--await` behaves as before
