# CON-234: Configured verification gates (lint/test/...) never emit gate.result, so a failing suite is invisible in the dashboard and fleet pane

## Description

Only phase postconditions emit `gate.result` (`core/scripts/assert-phase.sh` and `start-servers.sh`). The project's configured gates in `concertino.config.json` (lint, test, typecheck, ...), which the executor and evaluator run, never log a result.

**Effect:** the dashboard's gate counts and the fleet pane's gate chips show "1/1 ✓" for a run whose test suite is failing. The only evidence is in agent narration and report files.

**Seen in:** building the fleet-pane sandbox. Seeded runs showed only `phase:*` gates.

**Proposed:** route configured gates through a script that runs the command and emits `gate.result` with gate name, status, `duration_ms` and `first_error`. Update the executor and evaluator roles to call it instead of running the commands directly, and add tests under `test/scripts/`.

## Acceptance criteria

1. A configured gate run by the executor or evaluator writes a `gate.result` event with the gate's name, `status` pass or fail, `duration_ms`, and (on fail) `first_error`.
2. The script's exit status is the gate command's exit status, and the command's output still reaches the caller.
3. The rendered executor and evaluator roles (every harness) invoke the script instead of running the configured commands directly.
4. Tests under `test/scripts/` cover pass, fail and the role rendering.

## Constraints from the owner

- No change to permissions, `.claude/settings.json`, or what the agent guard allows or refuses.
- Out of scope: reusing gate evidence across roles (CON-264).
