## MODIFIED Requirements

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

### Requirement: Fix before merge is applied once

A `CONFIRM` or `PASS` report MAY carry a `Fix before merge` list of record findings. The edits SHALL be made once, SHALL
touch only files a record finding may name, and SHALL NOT cause a gate to run again. A stack review applies none.

Code SHALL check every path that changed while the list was applied, committed or not, and a path a record finding may
not name SHALL send the change back through the gates. Between building and review this is `concertino next`'s check,
against the worktree the final confirmation recorded; the orchestrator's state file and its constraint bullets in the
task list are not changes. At the design gate the orchestrator checks its own edits with a snapshot.

#### Scenario: A spec edited while applying the list
- **WHEN** the run that applies the list also changes a spec delta
- **THEN** the check fails and the gates run again

#### Scenario: Confirmed with a list
- **WHEN** the final gate confirms with a list
- **THEN** the executor is resumed once with it and delivery continues without another review
