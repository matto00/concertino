# ci-check-gate Specification

## Purpose
Make both merge gates pass CI only on positive evidence for the commit being merged, so that a missing, empty or incomplete check list is never read as green.

## Requirements

### Requirement: A CI pass needs positive evidence
`check-pr-mergeable.sh` and `check-merge-readiness.sh` SHALL use one shared implementation to judge the PR's checks. It SHALL pass only when at least one check on the commit being judged has conclusion SUCCESS and none is failed, cancelled or running. A check list that is empty, unparseable, missing from the response, or holds only SKIPPED or NEUTRAL checks SHALL NOT pass, except as stated in "A repo can declare that it has no CI".

#### Scenario: No checks registered yet
- **WHEN** the check list stays empty for the registration limit and the repo has not declared that it has no CI
- **THEN** the gate exits 1 with a message saying that no checks are registered and that this is not a check failure, and naming the `ci.hasChecks` setting

#### Scenario: Checks register during the wait
- **WHEN** the list is empty at first and later holds only successful checks
- **THEN** the gate passes

#### Scenario: Unreadable response
- **WHEN** the response is not JSON or has no check list
- **THEN** the gate exits 1 with a message beginning `could not query PR status via gh`

#### Scenario: Only skipped checks
- **WHEN** every check finished SKIPPED or NEUTRAL
- **THEN** the gate exits 1 and names them

### Requirement: Required checks are present and successful
When `ci.requiredChecks` is set, every listed name SHALL be present with conclusion SUCCESS before the gate passes. When it is not set, a pass SHALL print a note that only reported checks were seen.

#### Scenario: A required check never appears
- **WHEN** every reported check succeeded but a listed name is absent for the registration limit
- **THEN** the gate exits 1 and names the absent check

#### Scenario: A required check was skipped
- **WHEN** a listed check finished SKIPPED
- **THEN** the gate exits 1 and names the check and its conclusion

### Requirement: Running and cancelled checks are named as such
A running check SHALL be reported with its state and SHALL lead to exit 3 with `PENDING` when the overall limit expires. A cancelled check SHALL never count as a pass and SHALL NOT be listed as a failed check.

#### Scenario: A running check
- **WHEN** a check has an empty conclusion and status IN_PROGRESS when the overall limit expires
- **THEN** the gate exits 3 and prints `PENDING` with the check's name and `IN_PROGRESS`

#### Scenario: Fail-fast leg
- **WHEN** one check failed and another was cancelled
- **THEN** the gate exits 1, lists the first as failed and the second separately as cancelled

#### Scenario: Cancelled alone
- **WHEN** a check was cancelled and none failed or is running
- **THEN** the gate exits 1 and says that this is not a test failure

### Requirement: Only the commit being merged is judged
The gate SHALL read the check list and the PR head in one response and SHALL NOT judge a list whose head differs from local HEAD.

#### Scenario: Old green list after the gate's own push
- **WHEN** the gate merged the base and pushed, and the next response still shows the previous commit with all checks successful
- **THEN** the gate does not pass on that response

### Requirement: A repo can declare that it has no CI
`ci.hasChecks: false` SHALL let a check list pass when it is empty or holds only SKIPPED or NEUTRAL checks, with a note that no CI was checked. It SHALL have no effect on a failed, cancelled or running check. The `ci` block SHALL be read from the main checkout's `concertino.config.json`. An invalid block, or a config file that cannot be read or parsed, SHALL make the gate exit 1, and `ci.hasChecks: false` together with required checks SHALL be invalid.

#### Scenario: Declared no CI
- **WHEN** the list is empty and the main checkout sets `ci.hasChecks` to `false`
- **THEN** the gate continues to the mergeable check and prints a note that no CI was checked

#### Scenario: Declared no CI but a check failed
- **WHEN** `ci.hasChecks` is `false` and a check reports FAILURE
- **THEN** the gate exits 1

#### Scenario: Declared no CI with only a skipped bot job
- **WHEN** `ci.hasChecks` is `false` and the only check finished SKIPPED
- **THEN** the gate continues to the mergeable check and prints the same note

#### Scenario: A worktree cannot opt out
- **WHEN** only the worktree's own config file sets `ci.hasChecks` to `false`
- **THEN** the gate treats the repo as having CI

### Requirement: The wait always ends
Time with nothing running and no verdict SHALL be bounded by `CONCERTINO_CI_REGISTER_TIMEOUT_SEC`, and the whole wait by `CONCERTINO_CI_WAIT_TIMEOUT_SEC`. Repeated invocations on a PR that never gets a check SHALL end in exit 1.

#### Scenario: Invalid wait setting
- **WHEN** a timeout or the poll interval is not a usable whole number
- **THEN** the default is used and a note says so

#### Scenario: Repo without CI and without the setting
- **WHEN** no check ever registers
- **THEN** one invocation ends in exit 1 within the registration limit
