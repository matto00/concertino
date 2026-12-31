# escalation-bubble-up Specification

## Purpose
Defines how a raised escalation reaches the root's live chat channel immediately and, when raised by a `concertino-orchestrator` subagent, bubbles up (via `--raise-only`/`ESCALATION-PENDING`/`SendMessage` resume) to the true root of the spawn tree instead of only surfacing after the subagent's whole turn returns.

## Requirements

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

### Requirement: A signal killing a `--wait-only` call never records a terminal timeout on its own
`--wait-only` SHALL NOT install a kill-signal (`TERM`/`INT`) trap that writes `escalation.timeout`. A `--wait-only` process that receives `TERM`/`INT` SHALL simply terminate with no event written, leaving `answer.json` and the escalation's logged state exactly as they were immediately before that poll attempt began. Only the escalation's real deadline being reached (this requirement's sibling exit-code-1 behavior) SHALL ever record a terminal `escalation.timeout` for a `--wait-only`-driven wait.

#### Scenario: A killed `--wait-only` call leaves the escalation open
- **GIVEN** a `--wait-only` call is polling an escalation whose real deadline has not been reached
- **WHEN** the process receives `TERM` or `INT` (e.g. a harness restart or session eviction)
- **THEN** the process exits without writing `escalation.timeout` or any other event, and the escalation remains open exactly as it was before that call

#### Scenario: A subsequent `--wait-only` call resumes normally after a kill
- **GIVEN** a prior `--wait-only` call for the same ticket was killed mid-poll per the scenario above
- **WHEN** a new `--wait-only` call is made for the same still-open escalation
- **THEN** it polls and resolves normally (per this capability's other `--wait-only` requirements), exactly as if the killed call had never happened

#### Scenario: `--await`'s own kill-signal behavior is unchanged
- **WHEN** an `--await` call (not `--wait-only`) is killed with `TERM`/`INT` while polling
- **THEN** its existing `on_kill` trap still writes `escalation.timeout` exactly as before this change — this requirement applies only to `--wait-only`, never to `--await`

### Requirement: `--wait-only`'s real deadline is anchored to the persisted raise time, distinct from its own per-call budget
`--wait-only` SHALL compute the escalation's real resolution deadline as the `escalation.raised` event's own timestamp plus `CONCERTINO_ESCALATION_TIMEOUT_MIN`, read fresh from `events.jsonl` on each invocation, never from its own process start time — this is what governs exit code 1 (timed out). This SHALL be distinct from, and outlive, any single call's own `max_wait_sec` budget (which governs exit code 2 — not yet resolved, still open, try again), so the escalation's real deadline is correct regardless of how many separate `--wait-only` calls are made, or how much wall-clock time elapses between them.

#### Scenario: The real deadline survives being split across multiple short calls
- **GIVEN** an escalation was raised at time T with a 10-minute timeout
- **WHEN** the root makes several separate `--wait-only max_wait_sec=30` calls over the following minutes, each individually exiting 2, none of which individually runs for 10 minutes
- **THEN** the escalation is still correctly reported as timed out (exit 1, `escalation.timeout` recorded) once real wall-clock time reaches T + 10 minutes, and not before

### Requirement: A `--wait-only` call polls at least once
`--wait-only` SHALL check for an answer at least once before it returns exit 2, whatever its `max_wait_sec` and wherever the call starts relative to a clock second.

#### Scenario: An answer already on disk is not missed
- **GIVEN** an open escalation whose answer is already written
- **WHEN** `--wait-only max_wait_sec=1` is called and a second boundary passes before its first poll
- **THEN** the call resolves exit 0 with that answer

### Requirement: An answer written after the raise line is visible is never discarded
The one-time stale-`answer.json` removal of a raising call (`--await`, `--raise-only`) SHALL happen immediately before the append of that call's `escalation.raised` line, after the line has been built. If the append fails the file SHALL be restored. The call SHALL NOT delete an `answer.json` written after that line is visible. A removed stale answer SHALL still be recorded as `escalation.answer_discarded`.

#### Scenario: An immediate answer resolves the wait
- **WHEN** an answer is written as soon as the `escalation.raised` line can be read
- **THEN** `--await` resolves exit 0 with that answer and records no `escalation.answer_discarded`

#### Scenario: A stale answer is still discarded
- **GIVEN** an `answer.json` left from before the raise
- **WHEN** a new escalation is raised for the ticket
- **THEN** it is removed, `escalation.answer_discarded` is recorded after the raise line, and it does not resolve the new escalation

#### Scenario: An answer written while the raise is still being built is stale
- **GIVEN** a raise whose line takes a long time to build (a large or slow-to-persist context)
- **WHEN** an `answer.json` is written before the `escalation.raised` line is appended
- **THEN** it is discarded and recorded, and does not resolve the new escalation
