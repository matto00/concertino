## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD: cb7ee69b310cf3c4018efd930d23ac54398d7d3d. Base: 1b968bc (resolved live).

### What I verified (with evidence)

- **Gate, run by me, fresh:** `run-gate.sh --fresh CON-362 test` under `taskset -c 8-10 nice -n 19`: `195 of 195 files passed, 0 failed, 0 not run, in 750.5s`, 3 at a time, 3 alone, exit 0. Log `.concertino/runs/CON-362/gate-logs/test-1798617727823-26892.log`. No call answered REUSED, so no spot check.
- **Files still run:** main's old `&&` chain plus its expanded JS globs gives 191 files; `run.js --list` gives 195. The only differences are `test/runner.test.js` (new) and `stack-review.test.sh` replaced by four `stack-review-*.test.sh`. No other test-like file names exist under `test/`.
- **CI logs, baseline 52699695224 (main) against 52703492180 attempt 1, compared by me:** 6225 shell check lines on each side for Node 16 and for Node 22, none only on one side. Node 22: 5130 tests before, 5150 after; the 20 extra are the cases of `runner.test.js`. Node 16: 120 files before, 121 after. No fail, skipped, todo or cancelled; no `command not found` or `unbound variable`.
- **Node versions really differ per part:** Node 16 parts report cores from `nproc`, Node 22 parts from `os.availableParallelism`. Parts run 95 + 100 = 195 files.
- **Required checks:** `test (16)` / `test (22)` use `if: always()`, `needs` their own version's part job, and pass only on `result == success`. `fail-fast: false`; no `continue-on-error`.
- **Failures are not lost:** probes on scratch roots: closed stdout pipe exits 1; a job killing the runner gives 137; a dangling symlink `*.test.sh` is `FAILED (exit 127)`. Read of `run.js`: the per-job timer and child handle keep the loop alive, so it cannot drain to exit 0 with a result pending.
- **The runner test can fail (R1, scratch copy):** control 20/20; failures no longer setting the exit status: 4 fail; a shard dropping a file: 1 fails; `if: success()`: 1 fails; matrix `[1]`: 1 fails.
- **Split:** each new file is a contiguous slice of the old file (sections in order); shared helpers moved to `lib/stack-review.sh`; only header comments are gone. Check lines equal (above).
- **Gate reuse:** key is the committed tree, command, platform, Node version, `CI`, `NODE_OPTIONS`, `*SHARD*`. Selection comes from arguments only; `TEST_JOBS` and `TEST_TIMEOUT_SEC` cannot remove a file.
- **ALONE:** the two mutation-proof files rewrite `core/scripts`; `watchdog.test.sh` has a written reason and probe. Nothing is left out. No other test file was weakened or had a wait changed (diff touches no other test).
- **Timing:** run attempts 52696306051#2, 52703492180#1 and #2 are each under 8 minutes per check, green, in a row. 52703492180#3 is now complete and green.

AC trace: parallel and core-following with `TEST_JOBS` (`jobCount`, verified under taskset: 3); found by name with reasons for lists (`selectFiles`); failing, crashing, hung, missing files fail and print under the name (runner tests, probes); check names kept and each covers the whole suite (workflow, CI logs); under 12 minutes three times in a row (above, see first note).

### Verdict: CONFIRM

### Non-blocking notes

- **Queue time is a new cost of this shape.** In 52703492180#3 the parts finished at 07:54-07:55, then `test (22)` / `test (16)` waited until 08:02 for a runner: 14m54s from attempt creation to the last check, although execution was under 9 minutes. The aggregator jobs need a second runner slot. The proof's times exclude waiting and say so; the PR text should not promise "a PR waits under 12 minutes".
- The workflow test reads text and would not catch `continue-on-error: true` on a part job, or `|| true` after the result test. Either would make a required check green over a failed part. A `doesNotMatch` for `continue-on-error` would be cheap.
- `gather-escalation-context.test.sh` and `next-report-number.test.sh` still use fixed `/tmp` names, so two suite runs from two worktrees at once can collide. This predates the change.
- GitHub reports no branch protection or ruleset on `main`; "required" rests on concertino's own readiness scripts.
- cb7ee69 is not pushed (PR 198 head is 932f7db); it changes only `openspec/`.
