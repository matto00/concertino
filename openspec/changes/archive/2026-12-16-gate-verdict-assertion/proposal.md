# Proposal: no PR and no merge without recorded gate verdicts

## Why

Nothing checks that a run's gates ran before a PR is opened. The merge check looks at the last evaluator verdict and the last skeptic verdict of any gate, so a run with no design verdict passes, a design CONFIRM can stand in for the final one, verdicts from an earlier run of the same ticket count, and a verdict with no report counts.

## What Changes

- New script `check-gate-verdicts.sh`: the one assertion. It needs a design-gate skeptic CONFIRM, an evaluator PASS and a final-gate skeptic CONFIRM in the current run, each with a report that exists, the last two for the code being shipped. It names every gate that is missing.
- `assert-phase.sh delivery` (run before PR creation), `check-pr-mergeable.sh` (run on every PR, human merges included) and `check-merge-readiness.sh` (which `merge-pr.sh` runs before every agent merge) all call it. The stale-review comparison moves out of `check-merge-readiness.sh` into it unchanged.
- An owner's `proceed-to-execution` answer clears a refused design gate, the way `proceed-to-delivery` already clears a refused final gate. Recorded runs show owners do this often, and without it those runs could never open a PR.
- Skeptic and evaluator role text: the report file and the verdict event are part of the job at every gate, also when the harness says not to write report files. The orchestrator treats a verdict given only in text as no verdict.

**Behaviour change for consuming repos:** a run that skipped a gate, or whose reviewer recorded no report, is refused at PR creation instead of passing.

## Capabilities

### New Capabilities

- `gate-verdict-assertion`: which recorded verdicts a run needs before a PR and before a merge, what counts as one, and what a human can override.

### Modified Capabilities

- `agent-merge`: readiness condition 3 is the shared assertion.

## Impact

`core/scripts/`, tracked copies in `scripts/concertino/`, role text (`orchestrator`, `skeptic`, `evaluator`, `auditor`, `executor`), docs, tests, `package.json`. Consuming repos get it on their next `concertino sync`. No new dependency, no new setting, no permission change.
