## Why

The auditor's lock is released only by the auditor's `verdict` event. When that event is missing, `cleanup.sh --phase4` refuses every time, although the run log already records that the auditor returned.

## What Changes

- `cleanup.sh --phase4` reads the run log beside a matching lock. When the log shows the auditor returned after the lock was taken, cleanup removes that lock, says so and why, and goes on to its other checks.
- Everything unclear keeps blocking as today.
- `--force-teardown`, the live-process check and the merge conditions do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `phase4-teardown-safety`: a lock whose auditor has returned no longer blocks teardown.

## Impact

`core/scripts/lib/auditor-lease.sh`, `core/scripts/cleanup.sh`, their rendered copies under `scripts/concertino/`, `test/scripts/cleanup.test.sh`. One clause in `core/roles/orchestrator.md` (the sentence saying cleanup refuses while the lock is held).
