# emit-write-status Specification

## Purpose
Make `emit-event.sh`'s exit status and output say whether an event was written, and make log readers tolerate an immediate identical repeat of a verdict, so a retry of the observed shape (the same report, within a minute) cannot change a count or a gate answer.

## Requirements

### Requirement: A plain event write reports exactly whether the event was written
`emit-event.sh <kind> k=v ...` (no escalation mode) SHALL exit 0 and print exactly one line `RECORDED kind=<kind> ticket=<TICKET> t=<t>` on stdout when the given event was appended to the run's log, where `t` is that event's own timestamp. When the given event was not appended, it SHALL exit non-zero, print nothing on stdout, and print a reason on stderr. This SHALL hold for: no kind, no resolvable main checkout, a missing or malformed ticket id, a run folder that cannot be created, and a failed append (for example a full disk or an unwritable log).

#### Scenario: A written event confirms itself
- **WHEN** a valid `verdict` is emitted and the append succeeds
- **THEN** the log holds one new line for it, stdout is exactly `RECORDED kind=verdict ticket=<TICKET> t=<t>` with `t` equal to that line's `t`, and the exit status is 0

#### Scenario: An append that fails is reported
- **WHEN** a valid event is emitted while the log cannot be written to (read-only, or a full disk)
- **THEN** no line is added, stdout is empty, stderr names the reason, and the exit status is non-zero

#### Scenario: A ticket that does not end in a digit is reported
- **WHEN** an event is emitted with `ticket=CON-X`
- **THEN** nothing is created or written, stderr names the ticket, and the exit status is non-zero

#### Scenario: Refusals stay refusals
- **WHEN** an event is emitted with an invalid role, a verdict without a legal category, a skeptic verdict without a legal gate, or a malformed head_sha
- **THEN** no line is added, the exit status is non-zero, and no `RECORDED` line is printed

### Requirement: An event over the line cap is not reported as written
When the given event's line exceeds the 4000-byte cap on the plain write path, `emit-event.sh` SHALL still append the existing `truncated:true` marker line, and SHALL exit non-zero with a stderr message saying the event was written without its fields. It SHALL NOT print a `RECORDED` line.

#### Scenario: An oversized verdict
- **WHEN** a verdict is emitted with fields that push its line over 4000 bytes
- **THEN** one `truncated:true` line is appended, stdout is empty, stderr says the fields were dropped, and the exit status is non-zero

### Requirement: Escalation modes keep their stdout and fail their early checks non-zero
`--raise-only`, `--await` and `--wait-only` SHALL keep their stdout contract: empty for `--raise-only`, except that a raise carrying `answer_via=form` prints `ESCALATION <id>`, and the answer for `--await`/`--wait-only`. Once a question has been raised, they SHALL keep their exit codes. When the ticket id is missing or malformed, the main checkout cannot be resolved, or the run folder cannot be created, they SHALL exit non-zero with a reason on stderr instead of exiting 0.

#### Scenario: --await with a malformed ticket
- **WHEN** `emit-event.sh escalation --await ticket=CON-X question=q options=a,b` is run
- **THEN** it exits non-zero at once, prints nothing on stdout, and writes nothing

#### Scenario: --raise-only still prints nothing
- **WHEN** a valid `--raise-only` raise without `answer_via=form` is written
- **THEN** stdout is empty and the exit status is 0, as before this change

### Requirement: Procedure scripts' output is unchanged by the confirmation line
The procedure scripts that emit telemetry (`assert-phase.sh`, `start-servers.sh`, `setup-worktree.sh`, `cleanup.sh`) SHALL keep their stdout byte-identical to before this change. The emitter's confirmation line SHALL NOT appear in their output.

#### Scenario: assert-phase.sh still prints only PASS
- **WHEN** `assert-phase.sh setup` passes and its `gate.result` event is written
- **THEN** its stdout is exactly `PASS setup`, and the log holds the `gate.result` line

#### Scenario: start-servers.sh still prints only READY lines
- **WHEN** `start-servers.sh` reuses a healthy server and its `gate.result` event is written
- **THEN** its stdout holds only its `READY <label>=<url>` lines

#### Scenario: cleanup.sh prints no confirmation
- **WHEN** `cleanup.sh --phase4` completes and its `run.end` event is written
- **THEN** its stdout holds no `RECORDED` line and still ends with `READY cleaned worktree=<path>`

#### Scenario: setup-worktree.sh prints no confirmation
- **WHEN** `setup-worktree.sh` creates a worktree and its `run.start` event is written
- **THEN** its stdout holds no `RECORDED` line, only its `READY` lines

### Requirement: Readers ignore an immediate identical repeat of a verdict
The gate-verdict assertion and the dashboard's verdict rates SHALL treat a `verdict` event as a repeat, and leave it out, when an earlier `verdict` event in the same log meets all of these: every field other than `t`, `session` and the ones the emitter computes itself, `round`, `tree`, `clean` and `dirty`, is identical; it has a non-empty `ref`; no `run.start` lies between the two; and it is at most 60 seconds older. The earlier verdict may be any verdict in that window, not only the one immediately before. A verdict with no `ref`, a verdict with a `run.start` between it and the earlier one, and two verdicts with different refs SHALL never be treated as repeats. The log itself SHALL NOT be modified.

#### Scenario: A retried verdict after an owner's override
- **WHEN** the log holds a final-gate REFUTE, then an `escalation.answered` of `proceed-to-delivery`, then the same REFUTE again 5 seconds after the first
- **THEN** the final gate is judged as cleared by the owner's override, exactly as without the repeat

#### Scenario: A late re-emit of an older review within the window
- **WHEN** the log holds a REFUTE with ref r1, then a CONFIRM with ref r2, then the same REFUTE r1 again within 60 seconds of the first
- **THEN** the latest counted verdict is the CONFIRM r2, because the re-emit is a repeat of the older review

#### Scenario: Two genuine reviews
- **WHEN** two skeptic CONFIRMs share gate and head_sha but name different report files
- **THEN** both count

#### Scenario: Recorded history is unchanged
- **WHEN** the readers run over any recorded log that holds such a repeat
- **THEN** each gate's answer equals its answer over the same log with the repeat removed, and the log file is byte-identical before and after

#### Scenario: A retried refusal through the emitter
- **WHEN** the same `REFUTE` command is emitted twice within 60 seconds, so the two differ only in `t`, `round`, `tree`, `clean` or `dirty`
- **THEN** one refusal is counted and the next review of that gate records round 2

#### Scenario: The same verdict emitted again after tidying the worktree
- **WHEN** a `CONFIRM` recorded as not clean is emitted again, with the same report, within 60 seconds of the first and now measured clean
- **THEN** the second is a repeat and the gate still refuses
