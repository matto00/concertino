## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`; HEAD `ca96e61`, only the change dir untracked. `prior-reports.sh`: `READY count=0`.
- Read ticket.md, proposal, design, tasks and the four spec deltas; `report-cost.sh`, `claude-settings.js`, `withDefaults`, `checkCostTrackingHook`, `migrate.js`, the reducer and METRICS spend code, and the current specs.
- `openspec validate default-token-tracking-metric --strict`: valid (it does not detect the contradictions in CR3).
- AC1 holds on paper: no `costTracking` in the helio or concertino config, and init writes none.
- Transcript counts (helio and concertino, counts and shapes only): 292,388 message ids span several lines; 1,464 of them differ in `output_tokens` across those lines. In all of them the last line is the maximum.
- Sub-agent ticket prefix: every orchestrator prompt since 2026-12-18 (141) carries `TICKET_ID=`. Earlier ones often named the ticket only as `concertino-deliver <id>` (last seen 2026-12-17), so D4(2) holds for current dispatches.
- Event logs, delivered runs: 7 of 119 (concertino) and 9 of 466 (helio) have no `agent.spawn` for `executor`; 7 and 8 of those have an evaluator verdict. The helio ones are as recent as 2026-12-14.
- Command entries for `/concertino-deliver`: none in the 51 local main-session transcripts, so that D4(3) shape is unverified. Task 2.3 covers it.

### Stated selection criterion
none stated

### Verdict: REFUTE

### Change Requests
1. **D5 lets a missing role count as complete.** The executor emits no `verdict`, so with no `agent.spawn` event it needs zero records. 16 delivered runs on this machine have exactly that log shape. A lost executor record there gives a "complete" ticket with a low total, which the ticket forbids ("Missing is not zero"). Require at least one record each for `executor`, `evaluator` and `skeptic` on every complete ticket, in addition to the spawn count (auditor can stay spawn-or-verdict). Add a test for a delivered run with no spawn events. The spawned role is in the event's `agent` field (`role` is `orchestrator`), so build the fixtures from that real shape.
2. **D3 and Context rest on a false premise.** Lines sharing a `message.id` do not always carry identical usage (1,464 ids differ in `output_tokens`). "Keeps one usage per `message.id`" can be read as first-wins, which undercounts output. Say per-field maximum (or last line), correct the Context sentence, and add a fixture in task 2.2 where output grows across lines, including growth between two firings.
3. **The spec deltas leave contradicting requirements in the current specs.** Add `MODIFIED` deltas (or remove and replace) for:
   - `run-cost-telemetry`, "cost_usd is derived from a self-maintained pricing table...": it computes `cost_usd` whenever the model is known, but the new requirement records it only when `enabled` is true.
   - `drilldown-run-cost`, "The drill-down header shows the run's accumulated cost": it requires a total token count and a `$` figure, but D6/D7 show four kinds with no sum.
   - `fleet-metrics-spend`, "METRICS reports fleet-wide spend today and this week": it defines reporting as any `run.cost` event, but D7 requires `cost_usd`.

### Non-blocking notes
- The sub-agent `TICKET_ID` form is often backticked (``TICKET_ID=`CON-1` ``). Include it in the 2.2 fixtures.
- An orchestrator dispatched by a hand-written prompt without `TICKET_ID=` would be unattributed (the ticket shows unknown, which is safe). Applying the `setup-worktree.sh <ticket>` rule to orchestrator sub-agents too would recover it.
- D3's read ledger, emit, append sequence has no lock. If two hooks can fire on one transcript at once it double counts. A cheap lock or a test would settle it.
- The ticket asks that the PR say the energy estimate was left out. The proposal records the omission; remember it in the PR body.
