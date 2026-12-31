## Why

The required CI checks of this repository guard merges, and today their colour can be wrong in both directions: a workflow edit could turn them green over a failed part, one test case turns them red at random, and leftover temp folders filled `/tmp` and failed a check.

## What Changes

- `test/pr-ci.test.js` states the whole expected shape of `.github/workflows/pr-ci.yml`, so that any way of ignoring a failure makes it fail.
- `test (16)` and `test (22)` check out the code and run that test themselves. A failed checkout or a failed run of it turns them red.
- Test files no longer pipe into `grep -q` under `pipefail`.
- The fake `node` judges of case M in `test/scripts/check-pr-mergeable.test.sh` read their input before answering. The checks of the case do not change.
- `test/run.js` gives every test file its own temp folder through `TMPDIR` and removes it however the file ends.
- A test says that no test file leaves a folder behind, and that no file under `test/` writes a folder around `TMPDIR`.
- The two known leaks are fixed at their source (`test/queue-fixture.js`, `test/support/answer-fixture.js`), so a file run alone is clean too.

## Capabilities

### Modified Capabilities

- `pr-ci`: a required check cannot be green over an ignored failure, and the workflow test says so.
- `test-runner`: a run leaves nothing in the temp folder.

## Impact

`.github/workflows/pr-ci.yml`, `test/pr-ci.test.js` (new), `test/run.js`, `test/runner.test.js`, `test/scripts/tmp-leak-guard.test.sh`, `test/scripts/check-pr-mergeable.test.sh`, `test/queue-fixture.js`, `test/support/answer-fixture.js`, the test files with a pipe into `grep -q`, and `CONTRIBUTING.md`. No product code and no shipped script changes. What could now fail that passed before: a required check whose checkout or workflow test fails, any edit of `pr-ci.yml` without the matching edit in the test, a test file whose temp folder cannot be removed, and a test file that names `/tmp` as the place to create a folder.
