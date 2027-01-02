## MODIFIED Requirements

### Requirement: Planning state is resumed from `workflow-state.md` when present, reconstructed from persisted evidence when not, and never silently invented
The Address-Failure entry point SHALL resume from `workflow-state.md`'s
recorded `PHASE` (exactly as an ordinary mid-session resume does) when that
file is present in the restored worktree's change directory: a Delivery or
Cleanup phase is taken up there, and before that the next step comes from
`concertino next`, which has the plan and the reviews done again where the
restored run's new `run.start` voided them. When it is
absent, the entry point SHALL instead reconstruct `ticket.md`/`proposal.md`/
`design.md`/`tasks.md` from `.concertino/runs/<TICKET_ID>/evidence/` (the
durable, main-checkout copies persisted during planning) and resume
from Planning. When evidence is also absent, the entry point SHALL fall back
to an ordinary fresh delivery run for the ticket and SHALL state plainly in
its audit summary that nothing was found to remediate, rather than
proceeding as though a resume occurred.

#### Scenario: workflow-state.md present — resume from its recorded phase
- **GIVEN** the restored worktree contains a `workflow-state.md` with
  `PHASE: Execution`
- **WHEN** the Address-Failure entry point resumes
- **THEN** it takes its next step from `concertino next`, which completes the existing plan and has it reviewed again
  before the executor, rather than drafting a new one

#### Scenario: workflow-state.md absent, evidence present — reconstruct and resume from Planning
- **GIVEN** the restored worktree has no `workflow-state.md`
- **AND** `.concertino/runs/<TICKET_ID>/evidence/` contains a persisted
  `ticket.md`
- **WHEN** the Address-Failure entry point resumes
- **THEN** it reconstructs the planning artifacts from that evidence and
  resumes from Planning

#### Scenario: Neither workflow-state.md nor evidence present — honest fresh start
- **GIVEN** the restored worktree has no `workflow-state.md`
- **AND** `.concertino/runs/<TICKET_ID>/evidence/` is empty or absent
- **WHEN** the Address-Failure entry point resumes
- **THEN** it proceeds as an ordinary fresh delivery run for the ticket
- **AND** its audit summary states plainly that nothing was found to remediate
