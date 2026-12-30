## REMOVED Requirements

### Requirement: report-cost.sh emits one `run.cost` event per Claude Code session or subagent turn-increment
**Reason**: Summed every transcript line, and recorded only dashboard-launched sessions.
**Migration**: See the usage recording and attribution requirements.

### Requirement: transcript summation is incremental, never double-counting a resumed subagent
**Reason**: The line cursor did not handle repeated lines of one message.
**Migration**: A per-ticket ledger of counted message ids.

### Requirement: ticket and role are identified without relying on `cwd`
**Reason**: `CONCERTINO_TICKET` is unset outside dashboard launches.
**Migration**: See the attribution requirement.

### Requirement: `costTracking.enabled` gates the SessionEnd + SubagentStop hooks, default off
**Reason**: Token tracking is now separate and on by default.
**Migration**: `concertino sync` rewrites the hooks.

## ADDED Requirements

### Requirement: Usage is counted once per message
The `Stop`, `SessionEnd` and `SubagentStop` hooks SHALL emit `run.cost` events carrying only the not yet counted usage of each distinct message, with the four token kinds apart, `model`, `role`, `agent_id`, `scope` and `usage_v=2`, and no transcript text. It SHALL never fail the session.

#### Scenario: A resumed sub-agent stops twice
- **WHEN** its transcript repeats lines per message and grows between two stops
- **THEN** the summed events equal the usage of its distinct messages

### Requirement: Usage is attributed to a ticket without an environment variable
`role` SHALL come from `agent_type` (`concertino-` stripped, `orchestrator` for the main session, `script` with the raw value kept for other agents). The ticket SHALL come from `CONCERTINO_TICKET`, else a sub-agent's `TICKET_ID` assignment (`=` or `:`; without one, an orchestrator's `setup-worktree.sh <ticket>` call, then for any `concertino-<role>` the one ticket with a run directory that its own event calls and worktree paths name), else the main session's delivery segment. A helper sub-agent without its own evidence SHALL take the ticket of its spawner and record `spawned_by` with that role. Unattributed usage and tickets without a run directory SHALL record nothing.

#### Scenario: An ordinary session
- **WHEN** a session has no ticket evidence
- **THEN** the hook exits 0 and writes nothing

### Requirement: Token tracking is on by default and dollar cost is opt-in
`concertino sync` SHALL wire the three hooks when `costTracking.tokens` (default true) or `costTracking.enabled` (default false) is true, and remove only its own otherwise. `cost_usd` SHALL be recorded only when `enabled` is true. An explicit `enabled` without `tokens` SHALL set `tokens` to the same value.

#### Scenario: A fresh project
- **WHEN** a new project is synced
- **THEN** tokens are recorded and no `cost_usd` is

#### Scenario: Switched off beside the project's own hooks
- **WHEN** both settings are false and the project has its own `Stop` hook
- **THEN** only Concertino's usage hooks are removed

## MODIFIED Requirements

### Requirement: cost_usd is derived from a self-maintained pricing table, omitted when the model is unrecognized
When `costTracking.enabled` is true, `report-cost.sh` SHALL look up the model id in `scripts/concertino/pricing-table.json` and, when found, compute `cost_usd` as the sum of each token category multiplied by its per-million-token rate. When dollar tracking is off, or the model has no entry, the `run.cost` event SHALL carry the token fields and omit `cost_usd` entirely (not `0`, not a guess).

#### Scenario: Recognized model
- **WHEN** `enabled` is true and the model has a pricing entry
- **THEN** the event includes `cost_usd` at that model's rates

#### Scenario: Unrecognized model
- **WHEN** the model has no pricing entry
- **THEN** the event omits `cost_usd` and keeps the token fields

#### Scenario: Dollar tracking off
- **WHEN** `enabled` is false
- **THEN** the event omits `cost_usd`

### Requirement: `cost_usd` is parsed as a number before summation, tolerating string encoding
`lib/ui/reducer.js`'s `run.cost` fold SHALL parse `ev.cost_usd` via `Number(...)` before adding it to `run.costUsd`, since it arrives as a JSON string. An event whose `cost_usd` is absent or unparseable SHALL leave `run.costUsd` unchanged (so it stays `null` until an event carries a figure) while its token fields are still summed.

#### Scenario: A string-encoded fractional cost_usd sums correctly
- **WHEN** a `run.cost` event's `cost_usd` arrives as the string `"0.0234"`
- **THEN** `run.costUsd` reflects `0.0234` added as a number

#### Scenario: Token-only events
- **WHEN** no `run.cost` event of a run carries `cost_usd`
- **THEN** `run.costUsd` is `null` and `run.tokens` holds the sums
