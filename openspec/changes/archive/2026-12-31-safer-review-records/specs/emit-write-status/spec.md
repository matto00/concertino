## MODIFIED Requirements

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
