## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`. HEAD `ca96e61`; only the change directory is untracked.
- `prior-reports.sh`: `READY count=1`; read `skeptic-design-1.md` in full from its output.
- Read ticket.md, proposal.md, design.md, tasks.md, workflow-state.md and the four spec deltas.
- `openspec validate default-token-tracking-metric --strict`: valid.
- Read the current specs `run-cost-telemetry`, `fleet-metrics-spend` and `drilldown-run-cost` against the deltas: the MODIFIED and REMOVED headings match existing requirements, and I found no remaining requirement that contradicts the new ones.
- Read `core/scripts/report-cost.sh`, `lib/cli/claude-settings.js`, `checkCostTrackingHook` and `withDefaults` in `lib/config.js`, and the head of `lib/cli/report.js` (`report tokens` fits the existing namespace).

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "**D5 lets a missing role count as complete.** The executor emits no `verdict`, so with no `agent.spawn` event it needs zero records. 16 delivered runs on this machine have exactly that log shape. A lost executor record there gives a "complete" ticket with a low total, which the ticket forbids ("Missing is not zero"). Require at least one record each for `executor`, `evaluator` and `skeptic` on every complete ticket, in addition to the spawn count (auditor can stay spawn-or-verdict). Add a test for a delivered run with no spawn events. The spawned role is in the event's `agent` field (`role` is `orchestrator`), so build the fixtures from that real shape."
  - Require a record per role: RESOLVED (D5: "it has a record for each of orchestrator, executor, evaluator and skeptic, and one for auditor if the log has an auditor `agent.spawn` or `verdict`", plus the distinct `agent_id` count).
  - Test for no spawn events: RESOLVED (task 3.1, "a delivered run with no `agent.spawn` events").
  - Real event shape: RESOLVED (D5: "the spawned role is the event's `agent` field; `role` is the emitter"; task 3.1, "fixtures use the real event shape").
- skeptic-design-1.md #2: "**D3 and Context rest on a false premise.** Lines sharing a `message.id` do not always carry identical usage (1,464 ids differ in `output_tokens`). "Keeps one usage per `message.id`" can be read as first-wins, which undercounts output. Say per-field maximum (or last line), correct the Context sentence, and add a fixture in task 2.2 where output grows across lines, including growth between two firings."
  - Per-field maximum: RESOLVED (D3: "the maximum of each of the four counts over its lines"; the difference against the ledger is taken per count).
  - Context sentence: RESOLVED ("usually with identical usage, but `output_tokens` can grow on later lines").
  - Fixture: RESOLVED (task 2.2, "output growing across lines of one id (within one firing and between two)").
- skeptic-design-1.md #3: "**The spec deltas leave contradicting requirements in the current specs.** Add `MODIFIED` deltas (or remove and replace) for:" the three requirements below.
  - "`run-cost-telemetry`, "cost_usd is derived from a self-maintained pricing table...": it computes `cost_usd` whenever the model is known, but the new requirement records it only when `enabled` is true." RESOLVED (MODIFIED delta conditions it on `enabled`, with a "Dollar tracking off" scenario).
  - "`drilldown-run-cost`, "The drill-down header shows the run's accumulated cost": it requires a total token count and a `$` figure, but D6/D7 show four kinds with no sum." RESOLVED (MODIFIED delta: four labelled counts, not summed, `$` only when non-null).
  - "`fleet-metrics-spend`, "METRICS reports fleet-wide spend today and this week": it defines reporting as any `run.cost` event, but D7 requires `cost_usd`." RESOLVED (MODIFIED delta: "at least one `run.cost` event carrying `cost_usd`").

### Criterion drift
Unchanged: round 1 recorded `none stated`, and none is stated now.

### Verdict: CONFIRM

All prior requests are resolved. AC1 to AC5 each have a task (1.x for defaults, opt-in and migrate; 3.x for the metric and views; 4.1 for the docs). I found nothing that blocks implementation.

### Non-blocking notes
- The delta "Usage is attributed to a ticket without an environment variable" omits D4(2)'s fallback for a `concertino-orchestrator` without `TICKET_ID` (its `setup-worktree.sh <ticket>` call). Read literally, the spec says such usage records nothing. Add the clause to the delta before it is archived.
- `TICKET_ID=` is an observed prompt habit; `core/roles/orchestrator.md` lists the spawn inputs by name and I found no literal `TICKET_ID=` form in it. Consider accepting `TICKET_ID:` too, with a fixture. A miss shows as unknown, so it is safe but it would thin the metric.
- D3's lock: a hook that finds the lock held should wait and retry rather than give up, since a skipped final `SubagentStop` is not recovered by a later firing of that transcript.
- With `Stop` wired, every turn of any session in a project that has `.concertino/runs` re-reads the whole transcript. Task 2.3 is a good place to time it on a large one.
- The PR body should say the energy estimate was left out and name the hooks that `sync` adds and how to switch them off.
