# Changed files

- `core/scripts/report-cost.sh` — thin hook body: finds the main checkout, reads the dollar flag, runs the module
- `core/scripts/lib/usage.cjs` — new: per-message counting, attribution, per-ticket lock and ledger, `run.cost` events
- `core/scripts/README.md` — row for the hook
- `scripts/concertino/report-cost.sh`, `scripts/concertino/lib/usage.cjs`, `scripts/concertino/README.md` — rendered copies
- `lib/config.js` — `costTracking.tokens` default, `usageTrackingOn`, hook check covers `Stop`
- `lib/cli/claude-settings.js` — the three usage hooks: replace the old command, remove only our own
- `lib/cli/doctor.js` — the same hook check
- `lib/cli/render.js` — `CONCERTINO_COST_USD=1` when dollars are on
- `config/concertino.schema.json` — `costTracking.tokens`
- `lib/token-metrics.js` — new: tokens per merged ticket
- `lib/cli/report-tokens.js` — new: `concertino report tokens [--json]`
- `lib/cli/report.js`, `lib/cli/help.js`, `lib/cli/completion.js` — register the report
- `lib/ui/reducer.js` — `costUsd` stays null without `cost_usd`
- `lib/ui/screens/fleet/metrics.js` — token rows; spend counts only events with a dollar figure
- `lib/ui/screens/drilldown.js` — four token kinds, with or without dollars
- `docs/config-reference.md`, `docs/dashboard.md` — defaults, switching off, what is read, limits
- `test/usage-record.test.js`, `test/usage-settings.test.js`, `test/token-metrics.test.js` — new
- `test/scripts/report-cost.test.sh`, `test/scripts/agent-merge-permission-render.test.sh`, `test/config.test.js`, `test/emit.test.js`, `test/fleet.test.js`, `test/drilldown.test.js`, `test/reducer.test.js`, `test/agent-guard-render.test.js`, `test/yield-guard-render.test.js`, `test/diff-coverage.test.js` — updated for tracking being on by default

- `core/roles/orchestrator.md` — the `RESUME` spawn text passes `TICKET_ID`
- `lib/usage-traces.js` — new: reads the unattributed-agent traces
- `lib/ui/watch.js`, `lib/ui/screens/fleet/render.js` — pass the traces to METRICS
- `test/completion.test.js`, `test/scripts/agent-guard-render.test.sh` — updated

## Merge of origin/main (CON-323)

- `lib/cli/claude-settings.js`, `lib/config.js`: one import line and one export line, both sides' names kept.

## Stack handling (evaluation-6.md)

- `openspec/specs/token-metrics/spec.md` — a stack run is not a ticket; a stacked ticket is unknown
- `openspec/changes/archive/2026-12-29-default-token-tracking-metric/design.md` — D9
- `lib/token-metrics.js`, `lib/cli/report-tokens.js`, `test/token-metrics.test.js`, `docs/config-reference.md` — the same rule, its report line and tests
- `core/scripts/lib/usage.cjs`, `scripts/concertino/lib/usage.cjs`, `test/usage-record.test.js` — a stack's orchestrator stays booked to its stack

## Probe (task 2.3)

A throwaway project synced with no `costTracking` key; `claude -p` with a small model ran a delivery command that spawned a sub-agent, resumed it, and marked the ticket delivered, then one more typed prompt in the same session.

- Recorded totals (in 26, cache-write 75251, cache-read 375424, out 1796) equalled Claude Code's own `modelUsage` for the run and an independent per-`message.id` count of the delivery's messages. Summing every line gives more.
- A resumed sub-agent fired `SubagentStop` again with the same `agent_id` and transcript.
- The later typed prompt (`promptSource: "sdk"`, no `origin`) ended the segment; its message was not counted.
- A firing on a 252 MB local transcript took about 1 s.

## Beyond the design

- The hook entries carry `timeout: 60`, so a `SessionEnd` firing is not cut off by its short default.
- A `setup-worktree.sh "$TICKET_ID"` call takes the ticket from a `TICKET_ID` assignment in the same command.
- A command naming several tickets starts no segment.

## Cycle 5

- The own-evidence rule applies to every `concertino-<role>` sub-agent, after the `TICKET_ID` assignment (and an orchestrator's setup call).

## Cycle 4 (skeptic-final-2.md, D8)

- An orchestrator with no assignment or setup call takes the ticket from its own `emit-event.sh` calls and worktree / `workflow-state.md` paths; the `RESUME` spawn text in `core/roles/orchestrator.md` passes `TICKET_ID`.
- A role agent whose usage goes into no ticket leaves a trace; a ticket whose run it overlaps is unknown, in `report tokens` and METRICS (`lib/usage-traces.js`, new). A ticket named without a run directory counts as no ticket here, so a mistyped id is traced too.
- `docs/config-reference.md`: the old Claude Code output-count limit.
- Local transcripts, counts only: 1 of 1175 orchestrator sub-agents stays unattributed.

## Cycle 3 (skeptic-final-1.md)

- A helper sub-agent takes its spawner's ticket through `.meta.json` (`parentAgentId` chain, else the main-session segment holding `toolUseId`), is booked `script` with `spawned_by`, and the metric counts it under `spawned_by` without it satisfying completeness.
- A `setup-worktree.sh` call switches a main session's segment only when the ticket has a run directory.
- Restored a missing space in `usage.cjs`.
- Probe: with a role agent and an inline main session each spawning a helper with no `TICKET_ID`, both helpers were booked to the ticket (`spawned_by` `executor` and `orchestrator`) and the totals equalled `modelUsage` (in 14, cache-write 80598, cache-read 124661, out 789).

## Cycle 2 (evaluation-1.md)

- METRICS token rows fit only in what is left after the escalation list's header and up to three rows, so they never push it off or overflow the panel. At `contentRows` 11 with two or more escalations no token row shows; at 14 only the overall row.
- Restored the space in the zsh `report` completion, with a test on the generated line.
- The lock holder refreshes the lock before each emit, so a slow one is not taken over.
