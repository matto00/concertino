# doctor-exit-status Specification

## Purpose
Defines what the exit status of `concertino doctor` means, so that nothing gates on it for a property it does not report.

## Requirements

### Requirement: Exit status is advisory for artifacts
`concertino doctor` SHALL exit 0 when the only findings are warnings, including missing, drifted or unrendered artifacts, and SHALL exit non-zero when it has an error-level environment prerequisite finding; no other finding changes the status. Its help text SHALL state that exit status 0 says nothing about artifact health.

#### Scenario: Drifted artifacts
- **WHEN** a rendered script is missing, another differs from core and an agent file is absent, with every prerequisite present
- **THEN** doctor names all three and exits 0

#### Scenario: Error-level prerequisite
- **WHEN** `concertino.config.json` is not valid JSON
- **THEN** doctor exits non-zero

#### Scenario: Documented
- **WHEN** a user runs `concertino doctor --help`
- **THEN** the text states that the exit status does not reflect artifact problems
