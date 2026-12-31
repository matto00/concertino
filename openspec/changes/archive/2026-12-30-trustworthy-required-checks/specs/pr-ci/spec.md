## ADDED Requirements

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
