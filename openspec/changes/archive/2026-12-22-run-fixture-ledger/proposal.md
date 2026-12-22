## Why

Delivery agents create rows in a consuming project's dev database and nothing
removes or even lists them, so residue accumulates in a database that other
runs share (CON-157).

## What Changes

- New `scripts/concertino/fixtures.sh` (source `core/scripts/fixtures.sh`):
  a per-run ledger of fixtures with `record`, `check` and `teardown`.
- New optional `devData` config block: the project's `delete`, `exists` and
  `probe` commands, and `exempt` categories with reasons.
- `cleanup.sh --phase4` runs the teardown and refuses to remove the worktree
  while it fails.
- Executor, evaluator and skeptic record what they create or modify; the
  orchestrator runs the teardown at Delivery and when a run is halted or
  parked, and reports modified rows.

## Capabilities

### New Capabilities

- `run-fixture-ledger`: recording, removing and reporting the data a delivery
  run creates or changes in a project's dev datastore.

### Modified Capabilities

None.

## Impact

`core/scripts/`, `core/roles/` (executor, evaluator, skeptic, orchestrator),
`lib/cli/render.js`, `lib/config.js`, `config/concertino.schema.json`, docs,
tests, and this repo's rendered copies. A project with no `devData` block and
no recorded fixture sees no behaviour change. No permission rule, settings file
or agent-guard behaviour changes.
