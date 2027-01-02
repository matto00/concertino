## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: 583e274a644c4786b317c53abb8930d0c61d0c73, base 46b5d3b630cab276a417c5b4ae6eb5bdab1b12ec (resolved live).

### What I verified (with evidence)

- The Linear issue CON-242 carries the same five "Done when" items and two "Must not" as `ticket.md`.
- Read the full diff outside the tests, both new test files, and `gate-records.cjs` (`plan`, `record`, `spot`).
- Gate `test`: `REUSED`. The log `test-1798864270344-703846.log` shows `npm test`, commit 583e274a, 233 of 233 files passed, exit status 0.
- Spot check, run fresh: `SPOT-CHECK PASS test`. Log `test-1798867270492-2368004.log`: 233 of 233 files passed, 0 failed, 0 not run, exit status 0, 1902.8 s.
- `test/scripts/full-run-limit.test.sh` in a scratch clone of the head: 37 passed, 0 failed.
- The same file against the base `run-gate.sh` (46b5d3b6) in that clone: 11 passed, 26 failed, the overlap and waiting checks among them. The test can fail, and the defect reproduces on the base.

Acceptance criteria:

- Same-moment starts at limit 1 run one after the other: `take_slot` takes `LOCK_EX|LOCK_NB` on the descriptor; test "limit 1: one command runs" and "the second starts after the first ended" (two worktrees).
- Limit set per project: `fullRunLimit` in schema, `lib/config.js` and `renderGatesJson`; tests for limit 2 and for the rendered and validated values.
- A killed run does not block the next: kernel lock, `9>&-` on the gate command; SIGKILL and leftover-process tests.
- A waiting run says what it waits for: the stderr note names ticket, gate, pid and start time; tested.
- Lane instructions: the `gates` block and the auditor's spot check carry `nice -n 19` and the waiting rule; the long-command rule in all five roles excludes the wait from the 30 minutes.
- Must not report a waiting run as passed or failed: no `gate.result` is written before the slot is taken; TERM while waiting records nothing.
- Must not limit CI or hand-started runs: only a marked gate started through `run-gate.sh` takes a slot.

### One intervention during the spot check

The spot check stalled for about 15 minutes in `test/yield-guard-render.test.js`, which this change does not touch. Its `concertino doctor` call runs `npx playwright --version` (`lib/cli/doctor.js:251`), and that process sat on an established connection to port 443 with unsent data. I killed that one process (pid 2317972, a descendant of my own run), after which the suite finished and passed. This is why the run took 1902.8 s. A first command that paired the kill with a parent-id lookup was refused by the guard; I used the route it names, killing only the process itself.

### Verdict: CONFIRM

### Non-blocking notes

- `docs/config-reference.md`, "Not limited": the design D3 case is not there. If `run-gate.sh` alone is killed (SIGKILL, and likewise an untrapped HUP), its command can keep running while the slot reads as free. Worth one sentence, since the ticket asks for what is not covered to be said plainly.
- A project whose `.gitignore` lists `.concertino/` subfolders one by one, not `/.concertino/*`, would see `.concertino/locks/` as untracked after its first marked run. `exposedWorkingState` in `lib/cli/gitignore.js` does not probe `locks/`, so `doctor` would not say so.
- Removing the lock files by hand or by `git clean -x` in the main checkout while a run holds one lets a second run start. The script itself never removes them.
- `test/config.test.js`: a space was lost in the pinned section list.
- Nothing is limited in this repository until the owner's config marks the `test` gate `"fullRun": true` and it is synced.
- Unrelated follow-up candidate: `doctor`'s `npx playwright --version` has no time limit and can reach the network from inside the test suite.
