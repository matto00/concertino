# blocking-rule Specification

## Purpose
Define what may make a review refuse: classed findings, the files a record finding may name, the fixes made without another review, two rounds, and the report that measures the rule.

## Requirements

### Requirement: Review verdicts carry a round and classed findings

A skeptic or evaluator `verdict` event SHALL carry a positive integer `round` and a `findings` list, each entry with a
`class` of `behaviour`, `security`, `contract`, `proof` or `record`. The emitter SHALL refuse an
unknown class, writing nothing. The emitter SHALL set the round itself, ignoring one the caller gives: 1 plus the
earlier refused rounds of that role and gate since the last `run.start`. Only refusals that name a non-empty report
count, and final-gate refusals of the same reviewed commit with no executor run between them are one round. Events
written without these fields SHALL still be read.

#### Scenario: Two skeptics refuse the same code
- **WHEN** a second final skeptic reviews the commit the first refused, after the orchestrator has recorded that verdict
- **THEN** both record the same round, and the second is not given the first's refusal as an earlier round

#### Scenario: A fix that is not committed
- **WHEN** an executor returns after a final refusal and the same commit is reviewed again
- **THEN** that review is a new round

#### Scenario: A refusal with no report does not use a round
- **WHEN** a refusal was emitted without a usable report reference and the review is run again
- **THEN** the new verdict records the same round

#### Scenario: A blocked review does not use a round
- **WHEN** a skeptic verdict follows one `BLOCKER` and no refusal at that gate
- **THEN** it records round 1

#### Scenario: An old log still reads
- **WHEN** a gate check reads verdict events that have no `round` and no `findings`
- **THEN** it reaches the same outcome as before

### Requirement: The verdict follows the findings

The emitter SHALL refuse a `REFUTE` or `FAIL` with no finding of a class other than `record`, and a `CONFIRM` or `PASS`
with one.

#### Scenario: A record-only refusal is rejected
- **WHEN** a `REFUTE` is emitted whose findings are all `record`
- **THEN** the command exits non-zero and appends nothing

### Requirement: A record finding names only the change's own documents

A `record` finding SHALL name at least one file, and every file it names SHALL be an existing regular file that
resolves to the change's own proposal, design, tasks, changed-files handoff, review reports or evidence. Code, tests,
spec deltas, `ticket.md`, and every other Markdown file SHALL be refused as `record`.

#### Scenario: A role file is not a record
- **WHEN** a `record` finding names a role Markdown file
- **THEN** the verdict is refused

#### Scenario: A finding with no file is not a record
- **WHEN** a `record` finding names no file
- **THEN** the verdict is refused

#### Scenario: One bad file of two
- **WHEN** a `record` finding names the design document and a source file
- **THEN** the verdict is refused

### Requirement: Fix before merge is applied once

A `CONFIRM` or `PASS` report MAY carry a `Fix before merge` list of record findings. The edits SHALL be made once, SHALL
touch only files a record finding may name, and SHALL NOT cause a gate to run again. A stack review applies none.

Code SHALL check every path that changed while the list was applied, committed or not, and a path a record finding may
not name SHALL send the change back through the gates. Between building and review this is `concertino next`'s check,
against the worktree the final confirmation recorded; the orchestrator's state file and its constraint bullets in the
task list are not changes. At the design gate it is `concertino next`'s check too, against the worktree the design
confirmation recorded: a planning file the list may not change sends the plan to another design review, and a change
outside the planning folder is raised to the owner.

#### Scenario: A spec edited while applying the list
- **WHEN** the run that applies the list also changes a spec delta
- **THEN** the check fails and the gates run again

#### Scenario: Confirmed with a list
- **WHEN** the final gate confirms with a list
- **THEN** the executor is resumed once with it and delivery continues without another review

### Requirement: Two rounds, and late findings on unchanged text

The design and final gates SHALL default to two rounds at every speed. From round two the skeptic SHALL NOT refuse on a
new finding about unchanged text unless its class is `security` or `behaviour`, or it is a false sentence in the
argument or evidence offered for an acceptance criterion (see "False evidence and unconfirmed defects block").

#### Scenario: A late contract finding on unchanged text
- **WHEN** round two finds a new `contract` point on text unchanged since round one
- **THEN** it is a non-blocking note

### Requirement: False evidence and unconfirmed defects block

A false sentence in the argument or evidence offered for an acceptance criterion SHALL be a `proof` finding and never
`record`, at every round. A suspected `security` or `behaviour` defect the reviewer could not confirm SHALL block, with
what is unproven and what would settle it, and SHALL NOT be filed as a note.

#### Scenario: A false figure in the evidence
- **WHEN** a sentence offered as evidence for a criterion is false and new in round two on unchanged text
- **THEN** the review refuses

#### Scenario: A defect the reviewer cannot run
- **WHEN** a reviewer can describe how a security defect would happen but cannot run it
- **THEN** it is a blocking finding that names what would settle it

### Requirement: The process change is measured

`concertino report rounds` SHALL report rounds per ticket, gate re-runs after the PR and defects found after merge
together. It SHALL print the defect figure with its window, number of unclear cases and days of observation, and as
not measured when no defect list is given.

#### Scenario: No defect list
- **WHEN** the command runs without `--defects`
- **THEN** the defect figure reads `not measured`

#### Scenario: A short window
- **WHEN** the command runs with a defect list
- **THEN** it says figures with different observation time are not directly comparable
