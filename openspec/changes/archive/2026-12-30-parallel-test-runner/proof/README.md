# CON-362 proof (design.md D9)

## Final comparison (merged head 932f7db against main 1b968bc)

Baseline: CI run 52699695224 on main (old chain). New: CI run 52703492180.

- Files: `files-old.txt` is main's old chain with its JS files expanded (120 JS,
  71 shell, 191 files). `files-new.txt` is `node test/run.js --list` (195).
  The only differences: `test/scripts/stack-review.test.sh` is replaced by the
  four `test/scripts/stack-review-*.test.sh` files, and `test/runner.test.js`
  is new.
- `test (22)`: 5130 Node tests pass in both; 6225 shell check lines in both,
  none only on one side (74 shell files, 73 print check lines).
- `test (16)`: 120 test files before, 121 now (the added one is
  `runner.test.js`). Node 16 counts files, not cases.

The sections below were recorded before main was merged, against CI run
52685591022 (commit 1b4cb07), with local runs on Node 22.23.2 restricted to 3
cores (`taskset`, `nice -n 19`) on a machine that was also running other work.

## stack-review split

The sorted `ok`/`FAIL` lines of the old file in the baseline log and of the
four new files together are identical, without any normalisation: 758 and 758
(conditions 155, races 168, landing 220, reservations 215).

## Whole suite (`node compare.js <baseline log> <new log>`)

Output for the local run at commit 963d86f, and the same for the one before it
at c061038:

```
node tests/pass/fail/skipped, old batch: 5081 5081 0 0
node tests/pass/fail/skipped, new per-file sum without runner.test.js: 5081 5081 0 0
shell check lines: old 6225, new 6225
new shell files: 74, of which 73 printed check lines
  no check lines: test/scripts/plugin-mod.test.sh
only in old: 0
only in new: 0
```

The comparison normalises paths under /tmp and /home, hex ids and numbers of
two or more digits. `plugin-mod.test.sh` prints no `ok` lines in either chain.

Node 16 is not installed on the development machine: for it the proof is the
file list and the file count in the CI log (design.md D9).

## Timings

Old chain in CI (job wall time, including checkout and setup):

| run | test (16) | test (22) |
| --- | --- | --- |
| 52676086820 (03f1389) | 28.3 min | 32.4 min |
| 52685591022 (1b4cb07) | 33.6 min | 26.4 min |

New runner, local, 3 files at a time:

| commit | files passed | wall time | sum of per-file times |
| --- | --- | --- | --- |
| c061038 | 194 of 194 | 622 s | 1716 s |
| 963d86f | 194 of 194 | 574 s | 1673 s |
| 6de4cb9 (with `--shard`, run unsharded) | 194 of 194 | 742 s | not summed |

The comparison above gives the same output for the run at 6de4cb9.

### Pre-shard CI run

Run 52690779125 (commit bee13b6, one job per version, 4 files at a time):

| check | job wall time | files passed | runner wall time | sum of per-file times |
| --- | --- | --- | --- | --- |
| test (16) (core count from `nproc`) | 12m40s | 194 of 194 | 751 s | 2917 s |
| test (22) | 12m6s | 194 of 194 | 719 s | 2786 s |

Slowest there, `test (16)` / `test (22)` in seconds: merge-stack 314/288,
stack-review-reservations 308/285, -conditions 285/263, -landing 280/259,
stack-rule 237/221, -races 211/194.

Both are over 12 minutes, so each version now runs as two shards (design.md D8).
Estimated runner wall time per shard, from that run's per-file times at 4 jobs:

| shard | files | test (16) | test (22) |
| --- | --- | --- | --- |
| 1/2 | 94 | 390 s | 369 s |
| 2/2 | 100 | 362 s | 351 s |

### Sharded CI runs

Time from the start of a version's first part to the end of its required check.
All were green. Waiting for a free runner is not included (up to 8 minutes on
the first run, when other work held the runners).

| run | commit | test (16) | test (22) |
| --- | --- | --- | --- |
| 52696306051, attempt 1 | c51c2e6 | 8m11s | 7m17s |
| 52696306051, attempt 2 | c51c2e6 | 7m57s | 7m01s |
| 52703492180, attempt 1 | 932f7db (main merged) | 7m27s | 7m20s |
| 52703492180, attempt 2 | 932f7db (main merged) | 6m35s | 7m01s |

## Runs without a failure

Counted only from commit 3a388cd, after the one failure below:

| where | commit | files passed | wall time |
| --- | --- | --- | --- |
| local, 3 at a time | 3a388cd | 194 of 194 | 922 s |
| local, 3 at a time | 932f7db | 195 of 195 | 877 s |
| CI 52703492180, attempt 1, both versions | 932f7db | 195 of 195 | see above |
| CI 52703492180, attempt 2, both versions | 932f7db | 195 of 195 | see above |

That is six full passes of the suite (each CI attempt runs it once per version).

## Slowest files (local, two runs, seconds)

| file | run 1 | run 2 |
| --- | --- | --- |
| test/scripts/merge-stack.test.sh | 155 | 146 |
| test/scripts/stack-review-reservations.test.sh | 151 | 141 |
| test/scripts/stack-review-conditions.test.sh | 146 | 136 |
| test/scripts/stack-review-landing.test.sh | 136 | 136 |
| test/scripts/stack-rule.test.sh | 130 | 130 |
| test/scripts/stack-review-races.test.sh | 114 | 114 |
| test/scripts/start-servers-freshness.test.sh | 114 | 101 |
| test/scripts/cleanup.test.sh | 61 | 65 |

The time limit per file is 1200 s. The slowest files measured are in the sharded
CI run 52696306051, attempt 1 (commit c51c2e6, 4 files at a time, `test (16)`):
`merge-stack` 359 s and `stack-review-reservations` 352 s. That leaves 3.3x.

## Shared state (design.md D7)

Run alone (`ALONE` in `test/run.js`): `await-sentinel.test.sh` and
`squash-branch.test.sh`, which rewrite real files under `core/scripts` for
their mutation proofs, and `watchdog.test.sh` (below). Nothing is left out.

### The one failure in parallel

The local run at commit 05751f6 (load average about 14, from this run and other
work) had 193 of 194 files pass. `watchdog.test.sh` failed one of its 77 checks,
`same running process: exits after LANE trip on newly-added stale lane`. The
check waits for the `TRIP LANE` text and then expects the process to be gone,
but `watchdog.sh` prints the text before it exits. Probe: the same poll and check
against the unmodified script passes; with 1 s added to the script's `EXIT`
trap (an `rm` shim on `PATH`) the process is still alive at the check and then
exits 1. The test is unchanged; it now runs alone. That removes the load from
other test files, not load from elsewhere on the machine.
