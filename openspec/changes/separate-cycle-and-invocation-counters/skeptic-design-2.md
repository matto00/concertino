## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY ... branch=task/separate-cycle-and-invocation-counters/CON-221`.
- Re-read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, both spec deltas, `workflow-state.md` and `skeptic-design-1.md`.
- `openspec validate separate-cycle-and-invocation-counters --type change` reports the change is valid. HEAD is `8cc1f93f9b87b8c23da0837647ff18f30eca7e03`; only the change directory is untracked.
- Round 1 request 1 is resolved. Design Decision 4 states the order (increment, write, run script, branch), the handling of exit 0, exit 3 and every other result (never resume; recover, re-run once, then BLOCKER), and how an owner grant is recorded (raise `EXECUTION_CYCLES`, never lower `EVAL_CYCLES`). The spec has the "Usage unknown" scenario.
- Round 1 request 2 is resolved. Decision 4a counts from the last `run.end status=delivered`, which survives the extra `run.start` that Address-Failure writes (`orchestrator.md`, step 2 of that entry point). It sets `EXECUTOR_RUNS` from `agent.spawn`/`agent.resume` events and removes the `CYCLE` line. The spec has the "Failed run re-entered" scenario.
- The events Decision 4a counts exist in real logs (CON-190, 192, 193, 195, read only): evaluator `verdict` events, `agent.spawn`/`agent.resume` with `agent=executor`, and `run.end status=delivered`.
- Round 1 non-blocking notes are addressed: the test asserts that `orchestrator.md` invokes the script and records which assertions fail before the fix (Testing); new fields take precedence and `TIMELINE_FIELDS` is covered (Decision 6); `SKEPTIC_DESIGN_ROUNDS` has its comparison stated (Decision 7).
- AC1 to AC4 each map to a task and a design decision. No change to permissions, `.claude/settings.json` or the agent guard is planned.

### Verdict: CONFIRM

### Non-blocking notes
- Task 2.3 names adapters, skills and roles only. `core/scripts/next-report-number.sh:12` also mentions `CYCLE/N` in a comment; update it and its rendered copy.
- The "no `CYCLE` field" assertion must match the whole field name, or `SKEPTIC_CYCLE` will trip it.
- A warm evaluator resume should carry the current `EVAL_CYCLES` in its prompt, since the final-cycle rule reads it and the value from the original spawn is stale.
- Address-Failure with a missing `workflow-state.md` still starts the counter at 0 (step 3, reconstruction from evidence), as `CYCLE` does today. Applying Decision 4a when the file is rebuilt would close that at little cost.
