## Why

Two lanes that start a full test run within seconds of each other both go ahead: each looks for a running suite before either has started one. Two full runs at once have used up a machine's memory.

## What Changes

- A gate can be marked as a full run (`gates[].fullRun: true`). `run-gate.sh` makes such a gate wait until a slot is free before it starts the command.
- `fullRunLimit` (top level of `concertino.config.json`, default 1) sets how many marked runs of one repository go at once on one machine.
- A project that marks no gate behaves as before.
- The rendered gate instructions say to run heavy checks with `nice -n 19` and that a waiting call is neither a pass nor a fail.

## Capabilities

### New Capabilities

- `full-run-limit`: gates marked as full runs wait for a slot shared by every worktree of the repository.

### Modified Capabilities

none

## Impact

`core/scripts/run-gate.sh` (and its tracked copy), `lib/cli/render.js`, `lib/config.js`, `config/concertino.schema.json`, one sentence in `core/roles/auditor.md`, `docs/config-reference.md`, tests. The rendered long-command rule of all five roles gains one sentence. No new dependency beyond `perl`, used only for a marked gate. No change to when a gate passes or fails.
