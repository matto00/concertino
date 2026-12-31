# form-answer-record Specification

## Purpose
Records the owner's answer to an escalation form by a plugin hook, beside the current answer paths. A record clears no gate by itself; it counts only once it is verified against the session transcript.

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

### Requirement: Doctor checks the hook

`concertino doctor` SHALL check the copy of the plugin that Claude Code uses. It SHALL fail when the hook is missing from
that copy and SHALL warn about any other hook on the same tool. When it cannot tell which copy is used it
SHALL say so and name both. In that case it SHALL report the hook as registered only if both copies register it, SHALL
fail only if both lack it, and otherwise, including when the folder copy cannot be located, SHALL warn.

#### Scenario: Plugin without the hook
- **WHEN** the plugin is read from the installed copy and that copy lacks the hook
- **THEN** doctor exits non-zero, even if a marketplace folder has the hook

#### Scenario: Plugin read from a folder
- **WHEN** `claude plugin list --json` reports `readFromFolder` and that folder registers the hook
- **THEN** doctor reports the hook as registered, whatever the installed copy holds

#### Scenario: Cannot tell
- **WHEN** the marketplace is a local path, `claude` cannot settle which copy is used, and only one copy has the hook
- **THEN** doctor warns, names both directories and does not report the hook as registered

#### Scenario: Cannot tell, both copies have the hook
- **WHEN** doctor cannot tell which copy is used and both register the hook
- **THEN** doctor reports the hook as registered and also says it cannot tell, naming both directories

#### Scenario: Folder copy cannot be located
- **WHEN** doctor cannot tell which copy is used and cannot locate the folder copy
- **THEN** doctor warns and neither reports the hook as registered nor as missing

### Requirement: No second ask over a bad record

`concertino ask` SHALL refuse an escalation whose records do not verify, saying to raise the question again.

#### Scenario: Re-ask after a hook-supplied answer
- **WHEN** an escalation holds a record that does not match
- **THEN** `ask` exits non-zero and registers nothing
