## Why

One field, `CYCLE`, is read both as "how many times the executor ran" and as "how much of `EXECUTION_CYCLES` is spent". A run with five executor invocations and no evaluator FAIL reads as two cycles over budget.

## What Changes

- **BREAKING (internal state format)**: `workflow-state.md` drops `CYCLE` and gains `EXECUTOR_RUNS` (every executor spawn or resume; bounded by nothing) and `EVAL_CYCLES` (evaluator FAIL verdicts; the only quantity `EXECUTION_CYCLES` bounds).
- New script `check-cycle-budget.sh` performs the execution budget comparison, so it is testable and is no longer only prose.
- Orchestrator and evaluator role text use the new names; the evaluator receives `EVAL_CYCLES`.
- `phase.enter` / `agent.resume` events carry `eval_cycles=` and `executor_runs=` instead of `cycle=`.
- Dashboard, `concertino fleet` and the fleet pane show the two new counters and keep reading `cycle` from old logs, without treating it as a budget figure.

## Capabilities

### New Capabilities
- `cycle-counters`: the two counters, their consumers, the budget comparison and tolerance of old records.

### Modified Capabilities
- `gate-report-numbering`: its text names `CYCLE` as the run-local number the evaluator states and the budget check reads.

## Impact

`core/workflow-state.template.md`, `core/roles/{orchestrator,evaluator}.md`, `core/scripts/` and their rendered copies in `scripts/concertino/`, `lib/ui/`, `lib/cli/fleet.js`, `hooks/fleet-pane/`, `types/index.d.ts`, tests, `package.json` test chain, docs. No change to `.claude/settings.json`, permissions or the agent guard.
