## MODIFIED Requirements

### Requirement: A stale base emits a gate.warning telemetry event
When `assert-phase.sh delivery` prints the stale-base warning described above, it SHALL also emit a
best-effort `gate.warning` event via `emit-event.sh` carrying the ticket, `gate=phase:delivery`, the
behind-count, the base branch and remote names, and the (up to 5) short commit SHAs. This event
SHALL NOT be emitted when the base is current or when the check is skipped for an environmental
reason, and a failure to emit it SHALL NOT affect the gate's exit code or its stdout: the call
ignores the emitter's exit status (`emit-event.sh` exits non-zero when an event is not written) and
discards the emitter's stdout.

#### Scenario: Telemetry emitted alongside a stale-base warning
- **WHEN** `assert-phase.sh delivery` detects the branch's base is 3 commits behind the fetched
  remote and prints the stderr warning
- **THEN** a `gate.warning` event is appended to the run's event log carrying `behind=3` and the
  base/remote/commit details

#### Scenario: No telemetry when the base is current
- **WHEN** `assert-phase.sh delivery` runs and the base is current
- **THEN** no `gate.warning` event is emitted
