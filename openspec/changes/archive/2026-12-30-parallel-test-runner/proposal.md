## Why

`npm test` is one `&&` chain of 72 steps in `package.json`. CI takes 28 to 48 minutes since CON-323; before that about 14. The Node tests take about one minute, the rest is shell files run one after another.

## What Changes

- A zero-dependency runner, `test/run.js`, replaces the chain: `scripts.test` becomes `node test/run.js`.
- Test files are found by name under `test/`. Deliberately left-out files are listed with a reason in the runner.
- Files run several at a time; the number follows the cores available to the process and can be set by hand.
- A failing, crashing, hanging or missing file fails the run.
- `test/scripts/stack-review.test.sh` (about 12 minutes alone) is split into several files without dropping a check.
- Shared state that only breaks under parallel runs is fixed in the tests, or the file runs alone with the reason written down.
- Contributor docs describe the new way to add a test file.

## Capabilities

### New Capabilities
- `test-runner`: how `npm test` finds, schedules, times out and reports test files.

### Modified Capabilities

## Impact

`package.json`, `test/` (new runner, split files, isolation fixes), `CONTRIBUTING.md`, `AGENTS.md`, possibly `.github/workflows/pr-ci.yml`. No change to `core/scripts`, `lib/`, or the required check names.
