## 1. Baseline

- [x] 1.1 Record the baseline D9 compares against: the current chain's file list with globs expanded and, from the CI log of the merge-base commit on main, the multiset of shell `ok`/`FAIL` lines (with how many files contributed lines) and the Node 22 batch totals of tests and passes. Durations for D4's hints and D5's time limit come from the same log, attributed by order and marked approximate, or from a run of the file

## 2. Runner

- [x] 2.1 Write `test/run.js` (D1-D5) with `--list`, and set `scripts.test` to it
- [x] 2.2 Add tests for the runner: discovery, left-out and missing entries, job count, failing / crashing / hanging file, output under name, signal handling, `EXIT` traps run on time limit and interrupt (D10)

## 3. Split and isolation

- [x] 3.1 Split `stack-review.test.sh` (D6) and record the check-name comparison
- [x] 3.2 Audit and fix shared state (D7); list any `ALONE` file with its reason

## 4. Docs and proof

- [x] 4.1 A few lines in `CONTRIBUTING.md` and `AGENTS.md`: how tests are found and run, `TEST_JOBS`, `ALONE` (`CONTRIBUTING.md` only: `AGENTS.md` is an untracked, generated file in this repository)
- [x] 4.2 Record the old/new file list comparison
- [ ] 4.3 At least five full parallel runs with no failure; CI times; check and count comparisons (D8, D9). Two local runs and both comparisons done; the CI runs are on the PR branch

## 5. CI shards (D8)

- [x] 5.1 `--shard i/n` in the runner with tests (every file in exactly one shard)
- [x] 5.2 Part jobs and the `test (16)` / `test (22)` aggregate jobs in `pr-ci.yml`, with the workflow test

## Standing Constraints
