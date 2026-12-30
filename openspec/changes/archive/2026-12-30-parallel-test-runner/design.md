## Context

`scripts.test` is `node --test <two globs> && bash <71 files>`. All 71 `test/scripts/*.test.sh` files are in the chain. There is no `.husky/`, so the gate-chain classification does not apply. CI runs `npm test` in a `test (16)` / `test (22)` matrix on 4-core runners. About 33 minutes of work: 4 jobs give about 9 minutes only if the split is even and the machine really has 4 cores' worth of work to give.

## Goals / Non-Goals

**Goals:** under 12 minutes in CI with the same tests; a runner small enough to read in one sitting.

**Non-Goals:** speeding up individual tests; a test framework; watch mode; filtering by environment variable; any change under `core/scripts` or `lib/`.

## Decisions

**D1. One runner, `test/run.js`, one job per file.** Zero dependencies, Node 16 APIs only. A `.test.js` job is `node --test <file>`, a `.test.sh` job is `bash <file>`. Per-file JS jobs (not one `node --test` batch) keep the total process count under the runner's control and give every file its own output and time limit. The proof that no case is lost is in D9.

**D2. Discovery.** Recursive walk of `test/` for `*.test.js` and `*.test.sh`. `LEFT_OUT` (path -> reason) and `ALONE` (path -> reason) are maps in the runner; an entry naming a missing file fails the run. `hooks/fleet-pane/*.test.ts` is outside `test/` and runs only under `claude plugin test`, as today; say so in the runner. File selection is only by command-line arguments, never an environment variable: `run-gate.sh` reuses a stored pass keyed on the committed tree and command, so an env filter could turn a partial run into a reused full pass.

**D3. Job count.** `TEST_JOBS` if set (positive integer, otherwise fail). Else `n = min(cores, 4)`, where cores is `os.availableParallelism()` when it exists, else the output of `nproc` (both honour `taskset`), else `os.cpus().length`; and outside CI (`CI` unset) if `n >= os.cpus().length` then `n - 1`; at least 1.

**D4. Order.** Longest first, from a short hint list in the runner naming only the slow files. A missing or stale hint changes order only.

**D5. Failure handling.** Each job is spawned `detached` with stdout and stderr to one private file, so a left-behind background process cannot hold a pipe open. A job is always stopped the same way, so that the tests' `EXIT` traps run (they restore files, stop servers and remove scratch directories): SIGTERM to the job's process group, a grace period of 15 seconds, then SIGKILL to the group. This applies to a time limit, to SIGINT, SIGTERM or SIGHUP on the runner (a terminal Ctrl-C does not reach detached jobs, so the runner forwards it), and to processes left in the group after a file has ended normally. On a signal the runner starts no new job and waits until its jobs have ended before it exits non-zero. It sets `process.exitCode` instead of calling `process.exit()`, so piped output is not cut off. Two runs of the suite in one worktree at the same time are not supported, as today (`ALONE` protects one runner only). The output is printed as one block under the file's name when the file ends; the summary repeats names, reasons and durations of failed files. `ALONE` files run after the pool has drained, one at a time. The time limit per file is chosen from measured CI and loaded-machine times with at least 3x room over the slowest file, overridable with `TEST_TIMEOUT_SEC`.

**D6. Splitting `stack-review.test.sh`.** Move its shared setup into `test/scripts/lib/` and cut the cases into files of a few minutes each along existing sections. Cases that depend on state from earlier cases stay together. Proof: the multiset of check names (`ok`/`FAIL` lines, temp paths normalised) before equals the union after. Split another file only if the measurements require it.

**D7. Shared state.** Audit every file for writes to the checkout, fixed `/tmp` names, fixed ports, `HOME`, global git config, the real `.concertino/`, and process matching by name. Known: `squash-branch.test.sh` and `await-sentinel.test.sh` rewrite real files under `core/scripts` for their mutation proofs and restore them from `EXIT` traps; other files read those scripts. Both go in `ALONE` unless a change to work on a copy keeps the recorded proof exactly as strong (`await-sentinel.test.sh` states why it mutates the real file). A timing test that fails under load is not given a shorter or looser wait: it goes to `ALONE` with the reason, unless its shared state can be fixed.

**D8. CI shape (decided after measuring).** One job per version at 4 jobs took 12m40s (`test (16)`) and 12m6s (`test (22)`) with all 194 files passing (run 52690779125): the files pack well (751 s of 2917 file-seconds) but each runs about twice as slowly as with 3 jobs locally. The slow files are CPU-bound (`merge-stack`: 133 s wall, 79 s user plus 52 s system), so a higher `TEST_JOBS` cannot help on 4 virtual cores and was not tried. So each version is split in two:
- The runner takes `--shard i/n` (an argument, not an environment variable, see D2). The split is deterministic: files by hint weight, each to the lightest shard so far, `ALONE` files included and still run alone within their shard. Every file is in exactly one shard; an invalid value or an empty shard fails.
- The workflow has one part job per version with a matrix over the shards (`fail-fast: false`), and one job per version named exactly `test (16)` / `test (22)` that `needs` its own version's part job only, runs with `if: always()`, and succeeds only when that result is `success`. A failed, cancelled or skipped part therefore fails the required check, and one version's failure does not fail the other's check.
- A runner test reads `pr-ci.yml` and checks that the shard matrix matches the `n` passed to `--shard`, so a part cannot silently drop out.

**D9. Proof.** The baseline is the CI log of a successful run of the merge-base commit on main; it is compared with the branch's CI log. State how many files contributed `ok`/`FAIL` lines, so a silent file is visible.
- Files: the old chain (with its globs expanded) against the runner's `--list`.
- Shell checks: the multiset of `ok`/`FAIL` lines over all shell files, temp paths and other run-specific values normalised, compared as a whole, plus per part for `stack-review`. Per-file attribution in the old log is by order only, so it is not relied on.
- Node 22: the baseline's one batch total of tests and passes against the sum over the per-file runs.
- Node 16: `node --test` there counts files, not cases, so the proof is the file list and the file count only.

At least five full parallel runs with no failure before the final review.

**D10. Runner tests.** `test/runner.test.js` writes fixture test files into a scratch directory and points the runner at it with a `--root <dir>` argument, passing `TEST_JOBS` explicitly; no fixture named `*.test.*` is committed. It shows that a timed-out job's and an interrupted job's `EXIT` trap ran.

## Risks / Trade-offs

- [Timing tests turn flaky under parallel load] -> five or more full runs; `ALONE` with a written reason.
- [Parallel speed-up below 4x on shared runners] -> D8 steps.
- [Runner stopped with SIGKILL leaves detached jobs] -> accepted; SIGINT and SIGTERM are forwarded.
- [Other lanes add lines to the chain while this is open] -> keep `node test/run.js`; their files are found by name.
