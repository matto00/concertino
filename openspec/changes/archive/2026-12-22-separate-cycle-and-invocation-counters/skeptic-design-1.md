## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY ... branch=task/separate-cycle-and-invocation-counters/CON-221`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, both spec deltas and `workflow-state.md`. No TODO/TBD placeholders.
- `openspec validate separate-cycle-and-invocation-counters --type change` reports the change is valid. HEAD is `8cc1f93f9b87b8c23da0837647ff18f30eca7e03`; only the change directory is untracked.
- The premise holds. The budget comparison is prose only (`orchestrator.md:914-916,2145`, `evaluator.md:425`), and `git grep` found no script that compares a counter with `EXECUTION_CYCLES`.
- Decision 2 matches today's behaviour (third FAIL escalates with a limit of 3).
- `.claude/settings.json` allows only `merge-pr.sh` among the concertino scripts, so the new script follows the same pattern as the other scripts and needs no rule. The design changes no permissions or guard behaviour.
- Sync copies all of `core/scripts/` (`lib/cli/emit.js:456-462`), so the new script ships with the roles.
- Consumer list checked against `git grep`: `reducer.js`, `drilldown.js`, `fleet/rows.js`, `cli/fleet.js`, `hooks/fleet-pane/{render.tsx,ticket.ts,lanes.ts}`, `types/index.d.ts`. All are covered by tasks 3.1-3.2.

### Verdict: REFUTE

The direction is sound. Two places leave the budget able to fail open, and both are cheap to fix in the artifacts.

### Change Requests
1. **The orchestrator's handling of the script result is not specified** (design Decision 3, task 2.1, spec delta). The design defines `OK` / `EXHAUSTED` / `UNKNOWN` and their exit codes, but never says what the orchestrator does with them. An implementer could treat any non-`EXHAUSTED` result as "resume the executor", which makes the budget unbounded when a field is missing or malformed. State all of the following in `design.md`:
   - The order on an evaluator FAIL: increment `EVAL_CYCLES`, write `workflow-state.md`, run the script, then branch.
   - `OK` resumes the executor. `EXHAUSTED` escalates.
   - `UNKNOWN`, or any other non-zero exit (including a missing script), never resumes the executor. Recover the value per Decision 4 and re-run once, then escalate or `BLOCKER`.
   - What an owner grant of more rounds does. Today `orchestrator.md:918` says "the owner can grant more rounds" with no mechanism. With an exit-code gate, the script keeps printing `EXHAUSTED` unless the grant raises `EXECUTION_CYCLES` (or whatever mechanism you choose) in the state file.

   Add a spec scenario for "usage unknown: the executor is not resumed on the strength of it".

2. **Legacy resume (Decision 4) resets the budget on the main resume path, and leaves one field undefined.**
   - The Address-Failure entry point runs `setup-worktree.sh` first (`orchestrator.md` step 2, about lines 545-556), which writes a new `run.start`. It then reads the existing `workflow-state.md` (step 3). "Count evaluator FAIL verdicts after the run's last `run.start`" therefore yields 0 for a legacy run that may already have spent its whole budget. Specify a window that survives that extra `run.start`, or another rule that does not silently refresh the budget, and say which you chose and why.
   - Say what `EXECUTOR_RUNS` is set to for a state file that has only `CYCLE` (and whether the old `CYCLE` line is removed). As written, an implementer could seed it from `CYCLE`, from events or with 0.

### Non-blocking notes
- AC3: on origin/main the behavioural cases fail only because the script does not exist. The role-text assertions are the ones that fail for a real reason. Record which assertions fail and why. Also assert that `orchestrator.md` actually invokes `check-cycle-budget.sh`, so the script cannot end up unused while the test stays green.
- Decision 6: a run that crosses the upgrade will have both `cycle` and the new fields in its log. Say that the new fields take precedence in the display.
- `lib/cli/fleet.js:36` `TIMELINE_FIELDS` must include `eval_cycles` and `executor_runs`, or the pane timeline drops them.
- Decision 7 covers `SKEPTIC_CYCLE` and `DEBUG_ATTEMPTS` but not `SKEPTIC_DESIGN_ROUNDS`, which has no persisted counter field. A sentence saying what it is compared with would complete the AC2 audit.
- The gate-report-numbering delta keeps all three existing scenarios; no issue there.
