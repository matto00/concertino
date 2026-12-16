# Proposal: a millisecond clock that is right on every `date`

## Why

Four procedure scripts read the time with `date +%s%3N`. On uutils coreutils 0.10.0, the default `date` on the Ubuntu 26.04 GitHub runner, `%3N` strips the leading zeros of the nanosecond field and then takes three digits (uutils/coreutils issue 15697). At .005123456 it prints 512 instead of 005. The output is still 13 digits, so nothing notices.

In the first 100 ms of any second the clock therefore reads up to about 900 ms late. When a gate starts in that window and ends later, `duration_ms` can be negative. That is the test failure that has kept main red since #149, in `start-servers.test.sh` on main and in `assert-phase.test.sh` on PR #150. The same wrong value also goes into every event's `t`, into `escalation_id`, and into the deadlines in `cleanup.sh` and `emit-event.sh`.

## What Changes

- One shared `now_ms` in `core/scripts/lib/now-ms.sh` replaces the four copies. It uses bash's own clock when bash has one (no process at all), then `date +%s%N`, then node.
- `%3N` is no longer used anywhere in scripts, tests or the fleet-driver skill.
- A new test suite reproduces the fault at a fixed instant with a stub `date`, and prints what the host's own `date` gives for that instant, so each CI log records the runner's behaviour.

## Capabilities

### New Capabilities

- `millisecond-clock`: where the procedure scripts get a millisecond timestamp, and what it must be on each `date`.

### Modified Capabilities

- `gate-telemetry`: `duration_ms` is correct when a gate starts in the first 100 ms of a second.

## Impact

`core/scripts/` (`emit-event.sh`, `assert-phase.sh`, `start-servers.sh`, `cleanup.sh`, new `lib/now-ms.sh`, README), their tracked copies in `scripts/concertino/`, `test/scripts/`, `package.json`, `skills/concertino-fleet-driver/SKILL.md`. Consuming repos get it on their next `concertino sync`. No new dependency. Events already recorded with a wrong `t` are not repaired.
