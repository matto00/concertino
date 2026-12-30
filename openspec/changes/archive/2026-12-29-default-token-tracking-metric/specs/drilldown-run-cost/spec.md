## MODIFIED Requirements

### Requirement: The drill-down header shows the run's accumulated cost
`lib/ui/screens/drilldown.js`'s header block SHALL render a cost line alongside the existing `harnessText`/`speedModelsText` lines. When the run has `run.cost` events it SHALL show the four accumulated token counts, each labelled and not summed, preceded by the accumulated `$` figure only when `run.costUsd` is non-null.

#### Scenario: Run with reported cost
- **WHEN** the drilled-down run has `run.costUsd` non-null
- **THEN** the header shows the `$` figure and the four token counts

#### Scenario: Tokens without dollars
- **WHEN** a run's events carry no `cost_usd`
- **THEN** the line shows the four counts and no dollar figure
