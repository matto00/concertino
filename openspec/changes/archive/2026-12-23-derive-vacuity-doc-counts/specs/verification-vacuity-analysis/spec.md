## ADDED Requirements

### Requirement: Instance counts and coverage figures are derived from the entries

Every instance count, probe-failure count and detection-coverage figure in the analysis artifact SHALL be generated from the classified entries themselves. Hand-written prose SHALL NOT restate such a figure. The project's test suite SHALL fail when a generated figure differs from the entries, when an entry is unclassified, or when the check recognises a hand-typed figure in prose.

#### Scenario: Adding an instance updates every dependent figure
- **WHEN** one classified instance entry is added and the figures are regenerated
- **THEN** every dependent total, split and id list reflects it with no other hand edit

#### Scenario: A drifted figure fails the suite
- **WHEN** an instance is reclassified or a generated figure is edited without regenerating
- **THEN** the test suite fails and names the stale block

#### Scenario: An unclassified instance is not silently skipped
- **WHEN** an instance entry lacks its classification
- **THEN** the check fails instead of computing totals without it
