## MODIFIED Requirements

### Requirement: `emit-event.sh escalation` supports three composable modes
`scripts/concertino/emit-event.sh escalation` SHALL support three modes: `--await` (write `escalation.raised`, including its one-time stale-`answer.json`-discard check, then block-poll to resolution), `--raise-only` (the same write and discard check, then return exit 0 with no polling), and `--wait-only max_wait_sec=<n>` (skip both, and poll an already-raised escalation identified by `ticket=` for up to `max_wait_sec` seconds). A call site using `--await` (`cleanup.sh`, an older role file) SHALL be unaffected by the other two modes. Once a newer escalation is raised for the same ticket, a blocked `--await` SHALL stop reading `answer.json` and wait for its own file under `answers/` instead.

#### Scenario: `--raise-only` writes and returns without blocking
- **WHEN** `emit-event.sh escalation --raise-only ticket=CON-1 question=... options=a,b` is called
- **THEN** an `escalation.raised` event is appended with the same context handling as `--await`, and the call returns exit 0 with no polling

#### Scenario: `--wait-only` resolves an already-raised escalation
- **GIVEN** an `escalation.raised` event exists for `ticket=CON-1`
- **WHEN** `--wait-only max_wait_sec=30` is called and an answer is written within that window
- **THEN** it exits 0 with the answer on stdout and the log holds one `escalation.answered`

#### Scenario: `--wait-only` returns exit 2 when neither resolved nor timed out
- **GIVEN** an escalation whose real deadline has not been reached
- **WHEN** `--wait-only max_wait_sec=30` is called and no answer is written
- **THEN** it exits 2, records no `escalation.timeout`, and removes no file

#### Scenario: `--wait-only` does not discard a dashboard answer written between two calls
- **GIVEN** a first `--wait-only` call exits 2
- **WHEN** an answer is written and a second call is made
- **THEN** the second call resolves exit 0 with that answer

#### Scenario: Existing `--await` call sites are unaffected
- **WHEN** `--await` is called (for example by `cleanup.sh`) and no newer escalation is raised while it waits
- **THEN** its exit codes, `TERM`/`INT` trap and stdout contract are unchanged

## REMOVED Requirements

### Requirement: A subagent orchestrator bubbles a raised escalation to its parent instead of blocking
**Reason**: Replaced by `verified-answer-flow` (`ESCALATION <id>`, no payload).
**Migration**: `concertino sync`.

### Requirement: A parent presented with `ESCALATION-PENDING` re-propagates unless it is the root
**Reason**: There is no `ESCALATION-PENDING` payload; no orchestrator spawns another.
**Migration**: None.

### Requirement: The root presents immediately and resolves via both channels
**Reason**: The driver asks by form; nothing polls.
**Migration**: `verified-answer-flow`.

### Requirement: The root resumes the bubbled orchestrator with the resolution
**Reason**: The resume is `RESUME <ticket>` and carries no resolution.
**Migration**: `verified-answer-flow`.

### Requirement: An `--inline` run never bubbles
**Reason**: An inline run asks by form in its own session and never uses `--await`.
**Migration**: `verified-answer-flow`.

### Requirement: Sub-agent-originated escalations reuse the existing raise/relay/resolve procedure unchanged
**Reason**: It named `--await` and the bubble.
**Migration**: `subagent-escalation-raise`: a sub-agent's question is raised like the orchestrator's own.

### Requirement: The raise procedure consults TUI liveness before choosing how to resolve
**Reason**: A run no longer waits, so there is nothing to choose.
**Migration**: None; `tui-attached.sh` stays for `cleanup.sh`.

### Requirement: The root's resolution loop re-checks TUI liveness before polling
**Reason**: There is no resolution loop.
**Migration**: None.

### Requirement: `concertino answer` is the authoritative write path for a no-TUI resolution
**Reason**: A run no longer records answers; the form hook writes the event.
**Migration**: `verified-answer-flow`.
