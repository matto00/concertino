# CON-362 proof (design.md D9)

Baseline: CI run 52685591022 on main, commit 1b4cb07 (the merge-base), job
`test (22)`. Local runs: `npm test` on Node 22.23.2, restricted to 3 cores
(`taskset`, `nice -n 19`) on a machine that was also running other work.

## Files (`files-old.txt`, `files-new.txt`)

`files-old.txt` is the old chain with its globs expanded (119 JS, 71 shell,
190 files). `files-new.txt` is `node test/run.js --list` (194 files).

- Only in old: `test/scripts/stack-review.test.sh` (split, below).
- Only in new: the four `test/scripts/stack-review-*.test.sh` files and
  `test/runner.test.js`.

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

CI times of the new runner and the rest of the five runs without a failure are
taken from the CI runs of the PR branch; they are not recorded here yet.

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

The time limit per file is 900 s. The slowest file in the old CI logs, other
than the unsplit stack-review (about 11 min), is about 200 s (attributed by
order, so approximate), which leaves more than 4x.

## Shared state (design.md D7)

Run alone (`ALONE` in `test/run.js`): `await-sentinel.test.sh` and
`squash-branch.test.sh`, which rewrite real files under `core/scripts` for
their mutation proofs. Nothing is left out.
