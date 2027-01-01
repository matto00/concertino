## MODIFIED Requirements

### Requirement: A gate counts only a clean review
The gate check SHALL count a `PASS` or `CONFIRM` only when its event records `clean: true`, and a carried design `REFUTE` (see `small-plan-fixes`) the same way. A verdict recorded as not clean, or with no record, SHALL be treated as a refused gate, which a new review or the owner's verified form answer can clear.

A passing verdict SHALL also not count when an earlier verdict of the same gate anywhere in the ticket's log, before or after a restart, that was not `clean: true` used the same report, by resolved path or by identical content. Nor SHALL it count when a carried refusal of any gate used that report, or, once the delivery holds a plan fix, any earlier verdict did. A carried refusal SHALL not count when any earlier verdict used its report.

#### Scenario: The same report emitted again
- **WHEN** a passing verdict recorded as not clean is emitted again later, after tidying up, with the same report
- **THEN** the gate still refuses, and a review with a new report counts

#### Scenario: A run already under way
- **WHEN** a verdict was recorded before this change and has no worktree record
- **THEN** the gate refuses it and names the gate to run again

#### Scenario: A carried refusal's report used for a confirmation
- **WHEN** a design `CONFIRM` uses the report of an earlier carried refusal
- **THEN** it does not count
