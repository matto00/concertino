## MODIFIED Requirements

### Requirement: check-merge-readiness.sh deterministically evaluates the four machine-verifiable merge conditions
`scripts/concertino/check-merge-readiness.sh <WORKTREE_PATH> <BRANCH> <TICKET_ID>` SHALL first check that the PR head contains the current base as defined by the `merge-base-containment` capability, and then check, in the same invocation: (1) CI is green for the PR on `BRANCH` as defined by the `ci-check-gate` capability, so that an empty check list is never green unless the repo declares that it has no CI, and a running check is a distinct non-pass rather than collapsed with an actual failure; (2) the PR's `mergeStateStatus` is `CLEAN`, with a `BLOCKED` status whose `reviewDecision` is `REVIEW_REQUIRED` reported as a specific "branch protection requires human review" reason distinct from any other non-mergeable reason; (3) the run's recorded gate verdicts pass the `gate-verdict-assertion` capability for the PR head: a design-gate skeptic `CONFIRM` (or a carried design `REFUTE`, see `small-plan-fixes`), an evaluator `PASS` that records every carried plan fix as checked, and a final-gate skeptic `CONFIRM` in the current run, judged by the shared `check-gate-verdicts.sh`; and (4) no path in the branch's diff against the review base matches any glob configured in `agentMerge.protectedPaths`, that list being read from the main checkout's configuration and never from a caller-supplied argument. It SHALL print `PASS` and exit 0 only when all four hold, and `FAIL <reason>` (one line per failed condition, to stderr) with a non-zero exit otherwise, following the same stdout/stderr contract as `assert-phase.sh`. A refusal caused by condition (4) SHALL use an exit code distinct from an ordinary condition failure and from the stale-reviewed-SHA outcome, and condition (4) SHALL be a complete no-op when `protectedPaths` is empty or unset.

#### Scenario: All three conditions pass
- **WHEN** all four machine-verifiable conditions hold: the PR's CI is green per `ci-check-gate`, `mergeStateStatus` is `CLEAN`, the run's gate verdicts pass `gate-verdict-assertion`, and no diff path matches a configured protected glob
- **THEN** `check-merge-readiness.sh` prints `PASS` and exits 0

#### Scenario: A pending CI check is not treated as a pass
- **WHEN** at least one required check has no `conclusion` yet (still running)
- **THEN** `check-merge-readiness.sh` fails with a reason identifying that check as pending, distinct from a failed-check reason

#### Scenario: A failed CI check is reported distinctly from a pending one
- **WHEN** at least one required check's conclusion is `FAILURE` or equivalent
- **THEN** `check-merge-readiness.sh` fails with a reason identifying that check as failed, not as pending

#### Scenario: Branch protection requiring review is identified specifically
- **WHEN** the PR's `mergeStateStatus` is `BLOCKED` and `reviewDecision` is `REVIEW_REQUIRED`
- **THEN** `check-merge-readiness.sh` fails with a reason that names branch-protection/review-required specifically, not a generic "not mergeable" message

#### Scenario: A stale branch behind its base fails as not mergeable
- **WHEN** the head contains the current base and the PR's `mergeStateStatus` is `BEHIND` or `DIRTY`
- **THEN** `check-merge-readiness.sh` fails with a reason naming that status

#### Scenario: A transient or unrecognized mergeability status fails closed
- **WHEN** the PR's `mergeStateStatus` is `UNKNOWN`, `DRAFT`, or any value not otherwise enumerated by this requirement
- **THEN** `check-merge-readiness.sh` fails with a reason indicating mergeability is not yet determined, rather than passing by default

#### Scenario: A missing evaluator PASS or skeptic CONFIRM fails the gates check
- **WHEN** the current run lacks an evaluator `PASS` that records every carried plan fix as checked, a design-gate `CONFIRM` (or a carried design `REFUTE`, see `small-plan-fixes`) or a final-gate `CONFIRM`
- **THEN** `check-merge-readiness.sh` fails with a reason naming each gate whose verdict is missing or wrong

#### Scenario: A protected path in the diff refuses the merge
- **WHEN** every other condition holds but at least one path in the branch's diff against the review base matches a configured `agentMerge.protectedPaths` glob
- **THEN** `check-merge-readiness.sh` does not print `PASS`, names each matched path, and exits with the protected-path exit code

#### Scenario: An empty check list is not green
- **WHEN** the PR has no checks for the registration limit and the repo has not declared that it has no CI
- **THEN** `check-merge-readiness.sh` fails with a reason that says no checks are registered, distinct from a failed-check reason
