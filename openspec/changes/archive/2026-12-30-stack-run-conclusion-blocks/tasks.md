## 1. The rule

- [x] 1.1 In `core/scripts/lib/ci-rollup.cjs`, implement design D1 to D5 in `dropSuperseded` and rewrite its comment to match. Do not change the filtering of check entries, `judge`, or anything the single-PR path reaches.

## 2. Tests

- [x] 2.1 `test/ci-rollup.test.js`: newer run with one SKIPPED and one SUCCESS check of one name, both orders, older failure still counts. Assert that the refusal names the job, and have D3 use the same "ran again" helper as the check-entry filter. Show that the test fails with `allRan: didRun` in place of `allRan: n.allRan && didRun`, then restore.
- [x] 2.2 `test/ci-rollup.test.js`: the scenarios of the added requirement, each conclusion of the D1 table with all-green checks, attempts, another workflow and event, a nameless check that ran, and the single-PR path unchanged by a bad run.
- [x] 2.3 Existing assertions stay as they are. If one has to change, say why in the report.
- [x] 2.4 `test/scripts/merge-stack.test.sh`: a run with a green visible check and conclusion `failure` is refused end to end.

## 3. Text

- [x] 3.1 The header comments of `core/scripts/check-stack-readiness.sh` (step 4) and `core/scripts/lib/ci-gate.sh` (stack arguments) say what the code does.
- [x] 3.2 `docs/ticket-stacks.md`, section "When a newer CI run replaces an older one": add the rule for a run's own end and how to get out of a refusal, and correct the bullet "An older run still in progress is waited for. One that ended badly without running any check counts, unless it was cancelled and never re-run" (a newer run must now have succeeded, or be waited for). Also correct the sentence "Our check ignores it when the newer run ran `ci-complete` again" in "Not tested against GitHub".

## 4. Render and gates

- [x] 4.1 Render the tracked copies under `scripts/concertino/` from the worktree (`bin/concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>`) and commit only what this change altered.
- [x] 4.2 Run the project's gates.
