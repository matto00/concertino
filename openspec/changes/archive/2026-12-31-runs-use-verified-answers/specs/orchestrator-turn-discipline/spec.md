## REMOVED Requirements

### Requirement: Any post-cleanup suggestion is raised through escalation, never bare chat
**Reason**: After cleanup there is no state to resume from, and `--await` is gone.
**Migration**: "A leftover suggestion is raised before cleanup" below.

### Requirement: The orchestrator ends its turn once Phase 4 and any follow-up escalation are settled
**Reason**: The final text is one pointer line.
**Migration**: "The run ends with one line" below.

### Requirement: A single, narrow exception permits ending a turn to bubble a pending escalation
**Reason**: There is no bubble payload or `SendMessage` of a resolution.
**Migration**: "Returning a pointer is the one early return" below.

## MODIFIED Requirements

### Requirement: A closed enumeration of legitimate turn-ending conditions is stated beside the corrected contradiction, contrasted against an explicit waiting anti-pattern
`core/roles/orchestrator.md` SHALL state, beside the "waiting is free" text in "Harness resume model", a closed list of the only conditions under which the orchestrator may end its turn: (1) the run is genuinely finished (`DONE <pr>`); (2) a decision is needed (`ESCALATION <id>`), raised in the log with a stated question and recommendation; (3) the run cannot go on (`BLOCKED <reason>`). Each only with no spawned child outstanding and the state persisted. Beside the list it SHALL name ending a turn merely to report that a sub-agent is in progress as an anti-pattern that is none of the three.

#### Scenario: The enumeration and anti-pattern read as one contrast, next to the corrected text
- **WHEN** a reader reaches the "waiting is free" passage
- **THEN** the same passage states the three conditions and names the waiting anti-pattern beside them

#### Scenario: A status-report-only turn end is identifiable as the anti-pattern
- **WHEN** a reader considers ending a turn with only a status update
- **THEN** the role states this is never legitimate, and that the orchestrator must consume the call's return value or poll the sub-agent's artifact

## ADDED Requirements

### Requirement: A leftover suggestion is raised before cleanup
The role SHALL raise any leftover suggestion through the triage sub-procedure, as a stamped question, before `cleanup.sh` runs, at most once per run. A `fold-in` answer SHALL reopen Execution.

#### Scenario: A suggestion after the merge
- **WHEN** the orchestrator has a follow-up suggestion in Phase 4
- **THEN** it raises and settles it before cleanup removes the worktree

### Requirement: The run ends with one line
Once Phase 4 is complete the orchestrator SHALL log what the driver needs, end with `DONE <pr>` and do nothing more.

#### Scenario: Completion
- **WHEN** Phase 4 is complete
- **THEN** the final text is `DONE <pr>`

### Requirement: Returning a pointer is the one early return
The role SHALL allow ending a turn with artifacts incomplete only to return `ESCALATION <id>`, `DONE <pr>` or `BLOCKED <reason>`, with no spawned child outstanding and the state persisted.

#### Scenario: A child is outstanding
- **WHEN** a spawned agent has not returned
- **THEN** the orchestrator does not end its turn
