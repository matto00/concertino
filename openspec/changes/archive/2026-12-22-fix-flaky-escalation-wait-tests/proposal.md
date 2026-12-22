## Why

Main goes red at random: escalation wait tests race `emit-event.sh`'s whole-second clock and its raise-then-discard ordering. A red main blocks every merge.

## What Changes

- Fix the two races at their source in `core/scripts/emit-event.sh` (both are also reachable in real use, not only in tests).
- Make the affected test waits condition-based, and sweep the escalation suites for the same pattern.
- Prove each changed test still fails when the behaviour it waits on is defeated.

## Capabilities

### New Capabilities

### Modified Capabilities
- `escalation-bubble-up`: a `--wait-only` call polls at least once; an answer written after the raise line is visible is not discarded as stale.

## Impact

`core/scripts/emit-event.sh`, escalation tests under `test/`. No change to permissions, `.claude/settings.json`, or the agent guard.
