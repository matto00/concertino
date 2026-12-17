## Standing Constraints

- [C1] Red first: the raw failing output on baddb9a is committed before the fix.
- [C2] No test result may depend on a sleep being long enough.
- [C3] Every edit of `core/scripts/emit-event.sh` is copied byte for byte to `scripts/concertino/emit-event.sh`.
- [C4] `--wait-only`, `--raise-only` and the "always exits 0" contract of ordinary events keep their behaviour.
- [C5] Empty output of a child process is never read as a negative answer in the closing path.

## 1. Red

- [x] 1.1 Write `test/scripts/escalation-kill-window.test.sh` (Decision 5) with its own bounded waits and add it to the `npm test` chain in `package.json`
- [x] 1.2 Run it on the unchanged script at least 5 times; commit the raw output as `evidence/red.txt`

## 2. Fix

- [x] 2.1 Decision 1: handler before the raise, `AWAIT_PHASE`, `append_raise` for every raise append
- [x] 2.2 Decision 2: `close_unanswered`, used by the handler and by the deadline; a child that dies is never read as "no answer"
- [x] 2.3 Decision 3: ignore signals while the answer is recorded, `--await` only
- [x] 2.4 Correct the comments that described the old order; copy the script to `scripts/concertino/`

## 3. Tests

- [x] 3.1 W5 and W7 to W7.3 wait for a defined point (Decision 5); W7.4 and W7.5 keep killing at once
- [x] 3.2 Second signal to the process group while a child of the handler is held: answer in the log, and answer only stored
- [x] 3.3 Mutations, raw output in `evidence/mutations.txt`: trap after the raise again; flag instead of the `writing` phase; no `trap ''` in the handler; no log check; a log check whose empty output reads as `open`; a single `try_resolve` call without the repeat; no `try_resolve` on a kill; `trap -` again before the answered write. Each must fail a named check; say so plainly if one cannot
- [x] 3.4 At least 50 runs of the waiter suite's W7.4/W7.5 case and of the new suite's held gap under CPU load of at most 3 busy processes; counts in `evidence/load.txt`
- [x] 3.5 Full `npm test`, raw summary in `evidence/full-suite.txt`
