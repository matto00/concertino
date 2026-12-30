## Why

Token usage is only recorded when a project opts into dollar tracking, and even then only for sessions started by the dashboard (`CONCERTINO_TICKET` is set nowhere else). The counts are also wrong: Claude Code writes one transcript line per content block, each repeating the message's usage, and `report-cost.sh` sums every line (measured on local transcripts: output tokens about 4x, cache reads about 2.7x).

## What Changes

- New `costTracking.tokens` (default on); `costTracking.enabled` keeps meaning dollars (default off). An explicit `enabled` with no `tokens` keeps today's behaviour.
- Usage is counted once per message, attributed to a ticket without needing an environment variable, and marked `usage_v=2`.
- `concertino sync` wires `Stop`, `SessionEnd` and `SubagentStop` hooks, and removes only its own when both settings are off.
- Tokens per merged ticket, by role and speed: `concertino report tokens [--json]` and the dashboard's METRICS panel. Incomplete tickets count as unknown.
- A run with tokens but no dollars no longer shows as `$0.00`.
- No energy estimate.

## Capabilities

### New Capabilities

- `token-metrics`: tokens per merged ticket, completeness rule, report command and METRICS rows.

### Modified Capabilities

- `run-cost-telemetry`: defaults, hook wiring, attribution and counting.
- `fleet-metrics-spend`: token-only events do not count as dollar reporting.
- `drilldown-run-cost`: token-only runs show their tokens by kind.

## Impact

`core/scripts/report-cost.sh` (parsing moves into a new `core/scripts/lib/*.cjs`), `lib/cli/claude-settings.js`, `lib/config.js`, `lib/cli/doctor.js`, `lib/cli/render.js` (env line), new `lib/token-metrics.js`, `lib/cli/report.js`, `lib/ui/reducer.js`, `lib/ui/screens/fleet/metrics.js`, `lib/ui/screens/drilldown.js`, schema and docs. Every project with the claude-code harness gets the hooks on its next `sync`.
