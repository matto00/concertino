## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: ab2b5b9ca787ca6af1163377549f05e009b8cf3c, base ca96e61cb2712f535452b5f33be8de5ba5c6bcb3 (resolved live).

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`.
- Read ticket.md, design.md, the token-metrics spec, skeptic-final-1.md, evaluation-3.md, changed-files.md, `usage.cjs`, `report-cost.sh`, `token-metrics.js`, `report-tokens.js`.
- `node --test` on the three new test files: 32 tests, 32 pass. Full suite not re-run (the evaluator reports 4978/4978 at this commit).
- `stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh`: not in the diff. No home paths or addresses in added lines or commit messages (pattern search).
- Round 1 change request (helpers): the code now follows `parentAgentId` / `toolUseId`. On local transcripts from the last 14 days, the 87 nested helpers all resolve to a spawner and a ticket. Depth-1 helpers with no ticket came from sessions with no delivery command or `setup-worktree.sh` call. RESOLVED.
- Role sub-agent attribution, local transcripts, 14 days (counts only): about 97% attributed. An unattributed executor, evaluator, skeptic or auditor fails safe through the spawn count. An unattributed orchestrator does not (below).
- Resume events: the orchestrator logs `agent.resume`, not `agent.spawn`, so resumes do not push tickets to unknown.
- Hook probe in a scratch directory (real `usage.cjs`, stub emitter, real `computeTokenMetrics`): an orchestrator, three roles, then a second `concertino-orchestrator` whose prompt is `RESUME — do not start over ...` naming the ticket in prose, with 1,000,000 input and output tokens. Result: the ticket is `complete`, orchestrator average is 10 in / 10 out. The second agent recorded nothing. The first four agents are the positive control.

### Verdict: REFUTE

### Change Requests
1. **A re-spawned orchestrator is dropped entirely and the ticket still reads complete.** `subagentTicket()` (`core/scripts/lib/usage.cjs`) accepts only a `TICKET_ID=`/`:` assignment or a `setup-worktree.sh` call. `core/roles/orchestrator.md` (about line 2263) documents a fresh cold spawn of `concertino-orchestrator` with a `RESUME — do not start over` prompt when the warm resume fails. That agent does not re-run `setup-worktree.sh`, and its prompt need not carry `TICKET_ID=`. `ticketEntry()` asks only for one orchestrator record and there is no spawn count for the orchestrator, so the first orchestrator's record hides the loss.
   - This is on the real path. In local transcripts there are unattributed `concertino-orchestrator` sub-agents whose prompts begin or read as a resume (13 files across all history, 5 of them in the last 14 days), and others with no `RESUME` marker. Where a sibling attributed orchestrator for a ticket named in the prompt exists in the same session, the dropped agent held from 2% to 80% of the two orchestrators' tokens, by kind.
   - It breaks "Missing is not zero", and it understates exactly the orchestrator figure the ticket is meant to compare.
   - Fix attribution: for a `concertino-orchestrator` with no assignment, take the ticket from evidence it does have, for example the `ticket=<T>` of its own `emit-event.sh` calls, or the worktree / `workflow-state.md` path in its prompt or commands. Require a run directory, and record nothing if several tickets are named. Also make the documented `RESUME` spawn pass `TICKET_ID=<T>` (role source and rendered copy).
   - Check the chosen rule against the local transcripts (counts only) and report how many orchestrator sub-agents remain unattributed.
   - Add a hook test with the resumed-orchestrator shape, ending in a metric assertion.

### Non-blocking notes
- **Older Claude Code writes placeholder output counts for sub-agents.** In local transcripts from version 2.1.293, most sub-agent messages have no `stop_reason` and an `output_tokens` value about 1/60 of what the content implies. Versions 2.1.341 and later do not. The figures are recorded only from installation on, so current versions are unaffected, but on an old version `out` would be far too low and the ticket would still read complete. Name this in the limits list, or treat a sub-agent message with no `stop_reason` as a partial record.
- `docs/config-reference.md` could name the nested helper with no `parentAgentId` case (evaluator's note).
- The PR body still has to say the energy estimate was left out.
