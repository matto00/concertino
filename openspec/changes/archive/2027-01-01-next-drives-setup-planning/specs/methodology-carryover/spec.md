## MODIFIED Requirements

### Requirement: Divergence is detected mechanically, before archiving
`check-constraints-carryover.sh <WORKTREE_PATH> <CHANGE_NAME>` SHALL compare
three sources: the `- [C<n>]` marker ids in `tasks.md`'s
`## Standing Constraints` section, the ids in `workflow-state.md`'s
`CONSTRAINTS`, and the union of every `CONSTRAINT_REVIEWS[].promoted` id
(including `"gate":"planning"` entries). It SHALL exit `0` (`OK`, or
`OK (none)` when all three are empty and `SKEPTIC_VERDICTS_TOTAL` is `0`)
only when all three id sets are identical AND
`len(CONSTRAINT_REVIEWS where gate != "planning")` equals
`SKEPTIC_VERDICTS_TOTAL`; exit `1` (`DIVERGED: ...`) on any set disagreement,
count mismatch, or malformed JSON in a field that is present; exit `2`
(`MISSING <path>`) when either input **file** does not exist at all. A field
absent from an existing `workflow-state.md` (as every pre-this-change and
in-flight run's file is) reads as its empty default (`[]` for
`CONSTRAINTS`/`CONSTRAINT_REVIEWS`, `0` for `SKEPTIC_VERDICTS_TOTAL`) — never
a failure. The orchestrator SHALL invoke this check as an explicit step at
the start of Phase 3 (Delivery), before the change directory is archived and
before the squash — never via `assert-phase.sh`'s `delivery` phase, which
fires after archiving has already moved these files (see design.md Decision
2a). On any non-zero result the orchestrator SHALL treat it as a Phase-3
environmental `BLOCKER`, surfaced to the human, and SHALL NOT proceed to the
squash/archive until resolved. Detection is mechanical; remediation
(re-applying a dropped constraint, or correcting a false `CONSTRAINT_REVIEWS`
record) remains a documented prompt-level obligation, not something the
check itself performs.

#### Scenario: tasks.md gained a constraint marker never carried to CONSTRAINTS
- **WHEN** `tasks.md` contains a `- [C2]` marker with no matching entry in
  `workflow-state.md`'s `CONSTRAINTS`
- **THEN** the check exits `1` (`DIVERGED`) naming the mismatched id, and the
  orchestrator blocks before archiving/squashing

#### Scenario: A skeptic verdict was never reviewed
- **WHEN** three skeptic verdicts have been returned this run
  (`SKEPTIC_VERDICTS_TOTAL == 3`) but only two non-planning
  `CONSTRAINT_REVIEWS` entries were recorded
- **THEN** the check exits `1` (`DIVERGED`) naming the count mismatch

#### Scenario: Either input file is missing entirely
- **WHEN** `workflow-state.md` or `tasks.md` does not exist at the expected
  change-dir path (a hard environmental error — the first writing step after the worktree writes
  `workflow-state.md`)
- **THEN** the check exits `2` with `MISSING <path>` — never `0`

#### Scenario: An existing workflow-state.md simply predates these fields
- **WHEN** `workflow-state.md` exists but has no `CONSTRAINTS`,
  `CONSTRAINT_REVIEWS`, or `SKEPTIC_VERDICTS_TOTAL` line (every run predating
  this change, and this run's own file before it was written with the new
  fields)
- **THEN** the check treats each absent field as its empty default and, with
  no constraint markers in `tasks.md` either, exits `0` (`OK (none)`)

#### Scenario: No constraints agreed yet
- **WHEN** no skeptic verdict has been returned yet this run
  (`SKEPTIC_VERDICTS_TOTAL == 0`) and no constraint markers exist anywhere
- **THEN** the check exits `0` (`OK (none)`)
