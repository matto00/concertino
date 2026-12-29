# form-answer-record Specification

## Purpose
Records the owner's answer to an escalation form by a plugin hook, beside the current answer paths and without clearing any gate.

## Requirements

### Requirement: Registering a form question

`concertino ask <escalation-id>` SHALL register the wording and each option's meaning and print the exact AskUserQuestion input. It SHALL refuse a mapping that omits an option of the escalation.

#### Scenario: Omitted option
- **WHEN** a mapping leaves out one of the escalation's options
- **THEN** the command exits non-zero and registers nothing

### Requirement: Fixed description for gate-passing options

An option that passes a refused gate SHALL show the policy file's description, which the caller cannot change.

#### Scenario: Caller supplies its own description
- **WHEN** `--means` is given for such an option
- **THEN** the command refuses

### Requirement: Recording by hook

The plugin hook SHALL record an answer only when the question matches a registration word for word, storing option, raw answer, notes, commit, session and tool call, and appending one `escalation.answered` event per escalation.

#### Scenario: Two tickets in one form
- **WHEN** one form holds questions from two tickets
- **THEN** each escalation gets its own record and event

#### Scenario: Free text
- **WHEN** the answer is not an option label
- **THEN** it is stored word for word with no option

#### Scenario: No answer
- **WHEN** the form is declined, unanswered or closed by the timeout
- **THEN** nothing is recorded and the question stays open

### Requirement: The record clears no gate

No gate SHALL accept the hook's event, and the existing answer paths SHALL keep working after it.

#### Scenario: Gate-passing choice recorded by the hook
- **WHEN** the hook records `proceed-to-delivery`
- **THEN** the gate verdict check still fails
- **AND** `concertino answer` can still record the answer

#### Scenario: Question stays open
- **WHEN** the hook has recorded an answer
- **THEN** the dashboard still shows the escalation and a waiting `--await` behaves as before

### Requirement: Doctor checks the hook

`concertino doctor` SHALL fail when the hook is missing and SHALL warn about any other hook on the same tool.

#### Scenario: Plugin without the hook
- **WHEN** the installed plugin lacks the hook
- **THEN** doctor exits non-zero
