## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: ccfad198eed6a20ed692a4ef45fa7843d006d618, base ca96e61cb2712f535452b5f33be8de5ba5c6bcb3.

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`.
- Read ticket.md, design.md, the run-cost-telemetry and token-metrics specs, both design reports, evaluation-2.md, and the diff of `usage.cjs`, `report-cost.sh`, `token-metrics.js`, `report-tokens.js`, `claude-settings.js`, `config.js`, `render.js`, `doctor.js`, `reducer.js`, `drilldown.js`, `metrics.js`, the schema and the docs.
- `node --test test/usage-record.test.js test/token-metrics.test.js test/usage-settings.test.js`: 27 tests, 27 pass. I did not re-run the full suite; the evaluator reports 4973/4973 at this commit.
- `stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh`: unchanged. No home paths or personal data found in the added lines or commit messages (pattern search).
- AC1, AC2, AC4, AC5: the defaulting in `withDefaults`, the `CONCERTINO_COST_USD` line and the docs match. AC3 (the figures) fails on completeness, below.
- End-to-end probe in a scratch repo with `.concertino/runs/CON-1`: I fired `core/scripts/report-cost.sh` with two `SubagentStop` payloads. The `concertino-executor` transcript with `TICKET_ID=CON-1` wrote one `run.cost` (positive control). The `Explore` transcript without it exited 0 and wrote nothing.
- Local transcripts, counts only, last 14 days, concertino and helio: role agents spawned 87 non-role sub-agents (general-purpose, Explore, web-fetch and others). None of the 87 carries a `TICKET_ID` assignment. They belong to 61 of 340 tickets. In those 61 tickets the dropped share is, median / max: cache-write 9.8% / 59.8%, input 3.9% / 50.0%, output 3.3% / 37.7%, cache-read 2.9% / 44.3%.

### Verdict: REFUTE

### Change Requests
1. **Sub-agents spawned by a role agent are dropped, and the ticket still reads as complete.** `subagentTicket()` in `core/scripts/lib/usage.cjs` needs a `TICKET_ID` assignment in the first prompt (or, for `concertino-orchestrator` only, a `setup-worktree.sh` call). Helper agents never have one, so the `role=script` / `agent_type` branch in `run()` is in practice reachable only with `CONCERTINO_TICKET`. `ticketEntry()` in `lib/token-metrics.js` cannot detect the loss, because it checks only the five roles. This breaks "Missing is not zero: a run ... with a partial record, shows as unknown and never lowers an average". It also biases the two comparisons this metric exists for: a prompt cut that moves work into Explore or general-purpose agents would look like a saving.
   - Attribute a helper's usage to the ticket of whatever spawned it. The `.meta.json` beside each sub-agent transcript carries `toolUseId`, `spawnDepth` and, for many, `parentAgentId`, so the parent transcript (or, for an inline main session, the segment holding that tool call) gives the ticket. State which role the usage is booked to (`script` with `agent_type`, or the parent's role) in the design, spec and docs.
   - Where a helper cannot be attributed, the ticket must not read as complete, or the limit must be shown to be unavoidable.
   - Add a hook test with a role agent that spawns a helper with no `TICKET_ID`, from that real shape, for both a sub-agent parent and an inline main-session parent.
   - Sync the rendered `scripts/concertino/lib/usage.cjs`.

### Non-blocking notes
- `ticketFromSetupCall` takes any `<word ending in a digit>` after `setup-worktree.sh`. In a main session such a false match switches the segment away from the real ticket; a match with no run directory then records nothing for the turns that follow. Requiring the run directory to exist before switching would close it.
- I found no `/concertino-deliver` command entry in the main transcripts of the last 21 days, so that attribution path rests on the executor's probe and the fixtures.
- Whether a sub-agent's final message is always flushed to its transcript when `SubagentStop` fires is checked only by that one probe.
- `core/scripts/lib/usage.cjs`: `args,{` lost a space (also noted by the evaluator).
- The PR body still has to say the energy estimate was left out.
