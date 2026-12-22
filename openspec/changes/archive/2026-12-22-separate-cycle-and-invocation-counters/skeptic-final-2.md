## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed: `8cc1f93f9b87b8c23da0837647ff18f30eca7e03...c0e7910bd75fd7e08c2f700c4146b395257f1e27`

### What I verified (with evidence)

- Spawn-cwd guard: `READY ambient=/home/matt/Development/concertino branch=task/separate-cycle-and-invocation-counters/CON-221`.
- Base resolved live with `resolve-review-base.sh`. Read the diff of the orchestrator role, the workflow-state template, `lib/`, `hooks/`, `types/`, `docs/dashboard.md`, the new script and the round-2 commit.
- Gates, run fresh here under `nice -n 19`: `node --test --test-concurrency=2 test/*.test.js test/widgets/*.test.js` gave 4762 tests, 4762 pass, 0 fail; every `bash test/scripts/*.sh` step of `npm test` exited 0. `openspec validate --strict`: valid. The three changed scripts are identical to their rendered copies.
- Round-1 change requests, traced:
  1. `agent.spawn` for executor and evaluator carries `eval_cycles=` and `executor_runs=`, sent after the increment (`core/roles/orchestrator.md:290-297`).
  2. A `phase.enter` with both counters follows the `FAIL` increment and precedes the budget check (orchestrator `FAIL` bullet, line 969 onward).
  3. Two role-source assertions added. Run against an export of `c75acea`'s `core/`, exactly those two fail (33 passed, 2 failed); both pass at HEAD.
- Displayed counters, simulated through `lib/ui/reducer.js` and `counters()` with the prescribed event sequence:
  `first executor running -> eval fails 0 · exec runs 1`; `budget exhausted -> eval fails 3 · exec runs 3`. Round 1 showed `runs 0` and `fails 2`.
- AC1: `EXECUTOR_RUNS` / `EVAL_CYCLES` in the template; `executor_runs` / `eval_cycles` on events.
- AC2: `check-cycle-budget.sh` reads only `EVAL_CYCLES` and `EXECUTION_CYCLES`; its test, including many executor runs with zero evaluation cycles, passed.
- AC3: established in round 1 (the new test run against base `core/` gave 0 passed, 33 failed; 24 of those only because the script was absent, the role-source assertions for the stated reasons). Not re-run this round.
- AC4: old `cycle` is kept in `run.cycle`, used only as display fallback. No `.concertino/runs` path in the diff.
- Merge constraint: the changed file list matches no `settings`, `guard`, `merge-settings`, `.claude` or `adapters` path. `lib/config.js` defines a permission rule for `merge-pr.sh` only, so the new script adds no permission entry.
- UI design judgment: no UI is configured for this project; no servers started.
- Load during the test run peaked at 2.20; lowest available memory seen 53 GB.

### Verdict: CONFIRM

### Non-blocking notes

- The extra `phase.enter` after a `FAIL` repeats the current phase, so the fleet pane's Activity tab opens a second span with the same heading and the drill-down timeline gets a second `phase →` line. It carries the right counters; cosmetic only.
- This run's own `workflow-state.md` still has `CYCLE: 2` (written by the pre-change orchestrator), so `check-cycle-budget.sh` answers `UNKNOWN` on it. That is the designed legacy path, not a defect.
- `evaluation-2.md` is untracked in the worktree at the time of this review.
- A recursive grep I issued during review was refused by the agent guard (env-file-read rule); I used `git grep`, the route the refusal names.
