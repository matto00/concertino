# small-plan-fixes Specification

## Purpose
How a plan refused a second time with only small, named fixes goes on to building, and how the code review and merge check account for every one of those fixes.

## Requirements

### Requirement: Only the design reviewer marks a finding small
A finding SHALL count as small only when the design-gate skeptic's `REFUTE` names a fix for it. The emitter SHALL refuse a fix on a design-gate verdict that is not a `REFUTE` and on a `security` or `record` finding, and SHALL ignore one on an evaluator or final-gate verdict, so those reviews refuse as before.

#### Scenario: No fix named
- **WHEN** one blocking finding of a second refusal has no fix
- **THEN** the refusal is not carried

#### Scenario: A security finding
- **WHEN** a fix is given for a `security` finding
- **THEN** the verdict is refused

### Requirement: A second refusal with only small fixes goes on
A design `REFUTE` SHALL be carried only when no design `CONFIRM`, no executor run and no evaluator or final-gate verdict is recorded anywhere in the ticket's log, it is at least the second counted refusal since `run.start`, every blocking finding has a fix, the report's change requests number as many as those findings, every entry of the prior list starts with its report file, number and `RESOLVED` or `UNRESOLVED`, every request an entry mentions has an entry of its own, and every earlier request the report marks as still open is named by a change request. A report section that cannot be read strictly SHALL mean not carried. A carried refusal SHALL also meet what a passing verdict meets: its worktree recorded clean, and a report no earlier verdict used. A carried refusal SHALL pass the design gate without another review or an owner answer, and no later verdict using its report SHALL count as passing. Once a delivery holds a plan fix, no passing verdict SHALL count on a report an earlier verdict of any role or gate used.

#### Scenario: A review over a worktree that is not clean
- **WHEN** a second refusal with only small fixes is recorded as not clean
- **THEN** it is not carried, and emitting its report again carries nothing

#### Scenario: A carried refusal's report used again
- **WHEN** a passing verdict of the same gate uses the report of a carried refusal
- **THEN** it does not count

#### Scenario: Code already reviewed
- **WHEN** the log holds an evaluator or final-gate verdict and no executor event
- **THEN** a later design refusal is not carried

#### Scenario: A list item indented one or two spaces
- **WHEN** the change request section holds a line indented 1-2 spaces that looks like a list item
- **THEN** it is not carried

#### Scenario: A prior entry without a disposition at its start
- **WHEN** an entry of the prior list does not give `RESOLVED` or `UNRESOLVED` right after its report file and number, or holds "not resolved" or "partially resolved"
- **THEN** it is not carried

#### Scenario: A design report named without its number
- **WHEN** an entry names a design report that is not directly followed by its `#<number>`
- **THEN** it is not carried

#### Scenario: An entry that names a second request
- **WHEN** an open entry names a second request that no change request restates
- **THEN** it is not carried

#### Scenario: Second refusal, all small
- **WHEN** the second refusal's findings all name a fix
- **THEN** the design gate passes, and `concertino next` has the fixes added to the tasks and then starts building

#### Scenario: A refusal after a confirmation
- **WHEN** the plan was confirmed and a later re-review refuses twice with only small fixes
- **THEN** neither is carried

#### Scenario: First refusal
- **WHEN** the first refusal's findings all name a fix
- **THEN** it is not carried

#### Scenario: An open earlier request left out
- **WHEN** the report marks an earlier request `UNRESOLVED` and no change request names it
- **THEN** it is not carried

#### Scenario: A report section with an unexpected line
- **WHEN** the change request section holds a second heading, a fence, a `- ` line or an unnumbered column-0 line
- **THEN** it is not carried

#### Scenario: A change request without a finding
- **WHEN** the report lists two change requests and one finding with a fix is emitted
- **THEN** it is not carried

### Requirement: Every carried fix is checked by the code review
The code review SHALL be given the list of carried fixes. A `PASS` SHALL need each answered as checked with a test file tracked at the reviewed commit. A `FAIL` SHALL NOT be refused because of its answers; a missing or invalid answer SHALL be recorded as not checked, and a `FAIL` whose answers would put the event line over its limit SHALL be recorded with nothing checked. Answers of a verdict that is not clean, that has no report, or that reuses one, SHALL check nothing. The gate check SHALL pass the evaluator gate only when every fix carried in this delivery is recorded as checked, also when an owner answer cleared the gate.

#### Scenario: A PASS that skips a fix
- **WHEN** an evaluator PASS answers only one of two fixes
- **THEN** the verdict is refused

#### Scenario: A FAIL with no answers
- **WHEN** an evaluator FAIL carries no answer or a bad one
- **THEN** it is recorded, with every fix not checked

#### Scenario: A FAIL whose answers do not fit
- **WHEN** an evaluator FAIL's answers would put its event line over the limit
- **THEN** it is recorded with every fix not checked

#### Scenario: Budget spent with an unchecked fix
- **WHEN** the evaluator rounds are spent and a carried fix is not recorded as checked
- **THEN** `concertino next` offers no `proceed-past-evaluation` and names the fix

#### Scenario: A restart after carrying
- **WHEN** the run restarts and a later design review confirms
- **THEN** the carried fixes are still required

### Requirement: The log and the pull request show the fixes
The carried verdict event SHALL record that it was carried and each fix, and a command SHALL print the fixes and their answers for the pull request body.

#### Scenario: Pull request section
- **WHEN** a run carried a fix
- **THEN** the printed section names the fix and whether the code review checked it
