## Why

The PR CI matrix runs with GitHub's default `fail-fast: true`. When one Node leg fails, the other is cancelled, and `gh pr checks` shows both as failed. One real failure looks like two, and the second leg's result is lost. This is the part of CON-196 still open; its two flaky assertions were fixed by CON-200 and CON-189.

## What Changes

- Set `strategy.fail-fast: false` on the `test` matrix in `.github/workflows/pr-ci.yml`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-ci`: each matrix leg runs to its own result regardless of the other leg.

## Impact

One workflow file. No change to triggers, permissions, job names or shipped code. A run with a failing leg now lets the other leg finish, at most one extra job of 10 to 12 minutes.
