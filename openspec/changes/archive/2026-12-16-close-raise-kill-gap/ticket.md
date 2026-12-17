# CON-309: Main CI red at random: a wait killed right after raising loses its timeout event

## Description

`emit-event.sh escalation --await` writes the question to the log and only then installs the handler that records a kill. If it is killed in between, the log keeps an open question with no `escalation.timeout` event.

The gap is old, but CON-216 made it longer. Its test W7.5 now fails at random, so CI on main and on every pull request can go red.

## Acceptance criteria

1. A kill at any moment after the question is in the log records exactly one `escalation.timeout` for that question.
2. A kill before the question is in the log records nothing. No timeout appears for a question that was never raised.
3. An answer that was already recorded is never followed by a timeout event.
4. A test holds the gap open on purpose, and fails on today's main every time. It does not rely on a sleep being long enough.
5. W7.5 in `test/scripts/escalation-waiter-target.test.sh` passes reliably without a longer sleep.

## Agent notes

- CI run 49941976973 on baddb9a: test (16) failed on W7.5; test (22) was cancelled.
- Measured by the CON-216 lane, kill sent at once: the event was lost in 7 of 50 runs on the old script and 50 of 50 on the new one. After 50 ms: 0 of 25 on both.
- Code: `core/scripts/emit-event.sh` (`write_line`, the `--await` branch and its TERM/INT trap).
- CON-215 changes the same script and waits for this ticket.
