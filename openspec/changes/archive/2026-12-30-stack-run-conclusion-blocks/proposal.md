## Why

A workflow run can end as `failure` although every check it shows succeeded, for example when a job never got as far as reporting one. For a stack PR, `dropSuperseded` in `core/scripts/lib/ci-rollup.cjs` counts a completed run's bad end only when the run has no check that ran, so such a run is passed over and the stack can be merged.

## What Changes

- A stack PR's completed workflow run that ended other than success, skipped or neutral now blocks, also when its visible checks passed. A newer run of the same workflow, head and event can clear a `failure`, `timed_out` or `cancelled` end only by running the run's checks again and succeeding, or be waited for while it is not completed.
- A test pins that a newer run with one skipped and one successful check of the same name does not clear an older failure.
- The comments in `check-stack-readiness.sh` and `lib/ci-gate.sh` and the docs describe the rule.

Single-PR merges do not change: they never read the workflow runs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ticket-stack-merge`: a stack PR's workflow run that ended badly blocks the stack; the scenario "A superseded run" is narrowed to match.

## Impact

`core/scripts/lib/ci-rollup.cjs`, comments in `core/scripts/check-stack-readiness.sh` and `core/scripts/lib/ci-gate.sh`, their rendered copies under `scripts/concertino/`, `test/ci-rollup.test.js`, `test/scripts/merge-stack.test.sh`, `docs/ticket-stacks.md`. Stack merging stays off.
