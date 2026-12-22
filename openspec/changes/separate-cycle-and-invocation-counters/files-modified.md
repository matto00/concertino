- `core/scripts/check-cycle-budget.sh` — new: the execution budget comparison (`EVAL_CYCLES` vs `EXECUTION_CYCLES`), exit 0 OK, 3 EXHAUSTED, 2 UNKNOWN
- `scripts/concertino/check-cycle-budget.sh` — rendered copy
- `core/workflow-state.template.md` — `CYCLE` replaced by `EXECUTOR_RUNS` and `EVAL_CYCLES`; `SKEPTIC_CYCLE` commented
- `core/roles/orchestrator.md` — increments, budget check branches, owner grant, legacy conversion (also on rebuild in Address-Failure), evaluator input, event fields
- `core/roles/evaluator.md` — `EVAL_CYCLES` input, report heading, final-cycle rule
- `core/scripts/gather-escalation-context.sh`, `scripts/concertino/gather-escalation-context.sh` — label "budget counter"
- `core/scripts/next-report-number.sh`, `scripts/concertino/next-report-number.sh` — comment
- `core/scripts/README.md`, `scripts/concertino/README.md` — script table row
- `lib/ui/reducer.js` — `evalCycles`, `executorRuns`; `cycle` kept for old events only
- `lib/ui/format.js` — `counters()` wording
- `lib/ui/screens/drilldown.js`, `lib/ui/screens/fleet/rows.js`, `lib/cli/fleet.js` — show both counters, old `cycle` as before
- `hooks/fleet-pane/ticket.ts`, `hooks/fleet-pane/render.tsx`, `hooks/fleet-pane/lanes.ts`, `types/index.d.ts` — same in the fleet pane
- `docs/dashboard.md` — the two counters
- `package.json` — new test in the chain
- `test/scripts/check-cycle-budget.test.sh`, `test/reducer.test.js`, `test/fleet.test.js`, `test/drilldown.test.js`, `test/cli-fleet.test.js`, `hooks/fleet-pane/ticket.test.ts` — tests

## Pre-fix evidence

`check-cycle-budget.test.sh` run before any source change: `0 passed, 33 failed`, exit 1. The 24 behavioural
assertions fail only because the script is absent (exit 127). The 9 role-source assertions are the meaningful
pre-fix failures: `CYCLE` present in `orchestrator.md`, `evaluator.md` and the template; the budget compared with
`cycle`/`CYCLE`; `EXECUTOR_RUNS`/`EVAL_CYCLES` not declared; no `check-cycle-budget.sh` call; `cycle=` emitted.
