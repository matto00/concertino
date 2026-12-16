# gate-telemetry Specification

## Purpose
Defines the `gate.result` telemetry event contract emitted by `assert-phase.sh` and `start-servers.sh` — the `duration_ms` and `first_error` fields the dashboard's gate panel depends on, and the guarantee that adding them never changes existing stdout output or lets telemetry fail a delivery run.

## Requirements

### Requirement: gate.result events carry a duration
Every `gate.result` event emitted by `core/scripts/assert-phase.sh` or `core/scripts/start-servers.sh` SHALL include a `duration_ms` field: an integer count of milliseconds, measured with millisecond-resolution timestamps (not derived from whole-second deltas), around the work that specific gate performed (the phase's checks in `assert-phase.sh`; the reuse-check-or-start-and-health-wait sequence for one server in `start-servers.sh`, whether it ends in success or failure).

#### Scenario: Passing phase gate reports its duration
- **WHEN** `assert-phase.sh` runs a phase whose checks all succeed
- **THEN** the emitted `gate.result` event has `status` `"pass"` and a
  `duration_ms` field whose value is a non-negative integer

#### Scenario: Failing phase gate reports its duration
- **WHEN** `assert-phase.sh` runs a phase where at least one check fails
- **THEN** the emitted `gate.result` event has `status` `"fail"` and a
  `duration_ms` field whose value is a non-negative integer

#### Scenario: Server-start gate reports its duration
- **WHEN** `start-servers.sh` starts or reuses a healthy backend or frontend
  server
- **THEN** the emitted `gate.result` event for that server has a
  `duration_ms` field whose value is a non-negative integer

#### Scenario: Failing server-start gate reports its duration
- **WHEN** `start-servers.sh` starts a backend or frontend server that never
  becomes healthy within its configured timeout
- **THEN** the emitted `gate.result` event for that server has `status`
  `"fail"` and a `duration_ms` field whose value is a non-negative integer

#### Scenario: Sub-second gate reports true millisecond resolution
- **WHEN** a gate's checks complete in under one second
- **THEN** the emitted `gate.result` event's `duration_ms` field reflects the
  true elapsed milliseconds rather than always being `0` or another multiple
  of `1000`

### Requirement: Failing gate.result events carry the first error line
When `assert-phase.sh` or `start-servers.sh` emits a `gate.result` event with `status` `"fail"`, the event SHALL include a `first_error` field containing the first failure message recorded for that gate, trimmed at the source to a bounded length so the event stays well under the 4000-byte per-line cap enforced by `emit-event.sh`. That source-side trim to at most 200 characters SHALL NOT split a multi-byte UTF-8 character, regardless of the calling shell's locale — an all-ASCII message longer than 200 characters SHALL still be trimmed to exactly 200 characters, matching this requirement's pre-existing behavior.

#### Scenario: Single check fails
- **WHEN** exactly one check fails during an `assert-phase.sh` phase
- **THEN** the emitted `gate.result` event's `first_error` field equals that
  check's failure message (trimmed to the source-side length bound)

#### Scenario: Multiple checks fail
- **WHEN** more than one check fails during an `assert-phase.sh` phase
- **THEN** the emitted `gate.result` event's `first_error` field equals only
  the *first* failure message encountered, not a concatenation of all of them

#### Scenario: Oversized failure message is trimmed at the source
- **WHEN** an `assert-phase.sh` failure message exceeds the source-side
  length bound
- **THEN** `first_error` is truncated to that bound before being handed to
  `emit-event.sh`, so the rest of the event's fields (`gate`, `status`,
  `duration_ms`, etc.) are never dropped by `emit-event.sh`'s whole-line
  truncation

#### Scenario: Server that never becomes healthy reports a first error
- **WHEN** `start-servers.sh` gives up waiting for a backend or frontend
  server to become healthy and is about to exit non-zero
- **THEN** the emitted `gate.result` event's `first_error` field identifies
  the health URL that was polled and the timeout that elapsed

#### Scenario: An oversized all-ASCII failure message is trimmed to exactly 200 characters
- **WHEN** a gate check fails with a message longer than 200 ASCII characters
- **THEN** the `gate.result` event's `first_error` field is exactly 200 characters long and is
  a prefix of the untrimmed message

#### Scenario: A multi-byte character at the trim boundary is never split
- **WHEN** a gate check fails with a message containing a multi-byte UTF-8 character (e.g. an
  emoji) positioned at or across the 200-character trim boundary
- **THEN** the `gate.result` event's `first_error` field is valid UTF-8 text ending on a whole
  character, never a partial multi-byte sequence, regardless of the environment's locale

### Requirement: Existing stdout and telemetry-safety contracts are preserved
Adding `duration_ms` and `first_error` SHALL NOT change any byte of `assert-phase.sh`'s or `start-servers.sh`'s existing `READY` / `PASS` / `FAIL` stdout or stderr contract, and every `gate.result` emission SHALL remain guarded so that a telemetry failure can never fail the calling script.

