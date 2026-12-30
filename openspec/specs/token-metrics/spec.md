# token-metrics Specification

## Purpose
Defines tokens per merged ticket, by role and speed: which tickets count, when a ticket is unknown, and the report and METRICS views.

## Requirements

### Requirement: An unattributed role agent is visible
A `concertino-<role>` sub-agent whose ticket cannot be found SHALL leave a trace of ids, counts and times only. The report SHALL state how many such agents exist, and a ticket whose run span overlaps one SHALL be unknown unless that agent was later attributed.

#### Scenario: A re-spawned orchestrator with no ticket
- **WHEN** an unattributed orchestrator ran during a merged ticket's run
- **THEN** that ticket is unknown and the report counts the agent

### Requirement: Helper usage counts under the role that spawned it
A helper sub-agent's usage SHALL count in its spawner role's figures and SHALL NOT count as that role's own record when completeness is judged.

#### Scenario: An executor spawns a helper
- **WHEN** a helper's record carries `spawned_by=executor` and the executor itself left no record
- **THEN** the ticket is unknown

### Requirement: Tokens per merged ticket is reported with role and speed breakdowns
`concertino report tokens` (with `--json`) and the dashboard's METRICS panel SHALL report the average tokens per merged ticket, by role and by speed preset, with fresh input, cache writes, cache reads and output as separate figures.

#### Scenario: Two complete merged tickets
- **WHEN** two merged tickets have complete records
- **THEN** each kind's average is over those two, and the role averages add up to it

### Requirement: Missing or partial records are unknown, never zero
A merged ticket with no records, partial records or records without `usage_v=2` SHALL be counted as unknown and excluded from every average. With no complete ticket, averages SHALL be `null`.

#### Scenario: A spawned role left no record
- **WHEN** a merged ticket has an `agent.spawn` for a role with no matching usage record
- **THEN** the ticket is unknown and the averages are unchanged by it
