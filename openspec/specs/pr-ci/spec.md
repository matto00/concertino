# pr-ci Specification

## Purpose
Ensure every pull request against `main` and every push to `main` runs the
test suite via a real GitHub Actions check, across the declared
`engines.node` floor and the version `publish.yml` publishes from, so
`core/scripts/check-merge-readiness.sh`'s "CI green" condition reflects a
genuine result instead of passing vacuously on an empty status-check
rollup.

## Requirements

### Requirement: Test suite runs on pull requests and pushes to main
The system SHALL run a GitHub Actions workflow that executes `npm test` on
every `pull_request` event targeting `main` and on every `push` to `main`,
so that `main`'s branch protection / merge-readiness checks receive a
non-empty status-check rollup instead of the vacuous empty-rollup pass
`core/scripts/check-merge-readiness.sh` previously observed.

#### Scenario: PR opened against main
- **WHEN** a pull request is opened or updated targeting `main`
- **THEN** a GitHub Actions check run is created and reports the result of
  `npm test`

#### Scenario: Push directly to main
- **WHEN** a commit is pushed directly to `main`
- **THEN** a GitHub Actions check run is created and reports the result of
  `npm test`

#### Scenario: Failing suite reports a real failure
- **WHEN** `npm test` fails on a PR branch
- **THEN** the corresponding GitHub check run's conclusion is `failure`, and
  `check-merge-readiness.sh` condition 1 ("CI green") reports FAIL for that
  PR rather than passing on an empty rollup

### Requirement: Declared Node engines range is exercised in CI
The workflow SHALL run the test job across a matrix including at least the
`engines.node` floor declared in `package.json` and the Node version
`publish.yml` uses to publish, so the declared support range is verified
rather than only asserted.

#### Scenario: Floor version is exercised
- **WHEN** the workflow runs on a pull request or push to main
- **THEN** one matrix job runs `npm test` under the Node version matching
  `package.json`'s `engines.node` floor (16)

#### Scenario: Publish version is exercised
- **WHEN** the workflow runs on a pull request or push to main
- **THEN** one matrix job runs `npm test` under the same Node version
  `publish.yml` uses (22)

### Requirement: Each matrix leg reports its own result
The workflow's test matrix SHALL set `fail-fast: false`, so that a failing leg
does not cancel the other leg and a `cancelled` check is never produced merely
because a sibling Node version failed.

#### Scenario: One leg fails
- **WHEN** `npm test` fails under one Node version of the matrix
- **THEN** the other version's job runs to completion and reports its own
  `success` or `failure` conclusion

### Requirement: A required check cannot be green over an ignored failure
No job or step of the pull request workflow SHALL be allowed to continue on error or to ignore a failing command, and the step behind a required check SHALL succeed only when all parts of its version succeeded. A test SHALL fail when the workflow differs from the expected text, comment and blank lines aside.

#### Scenario: A part may continue on error
- **WHEN** `continue-on-error: true` is added to a part job or one of its steps
- **THEN** the workflow test fails, and `test (16)` and `test (22)` are not successful

#### Scenario: The workflow test did not run
- **WHEN** the step of a required check that runs the workflow test fails, is skipped or never runs
- **THEN** that required check is not successful

#### Scenario: The collecting step ignores a failure
- **WHEN** the collecting command is followed by `|| true`, by another command, or runs under a shell that does not stop on failure
- **THEN** the workflow test fails
