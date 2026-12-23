## Why

Configured verification gates (lint, test, typecheck, ...) never emit `gate.result`, so the dashboard and fleet pane can show all gates passing while the test suite fails.

## What Changes

- New `core/scripts/run-gate.sh <TICKET_ID> <gate-id>`: runs the configured command of that gate and emits one `gate.result`.
- `concertino sync` writes `scripts/concertino/gates.json`, the id/command list the script reads.
- The `gates` render block (executor and evaluator roles, all harnesses) calls the script instead of listing bare commands.
- Rendered `scripts/concertino/` copy, script README, and tests under `test/scripts/`.

## Capabilities

### New Capabilities

- `configured-gate-telemetry`: configured gates log their result to the run's event log.

### Modified Capabilities

(none)

## Impact

`core/scripts/`, `lib/cli/render.js`, `core/roles/executor.md` and `evaluator.md` (only where the block needs surrounding text), `test/scripts/`, `package.json` test chain. No dashboard change: `lib/ui/reducer.js` already folds `gate.result` by gate name. No permission, settings or agent-guard change.
