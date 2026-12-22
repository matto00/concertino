## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed: `8cc1f93f9b87b8c23da0837647ff18f30eca7e03...c75aceaeac9bb7aa39c0add4567f657ed2298617`

### What I verified (with evidence)

- Spawn-cwd guard: `READY ambient=/home/matt/Development/concertino branch=task/separate-cycle-and-invocation-counters/CON-221`.
- Base resolved live with `resolve-review-base.sh`; read the diff of roles, scripts, template, `lib/`, `hooks/`, `types/`, docs and `package.json`. `.claude/settings.json`, the agent guard and `merge-settings.cjs` are not in the diff stat I read; no `.concertino/runs` path either.
- Tests, run fresh here: `node --test --test-concurrency=2 test/*.test.js test/widgets/*.test.js` gave 4762 pass, 0 fail; every `test/scripts/*.sh` step of `npm test` exited 0.
- AC2: `core/scripts/check-cycle-budget.sh` reads only `EVAL_CYCLES` and `EXECUTION_CYCLES`; its test covers 5 executor runs with 0 evaluation cycles (33 passed, 0 failed).
- AC3: the new test run against an export of base `core/` gave 0 passed, 33 failed. The export lacked `test/scripts/lib/`, so the run also printed a missing-helper error; the role-source assertions failed for the stated reasons.
- AC4: old `cycle` events are folded into `run.cycle` only and used only as display fallback.
- Displayed counters: I built the event sequence that `core/roles/orchestrator.md` prescribes and ran it through `lib/ui/reducer.js` and `counters()`:

```
first executor running (true: fails 0, runs 1) -> eval fails 0 · exec runs 0
budget exhausted escalation (true: fails 3, runs 3) -> eval fails 2 · exec runs 3
```

- UI design judgment: no UI is configured for this project; no servers started.

### Verdict: REFUTE

The fields, the budget check and the legacy handling hold up. The new counters do not reach the record at the right moments, so the dashboard shows wrong numbers in two normal states.

### Change Requests

1. `core/roles/orchestrator.md:290` — `agent.spawn` is specified without `eval_cycles=` / `executor_runs=`. The `phase.enter Execution` event is emitted with `executor_runs=0` (counters unchanged at that transition), the orchestrator then adds 1 and spawns, and nothing carries the new value. Every run therefore shows `exec runs 0` (`r0`) for the whole first Execution phase while the executor is running. `lib/ui/reducer.js` already folds counters from `agent.spawn` (and `test/reducer.test.js:76` tests it with them), but no role ever sends them. Require both fields on `agent.spawn` (at least for `agent=executor` and `agent=evaluator`), emitted after the increment.

2. `core/roles/orchestrator.md`, the evaluator `FAIL` bullet — after `EVAL_CYCLES` is incremented, no event carries the new value when the check says `EXHAUSTED` (`escalation.raised` has no counters and no resume follows). The dashboard reads `eval fails 2` under a budget escalation for a limit of 3, while the timeline shows three evaluator FAILs and `docs/dashboard.md` says `eval fails` is the number of FAIL verdicts. This is the ticket's own live consumer: reconciling a budget escalation against the displayed counter. Emit the updated counters after the increment and before branching on the exit status (for example a `phase.enter phase=Evaluation` with both fields, or whichever existing event kind the reducer folds counters from; if a new kind is used, the reducer must fold it).

3. Add an assertion (in `test/scripts/check-cycle-budget.test.sh`, next to the other role-source checks) that the role instructs the counters on `agent.spawn` and after the `FAIL` increment, so both gaps cannot return silently.

### Non-blocking notes

- `lib/ui/reducer.js:113-122`: `applyCounters` sits between `toOptions`'s comment and `toOptions`.
- `lib/cli/fleet.js:325`: `padEnd(7)` leaves no separator if the compact counters reach 7 characters; the following column then abuts.
