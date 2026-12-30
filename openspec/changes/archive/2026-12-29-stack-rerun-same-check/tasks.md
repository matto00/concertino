## 1. Tests first

- [x] 1.1 In `test/ci-rollup.test.js` add the ticket's three rows (stack path fails; single path unchanged), failed-then-passed stays green, and one case for each of D2 to D6 (same name twice, unnamed entry, other workflow or event, re-run attempt, missing `run_attempt`, cancelled older run, running older run, run-level failure and cancel with no check). Use entries shaped like the recorded rollups.
- [x] 1.2 Update the existing tests that state the old behaviour (the 36-pair table rows for a running older run and the `none` older run, and "a run between a failure and a skipped-only run"). Show in the handoff that the new and changed tests fail against the unfixed module.

## 2. Fix

- [x] 2.1 Change `dropSuperseded` per D1 to D6 and update its comment.
- [x] 2.2 Give the run fixtures (including `test/scripts/merge-stack.test.sh`, `check-stack-readiness` fixtures or other stubs of `actions/runs`) a `run_attempt`.
- [x] 2.3 Copy the module to `scripts/concertino/lib/ci-rollup.cjs`, keeping its sync header line.

## 3. Docs

- [x] 3.1 Update `docs/ticket-stacks.md` where it says an older run is ignored, and state the rule and the way out. No README change unless one states the old rule.
