# CON-358: Stack merges: a skipped check in a newer CI run hides an older failure of the same check

## Description

Priority: High. Origin: CON-323 (follow-up). Stack merging stays off in every repo until this is fixed.

`dropSuperseded` in `core/scripts/lib/ci-rollup.cjs` drops every entry of an older workflow run once a newer run of the same workflow, head and event has one entry that is not skipped or neutral. So an older failure disappears although that check never ran again.

Reproduced: older run A failed, B passed; newer run A skipped, B passed.

| `ci.requiredChecks` | Stack path | Single-PR path |
| -- | -- | -- |
| empty | PASS | FAIL |
| only B | PASS | FAIL |
| A and B | does not pass ("required check not reported yet: A") | FAIL |

Single-PR merges are not affected.

## Acceptance Criteria

- A newer run hides an older failed entry only if the same check really ran again in the newer run. The design decides how an older run that was itself cancelled is treated.
- All three rows above fail or do not pass on the stack path. A check that failed and then passed in a newer run still counts as green.
- Tests cover these cases and fail without the fix.
- The rendered copy in `scripts/concertino/lib/` matches core.

## Constraints (from the fleet driver)

- Single-PR results do not change, or change only towards stricter.
- Every unclear case must not pass: an entry without a name or run id, two jobs of one name in a run, an event or workflow that differs, a re-run attempt of the same run, a run still in progress.
- Cancelled older runs need a decision in the design with its reason.
- The shape of a real GitHub rollup is taken from recorded output or docs, not memory.
- Out of scope: turning stack merging on anywhere. No gate is loosened.
- The diff stays within the rollup code, its tests and the docs that describe it.
- The owner allowed agents to change the merge scripts for this ticket (and CON-359). If a tool refuses such an edit, stop and report; do not look for another way.
