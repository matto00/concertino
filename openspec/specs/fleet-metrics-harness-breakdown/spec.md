# fleet-metrics-harness-breakdown Specification

## Purpose
Breaks out the fleet METRICS panel's success rate and average delivery
duration by `run.model`, in the expanded tier only, so it's possible to see
whether one model is meaningfully slower or less reliable than another on a
fleet running more than one.
## Requirements
### Requirement: `metricsFor()` computes a per-model breakdown
`metricsFor(runs, now)` SHALL return a `modelBreakdown` array with one entry
per distinct `run.model` value present across `runs`. Runs with no `run.model`
SHALL be excluded. Each entry SHALL be an object `{ model, rate, avgMs }`,
where `rate` SHALL have the same shape as the existing fleet-wide
`successRate.today`/`successRate.week` entries (`{ rate, done, total }`),
computed over the same "terminal run" definition the fleet-wide `successRate`
already uses (status `done` or `failed` with a non-null `endedAt`), but
restricted to that model's runs and computed over ALL history rather than a
today/week window. `avgMs` SHALL be computed over the same "done run with a
known `elapsedMs`" definition the fleet-wide `avgMs` already uses, restricted
to that model's runs, and SHALL be `null` when no such run exists for that key.

#### Scenario: Multiple models
- **WHEN** `metricsFor()` is called with runs spanning two distinct
  `run.model` values
- **THEN** `modelBreakdown` contains one entry per distinct model, each with a
  `rate`/`avgMs` computed only from that model's own runs

#### Scenario: Runs with no recorded model are excluded
- **WHEN** `metricsFor()` is called with some runs having no `run.model` set
- **THEN** those runs are excluded from every `modelBreakdown` entry, and
  contribute no entry of their own

### Requirement: METRICS' expanded tier renders the model breakdown line only when there is more than one distinct value
`metricsColumnLines()` SHALL render a "by model" line, in the expanded tier
only (the same `cols >= 80 && contentRows >= 11` gate its existing duration
and recent-escalations blocks already use), only when `modelBreakdown` has
more than one entry. The compact (non-expanded) tier SHALL be unaffected by
this requirement.

#### Scenario: Expanded tier, multiple models
- **WHEN** METRICS renders in the expanded tier for a fleet whose runs span
  two distinct `run.model` values
- **THEN** the rendered lines include a "by model" line showing per-model
  success rate and avg duration

#### Scenario: Compact tier is never affected
- **WHEN** METRICS renders in the compact (non-expanded) tier, regardless of
  how many distinct models are present in `runs`
- **THEN** no breakdown line is rendered

