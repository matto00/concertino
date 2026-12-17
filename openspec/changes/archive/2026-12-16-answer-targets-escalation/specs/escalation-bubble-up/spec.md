## MODIFIED Requirements

### Requirement: `emit-event.sh escalation` supports three composable modes
`scripts/concertino/emit-event.sh escalation` SHALL support three modes: `--await` (unchanged — write `escalation.raised`, including its existing one-time stale-`answer.json`-discard check, then block-poll to resolution), `--raise-only` (write `escalation.raised` plus that same one-time discard check — identical to `--await`'s own write step — then return immediately with exit 0 and no polling), and `--wait-only max_wait_sec=<n>` (skip both the write and the discard check — both already ran once, in whichever call raised the escalation — and poll an already-raised escalation identified by `ticket=` for up to `max_wait_sec` seconds). Every existing call site using `--await` directly (an `--inline` run, `cleanup.sh`) SHALL be unaffected by the addition of the other two modes. Once a newer escalation is raised for the same ticket, a blocked `--await` SHALL stop reading `answer.json` and wait for its own file under `answers/` instead.

#### Scenario: `--raise-only` writes and returns without blocking
- **WHEN** `emit-event.sh escalation --raise-only ticket=CON-1 question=... options=a,b` is called
- **THEN** an `escalation.raised` event is appended to `events.jsonl` with the same context-handling behavior `--await` already has, and the call returns exit 0 immediately with no polling

#### Scenario: `--wait-only` resolves an already-raised escalation
- **GIVEN** an `escalation.raised` event already exists for `ticket=CON-1` (e.g. from a prior `--raise-only` call)
- **WHEN** `emit-event.sh escalation --wait-only max_wait_sec=30 ticket=CON-1` is called and a human answers via the dashboard within that window
- **THEN** the call resolves exit 0 with the answer on stdout, and records `escalation.answered`, exactly as `--await` would have from the same `escalation.raised` event

#### Scenario: `--wait-only` returns exit 2 when neither resolved nor timed out
- **GIVEN** an `escalation.raised` event exists for `ticket=CON-1` and its real deadline (`raised_at` + `CONCERTINO_ESCALATION_TIMEOUT_MIN`) has not been reached
- **WHEN** `emit-event.sh escalation --wait-only max_wait_sec=30 ticket=CON-1` is called and no answer is written within those 30 seconds
- **THEN** the call exits 2 (still open — neither resolved nor timed out), records no `escalation.timeout`, and does not discard or remove any file

#### Scenario: `--wait-only` does not discard a dashboard answer written between two calls
- **GIVEN** a first `--wait-only` call for `ticket=CON-1` exits 2 (still open) with no answer present
- **WHEN** a human answers via the dashboard immediately afterward, and a second `--wait-only` call is then made for the same `ticket=CON-1`
- **THEN** the second call resolves exit 0 with that answer — it SHALL NOT treat the answer as stale leftover state from an earlier escalation and discard it

#### Scenario: Existing `--await` call sites are unaffected
- **WHEN** `emit-event.sh escalation --await ...` is called exactly as before this change (e.g. from an `--inline` run or `cleanup.sh`), and no newer escalation is raised while it waits
- **THEN** its write-then-poll-then-resolve behavior, exit codes, `TERM`/`INT` trap, and stdout contract are byte-for-byte unchanged
