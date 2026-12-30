# owner-answer-verification Specification

## Purpose
Decides, from the hook's record and Claude Code's own session transcript, whether the owner gave an answer, so that no agent has to vouch for one.

## Requirements

### Requirement: One command says who answered

`concertino verify <id>` SHALL print one JSON line and exit 0 when the owner answered, 10 when the driver ruled within its powers, 11 when the question is open, and 12 when a record or claim does not match or anything cannot be checked.

#### Scenario: Owner's form answer
- **WHEN** a record matches a form result marked `accept` by `user_temporary`
- **THEN** the command exits 0 with the chosen option

#### Scenario: Driver ruling
- **WHEN** there is no record and the log holds a delegated `answer_source=driver` answer
- **THEN** the command exits 10

#### Scenario: Nothing answered
- **WHEN** there is no record and no answer claiming the owner
- **THEN** the command exits 11

#### Scenario: A claim without a record
- **WHEN** the log holds an `answer_source=owner` or `form-hook` line for the id and no record exists
- **THEN** the command exits 12

#### Scenario: Answered another way
- **WHEN** the log holds only an `answer_source=human` line, or one with another or no source, and no record exists
- **THEN** the command exits 11 and says that the answer is not a form answer

### Requirement: The transcript is read each time

`verify` SHALL compare the record with the recorded session's transcript on every call and SHALL use no saved result. A missing or ambiguous transcript, a missing escalation id, or a line that lacks an expected field or holds an unknown value SHALL be no match. It SHALL print nothing from the transcript but the matched questions, answers and notes.

#### Scenario: Timed-out form
- **WHEN** the result holds `afkTimeoutMs`, even with an answer
- **THEN** the command exits 12

#### Scenario: Hook-supplied answer
- **WHEN** the decision's source is `hook`
- **THEN** the command exits 12

#### Scenario: Question differs
- **WHEN** the transcript's question is not the registered one, or its code does not fit the registered commit and mapping
- **THEN** the command exits 12

#### Scenario: Transcript gone
- **WHEN** the session's transcript no longer exists
- **THEN** the command exits 12

#### Scenario: Repeated blocks
- **WHEN** the file also holds non-`user` lines repeating the result block
- **THEN** they are ignored, and two different `user` results for one call are no match

### Requirement: Several questions and several records

Each question of a form SHALL count for its own escalation and sub-question only. Every record of an escalation SHALL verify, and no two SHALL choose different options for one question, or the escalation is no match. A free-text answer chooses no option and disagrees with none.

#### Scenario: Free text, then an option
- **WHEN** the owner answered in free text and then, asked again, chose an option
- **THEN** the command exits 0 with that option

#### Scenario: Two tickets in one form
- **WHEN** one form holds two tickets' questions
- **THEN** each escalation verifies with its own answer only

#### Scenario: Conflicting answers
- **WHEN** two verified records choose different options
- **THEN** the command exits 12

### Requirement: Doctor checks the reader

`concertino doctor` SHALL run `verify` over a bundled sample record, failing when the sample does not verify, and SHALL warn, not fail, when gate answers are not checked with the installed Claude Code version.

#### Scenario: Newer Claude Code
- **WHEN** `claude --version` is outside the checked versions
- **THEN** doctor warns that answers are not checked with this version and says to answer one test form and run `verify`
