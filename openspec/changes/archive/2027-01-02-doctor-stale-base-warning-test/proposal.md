## Why

The check that a stale base branch is a warning and not an error is commented out,
because on a machine without `claude` doctor also reports that as an error.

## What Changes

- `test/scripts/doctor-base-branch.test.sh` puts a stub `claude` first on `PATH`
  and runs the disabled check again.

No product code changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Doctor's behaviour does not change, so the change has no spec delta
(`skip_specs`).

## Impact

One test file.
