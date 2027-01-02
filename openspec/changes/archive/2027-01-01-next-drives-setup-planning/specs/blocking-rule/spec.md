## MODIFIED Requirements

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
