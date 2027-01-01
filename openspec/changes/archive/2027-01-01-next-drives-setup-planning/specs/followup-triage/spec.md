## MODIFIED Requirements

### Requirement: A fold-in verdict requires the current run's plan to actually be revised before Execution proceeds
`core/roles/orchestrator.md` SHALL require, when the human selects `fold-in` at either triage call site, that before Execution proceeds (Phase 3 call site) or before Phase 4
cleanup runs (Phase 4 call site): (1) the current change's `ticket.md`
(acceptance criteria extended to state the added scope explicitly — this is
what the evaluator and the final-gate skeptic trace acceptance criteria
from), `proposal.md`, `design.md` (if the added scope needs its own
decisions), and `tasks.md` are extended to cover the added scope;
(2) `openspec validate <CHANGE_NAME> --type change` exits zero; (3) a fresh
design-soundness skeptic gate (`GATE=design`) is run on the revised plan and
the plan passes the design gate (a `CONFIRM`, a carried refusal or the owner's
override), bounded by the same `SKEPTIC_DESIGN_ROUNDS` already
resolved for this run. Only once all three hold does the orchestrator
re-enter (or continue) the Execution/Evaluation loop for the added scope. A
`fold-in` decision recorded via `escalation.answered` with no corresponding
plan revision SHALL NOT be treated as satisfying this requirement — this is
the specific gap CON-30 left open.

#### Scenario: Fold-in at Phase 3 revises the plan before Execution proceeds
- **GIVEN** the human selects `fold-in` for a Phase-3-surfaced suggestion
- **WHEN** the orchestrator proceeds
- **THEN** `ticket.md`/`proposal.md`/`design.md`/`tasks.md` in the current
  change have been extended to cover the added scope, `openspec validate` has
  been re-run clean, and a fresh design review has run and the plan has passed
  the design gate, all before Execution starts on the added scope

#### Scenario: Fold-in at Phase 4 reopens Execution instead of proceeding to cleanup
- **GIVEN** the human selects `fold-in` for the Phase 4 post-cleanup
  observation
- **WHEN** the orchestrator proceeds
- **THEN** it does not run `cleanup.sh --phase4` until the added scope has
  been planned (per the same three-part requirement), executed, evaluated,
  and design/final-gated exactly like the original scope

#### Scenario: A recorded fold-in answer alone does not satisfy the requirement
- **GIVEN** `escalation.answered` has recorded `fold-in` for a suggestion
- **AND** none of `ticket.md`/`proposal.md`/`design.md`/`tasks.md` have been
  edited to cover the added scope
- **THEN** this state does not satisfy the fold-in requirement — the
  orchestrator has not yet done the work this requirement mandates

#### Scenario: Extending tasks.md without extending ticket.md does not satisfy the requirement
- **GIVEN** `tasks.md` has been extended to cover the added scope
- **AND** `ticket.md`'s acceptance criteria were not updated to state that
  added scope
- **THEN** this state does not satisfy the fold-in requirement — an extended
  `tasks.md` with no corresponding `ticket.md` acceptance criteria is
  unverifiable by the evaluator and final-gate skeptic, and reproduces the
  milder form of the gap this requirement exists to close
