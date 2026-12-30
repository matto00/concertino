# run-cost-telemetry Specification

## Purpose
Defines the `run.cost` tier-2 event contract — emitted by `core/scripts/report-cost.sh` via Claude Code's `Stop`/`SessionEnd`/`SubagentStop` hooks, counting each message once and attributing it to a ticket — and the sync-time `costTracking.tokens`/`enabled` wiring that gates it.

## Requirements

### Requirement: `run.cost` is a tier-2 (deterministic) event kind
`lib/ui/reducer.js`'s `TIER2_KINDS` SHALL include `run.cost`, so a run that
has emitted only `run.start`/`gate.result`/`run.cost` events (no agent-authored
tier-3 event) is still classified `telemetry: 'partial'`, not `'none'` —
matching how every other deterministic, script/hook-emitted event kind is
classified.

#### Scenario: A run with only run.start and run.cost events
- **WHEN** a run's event log contains `run.start` and one or more `run.cost`
  events, with no `phase.enter`/`agent.spawn`/`agent.resume`/`agent.return`/
  `verdict` event
- **THEN** `deriveTelemetry` classifies that run's `telemetry` as `'partial'`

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

### Requirement: `submitTicket()` unconditionally injects `CONCERTINO_TICKET`
`lib/ui/prompt.js`'s `submitTicket()` SHALL merge `{ CONCERTINO_TICKET:
<the resolved ticket id> }` into the `env` map passed to `session.spawn()`
for every spawn, regardless of launch path (the `n` prompt, queue tick,
force-start, restart, address-failure) and regardless of whether any
provider-routing env (`CON-65`'s `CONCERTINO_PROVIDER`) also applies — never
overwriting a caller-supplied env value on key collision, though none exists
between `CONCERTINO_TICKET` and any pre-existing injected key today.

#### Scenario: Plain launch, no provider routing
- **WHEN** a ticket is launched via the `n` prompt with no provider label
  override
- **THEN** the spawned session's environment includes `CONCERTINO_TICKET`
  set to that ticket's id

#### Scenario: Launch with provider routing also active
- **WHEN** a ticket is launched with a `provider:ollama` label override
  active (contributing `CONCERTINO_PROVIDER` and related env)
- **THEN** the spawned session's environment includes both
  `CONCERTINO_TICKET` and the provider-routing env, with neither overwriting
  the other

### Requirement: `cost_usd` is parsed as a number before summation, tolerating string encoding
`lib/ui/reducer.js`'s `run.cost` fold SHALL parse `ev.cost_usd` via `Number(...)` before adding it to `run.costUsd`, since it arrives as a JSON string. An event whose `cost_usd` is absent or unparseable SHALL leave `run.costUsd` unchanged (so it stays `null` until an event carries a figure) while its token fields are still summed.

#### Scenario: A string-encoded fractional cost_usd sums correctly
- **WHEN** a `run.cost` event's `cost_usd` arrives as the string `"0.0234"`
- **THEN** `run.costUsd` reflects `0.0234` added as a number

#### Scenario: Token-only events
- **WHEN** no `run.cost` event of a run carries `cost_usd`
- **THEN** `run.costUsd` is `null` and `run.tokens` holds the sums

### Requirement: reducer.js accumulates run.cost events, never overwrites
`lib/ui/reducer.js`'s event fold SHALL, on each `run.cost` event, add that
event's `cost_usd` (when present, parsed per the requirement above) to a
running `run.costUsd` total and each token field to running `run.tokens`
totals — never replace the prior total with the new event's value. A run
with no `run.cost` events SHALL have `run.costUsd === null` (not `0`) and
`run.tokens === null`, so "no data reported" is distinguishable from
"reported and the total happens to be zero."

#### Scenario: Multiple sessions report cost for the same run
- **WHEN** a run's event log contains two `run.cost` events, each with its
  own `cost_usd` and token fields, from two different role sessions
- **THEN** `run.costUsd` equals the sum of both events' `cost_usd` values,
  and each `run.tokens` field equals the sum of both events' corresponding
  token fields

#### Scenario: A run with no cost events at all
- **WHEN** a run's event log contains no `run.cost` event
- **THEN** `run.costUsd` is `null` and `run.tokens` is `null`

#### Scenario: A run where only some sessions report cost_usd
- **WHEN** a run's event log contains two `run.cost` events, one with a
  `cost_usd` field and one where `cost_usd` was omitted (unrecognized model)
- **THEN** `run.costUsd` equals only the sum of the events that carried
  `cost_usd`, and the run is still distinguishable downstream as
  partially-reporting (see `fleet-metrics-spend`'s coverage requirement)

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
