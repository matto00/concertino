## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, `specs/next-action/spec.md`, `workflow-state.md`, and the round 1 report through `prior-reports.sh` (`READY count=1`). `verdict-findings.cjs round` answered `ROUND 2`.
- Read `lib/next/{decide,facts,done,safe,planning,verdicts,answers,replay}.js`, the Workflow State, Setup, Phase 1, design-ticket, Building, Triage and Phase 4 sections of `core/roles/orchestrator.md`, and the setup case of `core/scripts/assert-phase.sh`.
- HEAD is `6b921362dd819663e391163ecdf2ede9e77a1987`. Nothing is implemented yet; only the change folder is untracked.
- Probe of the current `decide()` (the building rules the design reuses), on a synthetic log: design CONFIRM, executor, evaluator PASS, final CONFIRM, `pr`, `step-replan` evidence, then a second design verdict with the design gate `ok`.
  - With `pr` on record, both a replan `CONFIRM` and a carried `REFUTE` answer `{"covered":false,"part":"delivery","why":"both reviews cover the code; what is left is delivery"}`.
  - Positive control, same log without `pr`: the replan `CONFIRM` answers `resume executor` ("the plan was reviewed again after the last step"), but the carried `REFUTE` still answers `finished` ("building and review are done").

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "Deleting "Setup" removes the only thing that creates `workflow-state.md`, and the design gives that job to nothing else."
  State file writer and fields: design decision 7, first bullet.
  Rendered values not listed (branch naming, agent-merge default, base, follow-up dispatch): decision 7, second and third bullets, with a placeholder test.
- skeptic-design-1.md #2: RESOLVED — ""Ask `next`" does not re-run the design gate for a fold-in."
  Decision 4 "Replan" gives a `step-replan` record that makes `next` name a design skeptic; spec "A replanned plan is reviewed again"; task 3.5 tests it. What happens after that review is a separate, new defect (Change Request 1).
- skeptic-design-1.md #3: RESOLVED — "The design-ticket path is not stop-safe and loses state."
  (a) any orchestrator question taken as the design questions: decision 4 keys on a `step-design-questions` record.
  (b) batches: the record is made only after every batch, and the procedure raises only questions not yet on record.
  (c) triage record: `design-triage.md` holds one line per question with answer and verdict, plus `Outcome:`.
  (d) `no-code` handling: `finished` with `next_part: cleanup (not covered)`; the prompt's `finished` row sends it to Phase 4, whose entry reads this record.
- skeptic-design-1.md #4: RESOLVED — "A failed setup check has no way out."
  `retry-step` re-runs: decision 3, last paragraph, and decision 1.
  `retry-review`: decision 1.
  `ticket-drift` context: decision 3 item 2 (`inputs.context_kind`, and `done` requires the marker).
- skeptic-design-1.md #5: RESOLVED — ""The same step answered 3 times ... and still not accepted ends in `raise`" cannot be computed."
  Decision 1 counts `step-<name>` records and states that a step recording nothing is not counted.
- skeptic-design-1.md #6: RESOLVED — "The `record-list` check is weaker than the check it replaces."
  Decision 4: uncommitted changes outside the planning folder and code committed since the verdict end in a raise; task 3.5 tests a code edit.

### Criterion drift
Unchanged: none stated in round 1 and none stated now.

### Verdict: REFUTE

### Change Requests
1. [behaviour] A replanned fold-in is reviewed and then its added scope is never built. Design decision 4 says of the replan verdict "Its verdict is handled by the rules below (`planChanged` then sends the executor)". That is false in two cases, both shown by the probe above. (a) A pull request (or auditor spawn) is on record: `decide.js` returns `not covered: delivery` as soon as both reviews cover the code, and this return comes before the `planChanged` line (`lib/next/decide.js:456`). So even a replan `CONFIRM` goes straight back to delivery and the added scope is never built. The design's own case is "whether a pull request is open". (b) The replan review ends in a carried `REFUTE` (or `proceed-to-execution`): `planChanged` only matches a design verdict `CONFIRM` (`decide.js:444`), so after `write fix-tasks` the answer is `finished` ("building and review are done"), with or without a pull request. This is the likely path, because the original planning may already have used the first refusal. "Then building" in the carried bullet has the same gap. Today the prompt sends the executor ("proceed into (or back through) Execution for the added scope, through Evaluation and the final gate, before Delivery resumes"). Required: state the rule by which a replan whose design gate passed (`CONFIRM`, carried or override) owes an executor run, ahead of the delivery and "complete" answers, until an executor has returned with a result; carry it into the spec requirement (which today only promises a review); and extend tasks 3.1/3.5 to assert that the next build action is the executor for each of the three ways the gate passes, with a pull request open.

### Non-blocking notes
- For a design ticket, say which procedure scaffolds the change folder and writes `ticket.md`. The deleted Phase 1 steps 1-2 did it before the design-ticket branch, and `design-questions` now comes first and writes `workflow-state.md` into that folder.
- At the Phase 4 fold-in call site, `step-replan` must be recorded after the new `run.start` (the worktree is re-created there); say so in the fold-in text so the record is inside the run.
