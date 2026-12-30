## Why

On the stack path an older failed check disappears when a newer run of the same workflow skips that check but runs another one. A stack can then merge with a failure that was never re-checked. See ticket.md.

## What Changes

- A failed, cancelled or running entry of a superseded run is left out only when the same check ran again in a newer run of the same workflow, head and event.
- A superseded run that is still not completed counts as running.
- A superseded run that ended badly with no check of its own counts, unless it was cancelled.
- Failed, cancelled and running entries of a run with more than one attempt are never left out.
- Successful, skipped and neutral entries of a superseded run are left out as before, so an older success never covers a newer light run.
- The workflow-run answer must carry `run_attempt`, else the judge refuses.
- The single-PR path does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ticket-stack-merge`: when a newer workflow run may hide an older run's result.

## Impact

`core/scripts/lib/ci-rollup.cjs` and its rendered copy, `test/ci-rollup.test.js` (and the stack shell test if its fixtures need `run_attempt`), `docs/ticket-stacks.md`. No config or interface change. Stack merging stays as configured (off).
