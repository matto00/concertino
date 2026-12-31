## 1. Workflow test

- [x] 1.1 In `test/runner.test.js`, compare the whole of `pr-ci.yml` (comment and blank lines removed) with the expected text; keep the existing assertions
- [x] 1.2 Add mutation cases for each bypass named in design D1 and show that each is rejected

## 2. Random case

- [x] 2.1 Reproduce M.2 failing on one core before the change
- [x] 2.2 Let the three fake judges of case M read stdin; keep every check as it is
- [x] 2.3 Run `test/scripts/check-pr-mergeable.test.sh` 500 times on one core; record passes and failures

## 3. Temp folders

- [x] 3.1 `test/run.js`: per-file `TMPDIR`, removal on every ending, unremovable folder fails the file
- [x] 3.2 Runner tests for every ending (design D4.1)
- [x] 3.3 `test/scripts/tmp-leak-guard.test.sh`: static check for folders made around `TMPDIR`, with positive cases (design D4.2)
- [x] 3.4 Fix the two leaks at source (design D5)
- [x] 3.5 Measure the full suite with `strace` for folders made directly in `/tmp`; fix what comes from this repository

## 5. Owner's additions (design D6, D7)

- [ ] 5.1 Merge `origin/main` into the branch
- [ ] 5.2 Move the workflow-shape test to `test/pr-ci.test.js`; `test-16` and `test-22` run it as design D6 says; correct the comment in `pr-ci.yml` that names `test/runner.test.js`, and say in `CONTRIBUTING.md` that the required checks also run the workflow test
- [ ] 5.3 Mutation cases for the check jobs' own shape
- [ ] 5.4 Remove every pipe into `grep -q` under `test/`, whatever writes it (design D7); list any left with its reason, and list the `core/` ones
- [ ] 5.5 Full suite passes
- [ ] 5.6 Prove on GitHub with a throwaway draft PR; close it, delete its branch, revert the weakened commit on the ticket branch

## 4. Verify

- [x] 4.1 Full suite passes; no new folder in the temp folder from this run
