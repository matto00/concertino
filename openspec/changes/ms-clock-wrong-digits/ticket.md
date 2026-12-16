# CON-283: Flaky test: assert-phase.sh "duration_ms non-negative" fails on CI (main red since #149)

## Description

The assert-phase.sh script test "duration_ms non-negative" fails intermittently on GitHub Actions. On CI, the gate.result event that `assert-phase.sh setup` emits sometimes has a negative `duration_ms`.

Where it has failed:

- concertino main at e011283 (#149), run 47035115043. Main CI has been red since then.
- PR #150, run 47277265927, attempt 1. That PR only changed a SKILL.md file. Attempt 2 passed.

It passes locally: the full `npm test` gave 2441 passed, 0 failed.

The root cause is not confirmed. Find it with a probe before fixing anything: show how the script takes its start and end times and why their difference can come out negative on the runner. If the cause is in assert-phase.sh rather than in the test, fix it there. Do not just loosen the assertion.

## Acceptance Criteria

- The root cause is shown by a probe, and the probe is recorded.
- `duration_ms` can no longer come out negative, or the test no longer depends on whatever makes it negative. The test still asserts a non-negative duration.
- concertino main CI is green.

## Driver scope notes

- Fix every millisecond clock (core/, lib/, hooks/, test/, rendered scripts/concertino/) the same way, ideally through one shared helper that is rendered and copied into worktrees.
- Work with GNU date, uutils date, and BSD date without `%N`. Do not start a slow process on every event when a cheap form exists.
- Check readers of these timestamps for assumptions about their length or value. Events already recorded with wrong values are out of scope.
- A test must fail before the fix, using a stub at a fixed instant, not by chance.
- Show the real output from the GitHub runner in the PR's own CI if possible.
