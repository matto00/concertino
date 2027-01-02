## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `workflow-state.md`, the run log in the main checkout, and both earlier reports through `prior-reports.sh` (`READY count=2`). `verdict-findings.cjs round` answered `ROUND 3`.
- `git diff 4d1b339f 820ef324` over the change folder: `design.md`, `tasks.md`, the spec delta and `workflow-state.md` changed since round 2.
- Read `lib/next/{decide,facts,done,safe,planning,verdicts,replay}.js`, `core/scripts/lib/gate-verdicts.cjs`, and in `core/roles/orchestrator.md` the Workflow State, Setup, Address-Failure, Phase 1, design-ticket, Building, Triage, Delivery and Phase 4 text.
- The round budget was extended by `extend-design-gate`, recorded with `answer_source=driver`. That is a driver ruling, not the owner's. It grants a round and settles no change request.
- HEAD is `6b921362dd819663e391163ecdf2ede9e77a1987`. Nothing is implemented; only the change folder is untracked.
- `git grep 'In Progress' -- core lib`: the only instruction that sets the status in a run is `core/roles/orchestrator.md:339` (Setup step 1), with the provider command in `lib/cli/render.js:39`. `grep` for `In Progress` in `design.md` and `tasks.md` finds nothing.
- `grep` for `persist` in `design.md` and `tasks.md` finds nothing about the planning artifacts. The only persist of all of them is Phase 1 step 6 (`orchestrator.md:782`). `lib/ui/ticket-text.js:79-80` reads `ticket.md` from the run's evidence folder.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "Deleting "Setup" removes the only thing that creates `workflow-state.md`, and the design gives that job to nothing else." (Decision 7 names the writer, the fields and where every rendered value goes. The two dropped actions below are not rendered values and are raised as new requests.)
- skeptic-design-1.md #2: RESOLVED — ""Ask `next`" does not re-run the design gate for a fold-in." (Decision 4 "Replan", spec "A replanned plan is reviewed again", task 3.5.)
- skeptic-design-1.md #3: RESOLVED — "The design-ticket path is not stop-safe and loses state."
  (a), (b): decision 4 keys on a `step-design-questions` record made after every batch.
  (c): `design-triage.md` holds answers, verdicts and `Outcome:`.
  (d): `no-code` gives `finished` with `next_part: cleanup (not covered)`.
- skeptic-design-1.md #4: RESOLVED — "A failed setup check has no way out." (Decisions 1 and 3: `retry-step` re-runs, `retry-review` likewise, `ticket-drift` context required.)
- skeptic-design-1.md #5: RESOLVED — ""The same step answered 3 times ... and still not accepted ends in `raise`" cannot be computed." (Decision 1 counts `step-<name>` records and states the gap.)
- skeptic-design-1.md #6: RESOLVED — "The `record-list` check is weaker than the check it replaces." (Decision 4 checks uncommitted and committed changes outside the planning folder; task 3.5.)
- skeptic-design-2.md #1: RESOLVED — "A replanned fold-in is reviewed and then its added scope is never built."
  Pull request or auditor on record: decision 4 "A replan owes one executor run" names the executor before any "delivery" or "complete" answer.
  Carried refusal and override: the same bullet covers `CONFIRM`, carried `REFUTE` and override.
  Spec and tasks: spec scenarios "The added scope is built" and "The executor changed nothing"; task 3.6.

### Criterion drift
Unchanged: none stated in rounds 1 and 2, none stated now.

### Verdict: REFUTE

### Change Requests
1. [behaviour] Deleting "Setup" drops the step that sets the ticket to *In Progress*, and nothing takes it over. Setup step 1 (`orchestrator.md:338-339`) says to fetch the ticket and set its status. Decision 6 deletes "Setup"; decision 7 moves rendered values (the provider's set-status command) but no instruction to run it; decision 8, which lists every other state the deleted text handled, has no row for it; no task mentions it. How it fails: deliver any ticket with the new prompt and it stays in its backlog status until Phase 4 sets *Done*. Required: the `premise` procedure says that after the fetch, and after the follow-up dispatch check where "This project" has one, the ticket is set to *In Progress*; add the row to decision 8, a task, and a test that the procedure holds the instruction.
2. [behaviour] Deleting "Phase 1" drops the persisting of the planning artifacts (step 6, `orchestrator.md:782-802`: `persist-evidence.sh` plus an `evidence` event for `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and spec deltas). Neither decisions 6-8 nor any task carries it, and no procedure or script does it instead. How it fails: after a run with the new prompt, the run's evidence folder has no `ticket.md`, so the dashboard's TICKET panel has nothing to read (`lib/ui/ticket-text.js:79-80`), and Address-Failure step 3 (`orchestrator.md:612-619`) cannot reconstruct an uncommitted plan and falls back to a fresh run; steps 3-4 there and Delivery step 1 would also point at a deleted step. Only `design.md` is still persisted, at Delivery. Required: keep step 6's two commands in "The loop", run for those artifacts before each design-gate skeptic spawn and after a `fix-tasks` or `record-list` step, and for `ticket.md` and `design-triage.md` on a `no-code` finish; repoint the references to step 6; add the row to decision 8, a task, and a prompt test.

### Non-blocking notes
- `record`: decision 4 opens with "Applies after `run.start` in three cases" (`design.md:62`), and none of them covers a replan confirmed with nothing to write whose executor is still owed, although the next bullet has `plan.js` name that executor (`design.md:72`). Add it as a fourth case. Task 3.6 would catch a wrong reading.
- The design-gate escalation's context said the executor is sent "until code has changed". The design says a return with a result is enough, changed or not. The design is what will be built.
