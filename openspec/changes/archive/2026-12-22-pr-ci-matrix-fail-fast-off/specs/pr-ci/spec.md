## ADDED Requirements

### Requirement: Each matrix leg reports its own result
The workflow's test matrix SHALL set `fail-fast: false`, so that a failing leg
does not cancel the other leg and a `cancelled` check is never produced merely
because a sibling Node version failed.

#### Scenario: One leg fails
- **WHEN** `npm test` fails under one Node version of the matrix
- **THEN** the other version's job runs to completion and reports its own
  `success` or `failure` conclusion
