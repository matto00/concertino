## 1. Workflow test

- [ ] 1.1 In `test/runner.test.js`, compare the whole of `pr-ci.yml` (comment and blank lines removed) with the expected text; keep the existing assertions
- [ ] 1.2 Add mutation cases for each bypass named in design D1 and show that each is rejected

## 2. Random case

- [ ] 2.1 Reproduce M.2 failing on one core before the change
- [ ] 2.2 Let the three fake judges of case M read stdin; keep every check as it is
- [ ] 2.3 Run `test/scripts/check-pr-mergeable.test.sh` 500 times on one core; record passes and failures

## 3. Temp folders

- [ ] 3.1 `test/run.js`: per-file `TMPDIR`, removal on every ending, unremovable folder fails the file
- [ ] 3.2 Runner tests for every ending (design D4.1)
- [ ] 3.3 `test/scripts/tmp-leak-guard.test.sh`: static check for folders made around `TMPDIR`, with positive cases (design D4.2)
- [ ] 3.4 Fix the two leaks at source (design D5)
- [ ] 3.5 Measure the full suite with `strace` for folders made directly in `/tmp`; fix what comes from this repository

## 4. Verify

- [ ] 4.1 Full suite passes; no new folder in the temp folder from this run
