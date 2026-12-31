## REMOVED Requirements

### Requirement: Raising sub-agents self-notify the orchestrator via SendMessage before returning (Claude Code only)
**Reason**: The return value already carries the verdict, and the self-notify misdelivered (CON-139).
**Migration**: Nothing; the orchestrator reads the return and the log.

### Requirement: SendMessage self-notify does not block the sub-agent's own return
**Reason**: The self-notify is removed.
**Migration**: None.

### Requirement: `SendMessage` is granted to executor/evaluator/skeptic/auditor on Claude Code only
**Reason**: They have no other use for it.
**Migration**: `concertino sync`.

## MODIFIED Requirements

### Requirement: `ESCALATION`/`ESCALATION-RAISE` is an ordinary verdict value — the "a verdict must always be emitted" rule is unweakened
`ESCALATION`/`ESCALATION-RAISE` SHALL be an ordinary verdict value, never a carve-out. Each role's "a verdict must always be emitted" rule (`evaluator.md`, `skeptic.md`, `auditor.md`) remains unweakened; the report is persisted and the verdict emitted like any other, with no new event kind or field. Separately, the orchestrator SHALL raise the question to the owner as `escalation.raised` tagged `role=<raiser>`.

#### Scenario: An ESCALATION verdict is emitted like any other verdict
- **WHEN** an evaluator raises `Overall: ESCALATION`
- **THEN** it writes and persists a report and emits `verdict=ESCALATION` like any other verdict

#### Scenario: BLOCKER and ESCALATION are distinguished only by verdict value
- **WHEN** one turn returns `BLOCKER` and another `ESCALATION`
- **THEN** their events differ only in the `verdict=` value

#### Scenario: The orchestrator's human-facing relay is additional, not a substitute
- **WHEN** the orchestrator receives such a verdict
- **THEN** it raises its own `escalation.raised` for the owner in addition to the emitted verdict

### Requirement: The orchestrator relays a sub-agent `ESCALATION`/`ESCALATION-RAISE` without deciding it
`core/roles/orchestrator.md` SHALL document that an `ESCALATION` verdict from executor/evaluator/skeptic, or an `ESCALATION-RAISE` verdict from auditor, is raised through the orchestrator's own raise procedure, tagging the event with `role=<raiser>`, and never deciding the substance of the question itself. Adapting it to the form's limits SHALL follow the role's fixed rules.

#### Scenario: A sub-agent ESCALATION reuses the existing raise procedure
- **WHEN** the role's handling of a sub-agent question is read
- **THEN** it refers to the same raise procedure as the orchestrator's own questions and tags the originating role

#### Scenario: The orchestrator never substitutes its own judgment
- **WHEN** the orchestrator receives such a verdict
- **THEN** its documented handling is to put the question to the owner, not to answer it itself

### Requirement: Executor/evaluator are resumed warm after an `ESCALATION`; skeptic/auditor are re-spawned cold carrying the answer forward
The orchestrator SHALL, once a sub-agent `ESCALATION` (or, for the auditor, `ESCALATION-RAISE`) is
settled, resume the raising executor or evaluator warm, and SHALL spawn a skeptic or auditor fresh.
The input SHALL name the escalation id and not the answer, and the raiser SHALL read the answer with
`concertino verify <id>`.

#### Scenario: An escalating executor is resumed warm
- **GIVEN** an executor raised an `ESCALATION` and it is settled
- **WHEN** the orchestrator continues the executor's work
- **THEN** it resumes the same executor agent with the escalation id, rather than spawning a fresh one

#### Scenario: An escalating skeptic is re-spawned cold with the answer
- **GIVEN** a skeptic raised an `ESCALATION` and it is settled
- **WHEN** the orchestrator continues the gate
- **THEN** it spawns a fresh skeptic with the escalation id as an additional input

#### Scenario: An escalating auditor is re-spawned cold with the answer
- **GIVEN** an auditor raised `ESCALATION-RAISE` and it is settled
- **WHEN** the orchestrator continues the merge check
- **THEN** it spawns a fresh auditor with the escalation id, and this does not consume the auditor's
  "one attempt, no retry" circuit-breaker entry
