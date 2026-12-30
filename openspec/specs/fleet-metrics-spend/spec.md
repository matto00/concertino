# fleet-metrics-spend Specification

## Purpose
Defines METRICS' fleet-wide spend today/week line — summed from `run.cost` telemetry — and its honest degradation (an explicit reporting-coverage fraction) whenever any run in the window lacks cost data.

## Requirements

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

### Requirement: Spend totals never fabricate a value for unreported runs
METRICS SHALL NOT fabricate a spend value for a run that never reported
`run.cost` data. A run with no `run.cost` events (`run.costUsd === null`, per
`run-cost-telemetry`'s reducer requirement) SHALL contribute `0` to the
spend total's numerator but SHALL still be counted in the coverage
denominator — never silently excluded from the denominator (which would
make an incomplete total look complete) and never treated as a genuine `$0`
spend (which would understate coverage as accuracy).

#### Scenario: Mixed reporting and non-reporting runs
- **WHEN** two runs ended today, one Claude-Code run reporting `$1.50` total
  and one OpenCode run reporting no cost data
- **THEN** METRICS' spend line shows `$1.50 (1/2 runs reporting)` for today,
  not `$1.50` alone and not `$0.75` (an averaged or silently-diluted figure)
