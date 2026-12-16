# CON-185: Nothing prevents opening or merging a PR with zero gate verdicts

## Description

Delivered together with CON-281 (merge readiness passed with no design-gate verdict recorded).

On HEL-1099 an orchestrator opened a PR and was about to merge it while the run's `events.jsonl` held one event, `run.start`. No evaluator and no skeptic had run, and the commit used `-n`. On HEL-1139 the auditor merged a run whose design skeptic gave its CONFIRM only as returned text: no report file, no verdict event. Both were caught by hand.

`squash-branch.sh`, PR creation, `check-pr-mergeable.sh` and the merge step do not assert that the gates ran.

## Acceptance criteria, CON-185

- A1 A script-level assertion is used before PR creation and before merge. It fails unless the run's log holds a design-gate skeptic CONFIRM, an evaluator PASS and a final-gate skeptic CONFIRM for the code being shipped (later commits that touch only the change's own report files are fine).
- A2 A code change after the evaluator PASS requires a re-evaluation (the ticket also allows a green CI job instead).
- A3 The phase assertion flags a `-n` commit with no disclosed reason.
- A4 A run with no verdicts cannot create a PR or merge through the canonical scripts, and the failure message names the missing gate.

## Acceptance criteria, CON-281

- B1 Merge readiness fails when the run has no design-gate CONFIRM verdict event.
- B2 The skeptic role writes its report and emits its verdict at both gates. The orchestrator treats a verdict without a durable ref as no verdict.
- B3 A regression test: a run with the design verdict missing fails readiness.

## Added by the driver

- D1 One shared assertion, not two copies. The stale-review rule that exists is reused, not a second one.
- D2 The latest verdict of each gate counts. Only the current run counts (from the last `run.start`). A verdict needs a report that exists.
- D3 Legitimate runs with fewer gates (resumed runs, address-failure, human merge, a gate turned off in config) are not locked out by accident.
- D4 The assertion is run read only over the recorded runs of concertino and helio, and every merged run it would have refused is reported with the reason.
