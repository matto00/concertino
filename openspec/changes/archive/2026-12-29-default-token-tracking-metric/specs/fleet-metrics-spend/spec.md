## MODIFIED Requirements

### Requirement: METRICS reports fleet-wide spend today and this week
`metricsFor()` (`lib/ui/screens/fleet/metrics.js`) SHALL compute `spendToday`/`spendWeek` totals in USD, summing the `cost_usd` of every `run.cost` event whose `t` falls within the "today" (UTC calendar day) or "this week" (rolling 7-day) window, plus the reporting coverage for each window: the count of terminal runs (`done` or `failed`, ended in the window) with at least one `run.cost` event carrying `cost_usd` in it, over the count of terminal runs. A token-only event is not reporting.

#### Scenario: Full coverage
- **WHEN** every terminal run that ended today has a `cost_usd` event
- **THEN** the line shows `spend today: $X` with no coverage caveat

#### Scenario: Partial coverage
- **WHEN** at least one of them has none while another has
- **THEN** the line shows the coverage fraction (`N/M runs reporting`)

#### Scenario: Dollar tracking off
- **WHEN** no terminal run in the window has a `cost_usd` event
- **THEN** spend shows `n/a`, never `$0.00`

#### Scenario: No terminal runs today
- **WHEN** no run reached a terminal state today
- **THEN** the line reports `n/a` for today
