## Why

Shipped scripts pipe text into `grep -q` under `pipefail`. On long text a match is read as no match. One such place decides whether a change to the merge gates needs extra evidence, so it fails open.

## What Changes

- Every `writer | grep -q` in shipped shell scripts is replaced by a form with no writer process that can break.
- Where the writer is a command that can fail, its failure stays visible.
- A new test fails when shipped shell pipes into a quiet `grep`.

## Capabilities

### New Capabilities
- `shell-text-matching`: shipped scripts find a match whatever the length of the text.

### Modified Capabilities

## Impact

`core/scripts/` (assert-phase, setup-worktree, triage-followup, start-servers, stop-servers, squash-branch, lib/worktree-packages, lib/git-child-env.selftest), their tracked rendered copies in `scripts/concertino/`, and tests. No new dependency.
