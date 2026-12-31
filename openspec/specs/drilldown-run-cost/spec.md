# drilldown-run-cost Specification

## Purpose
Defines the drill-down header's per-run cost line — the run's accumulated `run.cost` total and token count, or an explicit "not reported" state when no cost data exists.

## Requirements

### Requirement: The drill-down header shows the run's accumulated cost
`lib/ui/screens/drilldown.js`'s header block SHALL render a cost line alongside the existing `modelText`/`speedModelsText` lines. When the run has `run.cost` events it SHALL show the four accumulated token counts, each labelled and not summed, preceded by the accumulated `$` figure only when `run.costUsd` is non-null.

#### Scenario: Run with reported cost
- **WHEN** the drilled-down run has `run.costUsd` non-null
- **THEN** the header shows the `$` figure and the four token counts

#### Scenario: Tokens without dollars
- **WHEN** a run's events carry no `cost_usd`
- **THEN** the line shows the four counts and no dollar figure

### Requirement: Non-reporting runs show an explicit notice
When the drilled-down run has no cost data (cost tracking was disabled at sync
time, or the run predates it), the header SHALL show an explicit "cost not
reported" state — never a blank field and never a fabricated `$0.00`.

#### Scenario: A run with cost tracking disabled or predating the feature
- **WHEN** the drilled-down run has no `run.cost` events
- **THEN** the header's cost line shows "cost not reported"
