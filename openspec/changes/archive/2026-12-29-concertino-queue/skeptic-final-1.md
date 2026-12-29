## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: 308b226d60a2484b77b425f2145c6775e4c41406. Diff base 183a72e9eaf5da07370bf50ff699971992eaa6d7 (resolved live).

### What I verified (with evidence)
- Read `lib/queue/file.js`, `lib/queue/state.js`, `lib/cli/queue.js`, the shared-file diffs, the skill diff, `docs/queue.md`, `run-terminal.js` and the reducer's `run.start` handling (a re-run clears the old end status).
- Fresh run of `test/queue-*.test.js test/init-gitignore.test.js` (nice, 3 cores): 78 tests, 78 pass, exit 0. The full `npm test` is the evaluator's run on the same commit (4926 pass, exit 0); I did not repeat it.
- End-to-end probe in a throwaway git repository in the scratch directory:
  - `add`, `set`, `plan`, `next` and the listing order work; empty `--why` and hold reason, a wait loop and `--gate-met` without a gate are refused.
  - Three concurrent `next` calls with two lanes gave two different tickets and one "2 of 2 lanes busy" (exit 3).
  - `run.start`, then `escalation.raised`, then a commit naming two tickets changed states to running, needs you and landed with no queue edit.
  - An unrecognised `STACK-7` run is listed, not a crash.
  - `fleet --json` carries the same entries and states.
  - A truncated `queue.json` gives exit 1 on `queue` and `add`, the file is left as it was, and `fleet --json` gives `queue.error`.
  - A follow-up policy refusal (exit 3) gives `held` "refused at HH:MM: ..."; a later passing check clears the record and claims.
- Naming: ran `namedTickets` over the last 400 subjects of the base; 203 name a ticket, and the one that mentions a CON id but names none is a merge of the base branch (correctly ignored). Driver-condition cases are in `test/queue-state.test.js`.
- Kill-mid-write: covered by the tests in `test/queue-file.test.js`/`queue-cli.test.js`; the write is temp file, fsync, rename under the lock.
- `core/`, `scripts/`, `adapters/` and rendered directories: no file in the diff. No rendered copy of the fleet-driver skill is tracked.
- Added lines: no home paths or personal data (the only address is a test placeholder under `example.invalid`).
- `.concertino/queue.json` and the log are git-ignored here; `doctor` probes both. `lib/`, `docs/`, `skills/` are in the package `files`.
- Base moved by one docs-only commit (06fbb6f), no overlap with this change.

### Acceptance criteria
- Listing with state and reason, `--json` the same: `view` / `renderText` / `cmdShow`; probed.
- States worked out on reading: `evaluate`, `buildContext`, `readMerged`; probed.
- Commands, mandatory reasons: `COMMANDS`, `applyFields`, `entryProblem`; probed.
- Concurrent `next`, 15-minute lapse: lock in `file.js`, `activeClaim`; probed (lapse by tests).
- Killed write, unreadable file: `writeAtomic`, `readQueue`; tests and probe.
- `fleet --json`: `queueOf`; probed.
- Fleet-driver skill uses it: sections 1 and 11. The helio night is for the driver after merge; the PR body must say it is still to be checked.

### Must not
- "Store status in the file", judged: met. No `state` is written (0 occurrences in the probe file). `refused` is stored and does make a read show `held`, so it is the closest case. It is a dated record of one answer from an external check that a read may not run; the reason says when it was seen, `next` evaluates with `refused: null` and asks again, a pass deletes it, and landed, live and claimed all take precedence over it. It does not copy the run or merge lifecycle. The design draft also asks for the entry to stay "with the reason". Accepted consequence: after an unpark, reads show `held` with the old time until a `next` with a free lane.
- "Start a lane, or run a command found in it": met. The only spawns are `git` and the project's own `follow-up-policy.cjs`, without a shell, with an id checked against `ID_RE`. Gate, hold and note text is never executed.
- "Let the queue clear a gate": met. Nothing outside the queue reads it as a gate result; `gate.met` is the queue's own wait.

### Verdict: CONFIRM

### Non-blocking notes
- `design.md` D6 wording is fixed in the worktree but uncommitted; this verdict is for 308b226.
- A run with a terminal `run.end` followed by a new escalation and no `run.start` is not live, so that question does not show in the queue (`concertino fleet` still shows the run). `docs/queue.md` Limits covers the merged case only.
- A refused entry that also has an unmet wait reads `held` with the refusal; the wait is not shown until the next check.
- A base-branch subject that lists ids in parentheses or in the leading position without finishing them (a planning commit) reads as merged. This follows the positional rule in the design.
- `fleet` without `--json` also computes the queue, including a `git log`, and does not render it.
