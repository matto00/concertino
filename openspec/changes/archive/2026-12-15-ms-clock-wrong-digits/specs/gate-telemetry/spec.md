## ADDED Requirements

### Requirement: Gate durations are correct at the start of a second
`duration_ms` SHALL equal the elapsed milliseconds between the two clock readings whatever the fraction of the second in which each was taken, including the first 100 ms, and whichever `date` implementation is installed. It SHALL NOT be clamped or otherwise adjusted.

#### Scenario: A gate that starts in the first 100 ms of a second
- **WHEN** `assert-phase.sh` takes its start time at .095 of a second and its end time at .120 of the same second, with a `date` that renders `%3N` without leading zeros
- **THEN** the emitted `gate.result` event has `duration_ms` 25

#### Scenario: A reused server checked in the first 100 ms of a second
- **WHEN** `start-servers.sh` finds a healthy server to reuse, with the same two clock readings and the same `date`
- **THEN** the emitted `gate.result` event for that server has `duration_ms` 25
