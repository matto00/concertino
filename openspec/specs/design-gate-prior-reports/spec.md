# design-gate-prior-reports Specification

## Purpose
A later design-gate round reads every earlier design report itself and dispositions its change requests, so the orchestrator cannot narrow an objection by restating it.

## Requirements

### Requirement: Prior design reports are printed verbatim

`scripts/concertino/prior-reports.sh <change-dir> skeptic-design` SHALL print `READY count=<n>` followed by every `skeptic-design-<M>.md` in the change directory, in numeric order, each with its path and unaltered contents. It SHALL exit non-zero with a `FAIL` line on stderr and no stdout when the directory is missing or unreadable, the kind is not `skeptic-design`, or a matching file is empty or unreadable.

#### Scenario: A second round receives the first report in full

- **WHEN** the change directory holds `skeptic-design-1.md`
- **THEN** the output contains that file's full text and path

#### Scenario: First round

- **WHEN** no design report exists
- **THEN** the output is `READY count=0` and the exit status is 0

### Requirement: The design-gate skeptic dispositions every prior change request

At `GATE=design` the skeptic SHALL run the script itself and, when it lists any report, SHALL quote every prior change request, mark each distinct argument `RESOLVED` with a reason or `UNRESOLVED`, and SHALL NOT return `CONFIRM` while any is `UNRESOLVED`. A summary from the orchestrator SHALL NOT substitute for a report.

#### Scenario: One of two objections is ignored

- **WHEN** a revision rebuts one prior objection and does not address the other
- **THEN** the verdict is `REFUTE`, unless the report states why the ignored objection no longer applies

### Requirement: Criterion drift is ruled on

Every design report SHALL quote the selection criterion stated in the artifacts it reviewed, or say none is stated. A later round SHALL name any change to it and rule it `refinement` or `substitution`.

#### Scenario: The criterion moved between rounds

- **WHEN** the artifacts state a different criterion than the prior report recorded
- **THEN** the report names both and rules on the change

### Requirement: The orchestrator does not brief the skeptic on prior objections

The orchestrator role SHALL NOT restate prior objections in place of the reports in a design-gate spawn input; any added context SHALL be labelled as the orchestrator's claim.

#### Scenario: Re-running the design gate

- **WHEN** the orchestrator spawns a later design-gate round
- **THEN** its input carries no substitute summary of earlier reports
