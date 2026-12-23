## ADDED Requirements

### Requirement: A present but non-array protectedPaths refuses the merge
The pre-merge readiness check SHALL treat an `agentMerge.protectedPaths` key that is present but whose value is not an array as protection that was requested and cannot be read. It SHALL refuse with the protected-path exit code (5), SHALL print a `PROTECTED` line naming the offending value, and SHALL NOT print `PASS`. It SHALL do so without needing `lib/config.js`. An absent key or an empty array SHALL remain a no-op. An ordinary failed condition (exit 1) still dominates.

#### Scenario: A string, object, number, boolean or null value refuses
- **WHEN** `agentMerge.protectedPaths` is a string, object, number, boolean or `null` and all other merge conditions hold
- **THEN** the check exits 5, does not print `PASS`, and its `PROTECTED` line contains the offending value

#### Scenario: An absent key or empty array is unchanged
- **WHEN** the key is absent or is `[]`
- **THEN** the check passes as before with no protected-path output

#### Scenario: A consuming repo without lib/config.js still refuses
- **WHEN** the check runs in a repository with no `lib/config.js` and `protectedPaths` is a string
- **THEN** the check exits 5
