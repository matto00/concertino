# CON-366: Stack merges: a failed CI run whose visible checks all passed is not counted

## Description

A stack does not merge while GitHub calls one of its CI runs failed, even if every check that shows in the list passed.

**Why:** A workflow run can end as `failure` although all its visible checks succeeded, for example when a job never got as far as reporting one. The stack path looks only at the checks, so it would pass over such a run. Found while delivering CON-358; it was so before that change. Nothing is exposed while stack merging is off, so do this before it is switched on.

Priority: Medium. Label: Follow-up. Origin: CON-358 (followup).

## Acceptance Criteria

- A run that concluded as failed, cancelled or timed out blocks the stack unless a newer run of the same workflow really ran and passed.
- A test pins that a newer run with one skipped and one successful check of the same name does not clear an older failure. Today that rule can be broken without a test failing.
- The comments in `check-stack-readiness.sh` and `lib/ci-gate.sh` about superseded runs say what the code does.

## Must not

- Change what single-PR merges accept.

## Constraints from the fleet driver

- CON-358's rule (a failed, cancelled or running check of an older run is ignored only when the same check really ran again in a newer one) stays intact.
- Only the stack path is in scope. Stack merging stays off in every repository.
- Every unclear case must not pass.

**Decide:** none
**Surfaces:** ci-merge
