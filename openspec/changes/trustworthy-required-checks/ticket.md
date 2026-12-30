# CON-368: A required check is green only when its tests passed, and never red by chance

## Description

The colour of concertino's required CI checks can be trusted both ways.

**Why:** Three gaps, two found while CON-362 split the test run into parts.

1. The test of the CI workflow would not notice `continue-on-error: true` on a part, or `|| true` on the step that collects the results. Either would turn a required check green over a failure (`read from code`).
2. One case in the test of `check-pr-mergeable.sh` fails at random, 22 of 500 runs on one core (`measured`). It can turn a required check red with nothing wrong.
3. The queue tests leave their folders in the temp folder. On 2026-12-30 there were about 5,800 of them after a day, a third of all files in `/tmp`. It filled up, and a check of a PR failed for that reason (`measured`).

## Done when

- The workflow test fails when a part may continue on error, or when the collecting step ignores a failure. (fails today)
- The `check-pr-mergeable` test passes 500 of 500 runs on one core. (fails today)
- A full test run leaves no new folder in the temp folder, also when a test fails, and a test says so for any test file. (fails today)

## Must not

- Drop or loosen what the random case checks.

## Agent notes (as of b68e2cb, may be stale; not binding)

The random case is M.2 in `test/scripts/check-pr-mergeable.test.sh`: its fake `node` does not read stdin, so the writer can get a broken pipe first. The workflow is `.github/workflows/pr-ci.yml`. The folders come from `project()` in `test/queue-fixture.js` (`concertino-queue-`), which makes them with `mkdtempSync` and never removes them; other tests use the helper `mkTmpDir`. Also seen there: `lane-concertino-ans-`, `con-project-` and `con-outside-`, not traced yet. `tmp-leak-guard.test.sh` exists and does not catch this.