#### Scenario: stdout contract unchanged on pass
- **WHEN** `assert-phase.sh` or `start-servers.sh` succeeds
- **THEN** stdout contains exactly the same `PASS <phase>` / `READY
  <label>=<url>` lines, in the same format, as before this change

#### Scenario: stdout contract unchanged on failure
- **WHEN** `assert-phase.sh` fails a phase
- **THEN** stderr's `FAIL <reason>` lines and the process exit code are
  unchanged from before this change

#### Scenario: start-servers.sh failure output unchanged
- **WHEN** `start-servers.sh` gives up waiting for a server to become
  healthy
- **THEN** stderr's `FAIL <label> did not become healthy ...` line and the
  process exit code (`1`) are byte-for-byte unchanged from before this
  change

#### Scenario: telemetry failure never propagates
- **WHEN** `emit-event.sh` itself fails or cannot write (e.g. an unwritable
  run directory)
- **THEN** `assert-phase.sh` and `start-servers.sh` continue to their normal
  exit path (`|| true` on every emit call) rather than failing due to the
  telemetry call

### Requirement: assert-phase.sh and start-servers.sh accept an explicit ticket id

`core/scripts/assert-phase.sh` and `core/scripts/start-servers.sh` SHALL each accept the canonical
ticket id as an explicit, optional trailing positional argument (after every argument that phase or
script already required). When provided, every `gate.result`/`gate.warning` event that invocation
emits SHALL be tagged with that value verbatim. When omitted, each script SHALL fall back to its
existing `${WORKTREE_PATH##*/}` basename inference — this fallback is a documented degradation
path, not the primary mechanism, mirroring the shape `core/scripts/cleanup.sh` already established
for this exact problem (CON-64).

#### Scenario: assert-phase.sh tags telemetry with the explicit ticket id, ignoring basename case

- **WHEN** `assert-phase.sh setup <WORKTREE_PATH> CON-79` is run against a worktree whose basename
  is `con-79` (a lowercase ticket suffix)
- **THEN** the emitted `gate.result` event's `ticket` field is `CON-79`, not `con-79`

#### Scenario: start-servers.sh tags telemetry with the explicit ticket id, ignoring basename case

- **WHEN** `start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> CON-79` is run against a
  worktree whose basename is `con-79`
- **THEN** every `gate.result` event it emits (for backend and/or frontend) has `ticket` field
  `CON-79`, not `con-79`

#### Scenario: omitting the explicit ticket id falls back to basename inference, unchanged

- **WHEN** `assert-phase.sh setup <WORKTREE_PATH>` or
  `start-servers.sh <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT>` is run with no trailing ticket id
  argument, against a worktree whose basename matches the ticket shape
- **THEN** the emitted event's `ticket` field equals that basename, exactly as before this change

#### Scenario: an explicit ticket id run alongside a non-ticket-shaped basename still tags correctly

- **WHEN** `assert-phase.sh setup <WORKTREE_PATH> CON-79` is run against a worktree whose basename
  does not match the ticket shape at all (e.g. `local-llm-harnesses`)
- **THEN** the emitted `gate.result` event's `ticket` field is `CON-79` — the explicit argument
  takes priority over inference regardless of whether inference would have succeeded

### Requirement: existing stdout/stderr/exit-code contracts are unaffected

Adding the explicit trailing ticket-id argument SHALL NOT change any byte of
`assert-phase.sh`'s or `start-servers.sh`'s existing `PASS`/`FAIL`/`READY` stdout or stderr output,
nor their exit codes, whether or not the new argument is supplied.

#### Scenario: stdout is unchanged with the new argument supplied

- **WHEN** `assert-phase.sh setup <WORKTREE_PATH> CON-79` succeeds
- **THEN** stdout is exactly `PASS setup`, identical to the no-argument invocation

#### Scenario: stdout is unchanged without the new argument

- **WHEN** `assert-phase.sh setup <WORKTREE_PATH>` succeeds with no trailing ticket id
- **THEN** stdout is exactly `PASS setup`, identical to before this change

### Requirement: Gate durations are correct at the start of a second
`duration_ms` SHALL equal the elapsed milliseconds between the two clock readings whatever the fraction of the second in which each was taken, including the first 100 ms, and whichever `date` implementation is installed. It SHALL NOT be clamped or otherwise adjusted.

#### Scenario: A gate that starts in the first 100 ms of a second
- **WHEN** `assert-phase.sh` takes its start time at .095 of a second and its end time at .120 of the same second, with a `date` that renders `%3N` without leading zeros
- **THEN** the emitted `gate.result` event has `duration_ms` 25

#### Scenario: A reused server checked in the first 100 ms of a second
- **WHEN** `start-servers.sh` finds a healthy server to reuse, with the same two clock readings and the same `date`
- **THEN** the emitted `gate.result` event for that server has `duration_ms` 25
