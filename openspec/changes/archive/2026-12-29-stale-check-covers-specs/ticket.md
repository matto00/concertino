# CON-329: A spec edited after its review can be merged unnoticed

## Description

A spec change that was not reviewed cannot reach the base branch.

**Why:** The stale-review check compares the reviewed commit with the current one, but leaves out the whole planning folder. That includes the change's spec deltas and the binding specs they are copied into. So a spec edited after the final review passes as reviewed. *Read from the code, not reproduced.*

## Acceptance criteria

* A run whose spec delta is edited after the final review is reported as STALE. (Expected to pass today: write this test first.)
* A binding spec that differs from what archiving the reviewed delta produces is reported as STALE.
* Archiving a reviewed change without edits is not STALE.
* Edits to the change's proposal, design, tasks, reports and evidence are still ignored.

**Must not**

* Bring back a re-review of every archived change. Helio's current reports show none from archiving.

**Decide:** none
**Surfaces:** ci-merge

## Notes from the fleet driver (claims to verify, not facts)

- CON-323 changed check-gate-verdicts.sh and added stack checks; the same gap on the stack path belongs in this ticket.
- The planning folder and archive command come from the project's config; do not hard-code `openspec/`. If the check needs the `openspec` binary, decide what happens when it is missing or its version differs: an unclear case must not pass silently, and must not make every ordinary run stale.
- Base merges happen between review and merge: main's own spec changes must not read as this run's unreviewed edits. Cover with a test.
- Archiving happens after the final review, so test the real order of events, using a real past run's commits if possible.
- The archive date in a folder name can differ from the review day.
- Out of scope: CON-359 (submodule moves in the same comparisons).
