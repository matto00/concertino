## Context

`core/scripts/report-cost.sh` is the only usage source. Facts checked on 105 local role sub-agent transcripts and their sessions (counts only): every prompt's first user entry carried a `TICKET_ID` assignment (often backticked); several transcript lines share one `message.id`, usually with identical usage, but `output_tokens` can grow on later lines.

## Decisions

**D1. Two settings.** `costTracking.tokens` and `costTracking.enabled` (dollars, unchanged meaning). Defaulting in `withDefaults`: `tokens` = the given value, else the given `enabled` if present, else `true`. So a project with `enabled` written out (either value) behaves as before, and `concertino migrate` writes the derived `tokens`. Hooks are wired when `tokens || enabled`. `cost_usd` is computed only when `enabled`; sync passes that to the script through a new `.concertino.env` line, and an absent line means no dollars.

**D2. Hooks.** `Stop`, `SessionEnd`, `SubagentStop`, command `"$CLAUDE_PROJECT_DIR"/scripts/concertino/report-cost.sh` (quoted the way the agent guard's is). `Stop` records an inline session without waiting for it to close. The old relative command is replaced, not duplicated. "Ours" means exactly one of those two command strings; only those hooks are ever rewritten or removed (both settings off), and other hooks, including ones sharing an entry, stay. The script resolves the main checkout from `CLAUDE_PROJECT_DIR`, falling back to its cwd, because a sub-agent's worktree may be gone when it stops. It exits early and silently when there is no `.concertino/runs`.

**D3. Count once.** Each firing reads the whole transcript, takes for each `message.id` the maximum of each of the four counts over its lines (entry `uuid` if no id; `<synthetic>` skipped), and subtracts (per count, so a message that grew between firings adds only the growth; the ledger's value for an id is the sum of its lines). Read, emit and append run under a per-ticket lock (a `mkdir`, stale after a timeout; a hook that finds it held waits and retries rather than giving up), so two hooks cannot count the same message. What is subtracted is what the ticket's ledger `.concertino/runs/<T>/.usage-seen` (append-only: id and four counts) already holds. It emits one `run.cost` per model with a non-zero difference, carrying the four counts apart, `model`, `role`, `agent_id` (session id for the main session), `scope=agent|session` and `usage_v=2`; the ledger is appended only after a successful emit. This replaces the line cursor and survives resumes, repeated firings and resumed sessions that copy history.

**D4. Attribution**, first match wins: (1) `CONCERTINO_TICKET`; (2) sub-agent: the `TICKET_ID` assignment (`=` or `:`, backticked or not) in its first user entry (for a `concertino-orchestrator` without one, its `setup-worktree.sh <ticket>` call); (3) main session: segments that begin at a `/concertino-deliver` or `/concertino-address-failure` command entry naming a ticket, or a Bash call running `setup-worktree.sh <ticket>`, and end at the next segment or at the first typed user prompt after that ticket's delivered `run.end`. A helper sub-agent (any other `agent_type`) with neither takes the ticket of whatever spawned it, found through the `.meta.json` beside its transcript (`parentAgentId` for a sub-agent parent, followed up the chain; else the main-session segment holding its `toolUseId`); its event keeps `role=script` and `agent_type` and adds `spawned_by=<role>`. A helper with no readable spawner evidence records nothing: this cannot be detected, and is a stated limit. A ticket without a run directory records nothing. Because each firing recounts, usage from before the run directory existed is picked up later.

**D5. Metric** (`lib/token-metrics.js`, pure). A merged ticket has a `run.end` with `status=delivered`; all its runs' events count. It is **complete** only if: it has `usage_v=2` events and no `run.cost` without it (old figures are inflated); it has a record for each of orchestrator, executor, evaluator and skeptic, and one for auditor if the log has an auditor `agent.spawn` or `verdict`; and each sub-agent role has at least as many distinct `agent_id`s as `agent.spawn` events naming it (the spawned role is the event's `agent` field; `role` is the emitter). So a delivered design ticket with no code shows as unknown. Anything else is **unknown**: counted and listed, never averaged. Averages are over complete tickets; no complete ticket gives `null`, not 0. A helper's usage counts under its `spawned_by` role (so moving work into helpers is not a saving), but its record never satisfies the per-role record or `agent_id` requirements above. By role: that role's total divided by all complete tickets, so the roles add up to the total. By speed: the last `run.start`'s speed. The JSON also has role by model and one entry per ticket.

**D6. Surfaces.** `concertino report tokens [--json]`. In METRICS, rows in the expanded tier next to the other breakdowns (the compact tier's fixed height stays). Every figure is shown as four labelled kinds (`in`, `cache-write`, `cache-read`, `out`); no summed figure.

**D7. Existing dollar views.** `run.costUsd` stays `null` until an event carries `cost_usd`; spend counts a run as reporting only then; the drill-down shows the four token kinds with or without dollars.

**D8. An unattributed role agent leaves a trace** (added after two final refusals of one kind: lost tokens on a ticket that reads complete). Any `concertino-<role>` sub-agent without a `TICKET_ID` assignment (or, for an orchestrator, a setup call) takes the ticket from its own `emit-event.sh ticket=<T>` calls or worktree / `workflow-state.md` paths, only if exactly one ticket with a run directory is named; the `RESUME` spawn text passes `TICKET_ID`. Any `concertino-<role>` sub-agent still without a ticket appends agent id, role, counts and first/last time to `.concertino/usage-unattributed.jsonl`. A ticket whose run span (first `run.start` to last delivered `run.end`) overlaps a trace is unknown, unless that `agent_id` has a usage event somewhere (attributed by a later firing). The report states how many agents are unattributed and which tickets that made unknown. Helpers get no trace: their lost spawner does. Older Claude Code versions writing placeholder output counts are a documented limit.

## Risks / Trade-offs

- A lost final `SubagentStop` after a resume undercounts that agent without showing as incomplete.
- An inline delivery started by free text, without the command or `setup-worktree.sh`, shows as unknown. A fleet driver's own session is not counted.
- An inline delivery continued by free text in a new session records nothing for that session and, being a main session, leaves no trace: the ticket can read complete while that usage is missing.
- An inline run that stops undelivered keeps collecting that session's later turns.
- Event logs are pruned after `dashboard.retentionDays` (30), so the metric covers that window; `--json` output can be saved for before/after comparisons.
- The transcript format is Claude Code's own and undocumented; an unreadable or changed format records nothing, which shows as unknown.
- A project that already has `enabled: false` written out stays off until it sets `tokens: true`.

## Planner Notes

Self-approved: the hooks are what the ticket asks for ("on by default"). Claude Code only.

## Migration Plan

`concertino sync` rewrites the hooks; `concertino migrate` adds `tokens`. Rollback: set `tokens: false` and sync.
