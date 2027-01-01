## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: 82bf2c9c3829a176d28988ac8e963b98e88f4954, against base 982a6f511e456bfabfd71d6e48cc5f9627f7d9fb.

No plan review confirmed this plan. The owner chose to build it: escalation CON-370-1798776547809-9562eb, `concertino verify` exit 0 (owner's answer, "Build it (Recommended)").

### Phase 1: Spec Review — FAIL
Issues:
- The "Must not" line "Let a finding through that needs a choice, changes the scope, or touches security or data" is not met: an earlier request reported as still open can be carried past (change request 1).
- design.md decision 4 says only answers of a verdict "with its own report" count; a verdict with no report counts too (change request 2).
- Otherwise: tasks are marked done and match the code, no scope creep (the three shell-test edits and `test/support/form-answers.js` only copy the new library into fixtures), no scenario of a modified requirement is dropped against the main specs, `CONSTRAINTS` is empty.

### Phase 2: Code Review — FAIL
Gate: `run-gate.sh CON-370 test` answered REUSED; the log shows 227 of 227 files passed, exit status 0, on this commit.

Probes ran the real `emit-event.sh` and gate scripts of this commit in throwaway repositories, with the helpers of `test/plan-fixes.test.js`.

Issues: the two change requests below.

Ways around that held: a finding without a fix; a `security` or `record` finding with one; a mixed refusal, with or without the missing finding; a caller-given `carried`/`checked`; the list after an escalated end and restart; `run.end status=delivered` is written only by `cleanup.sh` after the merge, so the list is not cut before the merge check; a test removed after the check makes the gate STALE (exit 4) even with an owner override; a `BLOCKER` after a `PASS` leaves the fix unchecked; a report used by a carried refusal or by a not-clean verdict.

The two items the executor left open:
- Quoted text containing RESOLVED: a defect, part of change request 1.
- A first refusal over an unclean worktree counting towards "second refusal": not a defect. It is a refusal, the refusal budgets count it the same way, and the CON-352 rule governs what may pass. The refusal that is carried must itself be clean with an unused report.

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: FAIL

### Change Requests

1. [behaviour] `core/scripts/lib/plan-fixes.cjs` (`reportAllows`, the prior entries): an open earlier request is read as settled, and the refusal is carried. The disposition is searched for anywhere in the entry, and only the word `UNRESOLVED` means open. With a second refusal whose only change request is about something else, each of these entries gave `carried: true`:
   - `- skeptic-design-1.md #1: "x" - NOT RESOLVED`
   - `- skeptic-design-1.md #1: "x" - PARTIALLY RESOLVED`
   - `- skeptic-design-1.md #1: "mark it RESOLVED" - still open`
   - `- skeptic-design-1.md #1: "x" - RESOLVED: (a). NOT RESOLVED: (b)`
   - `- skeptic-design-1.md #1 and #2: UNRESOLVED`, with a change request naming only `#1` (`#2` is never looked for)

   The open request has no fix and is restated nowhere, so it may be one that needs a choice or touches data. Design decision 2 promises that no request "reported as still open is left out" and that anything not readable that way means not carried.

   Change: read the disposition at one fixed place, not by searching. For example require each entry to start `- <report file> #<n>: RESOLVED` or `- <report file> #<n>: UNRESOLVED`, followed by the quote and the evidence (regex on the entry's first line, such as `^- (<name>): (RESOLVED|UNRESOLVED)(?![A-Za-z])`), with the role saying that an entry with any open part is `UNRESOLVED`. Keep the rule that an entry holding `UNRESOLVED` anywhere must be restated, and make `NOT RESOLVED` and `PARTIALLY RESOLVED` anywhere in an entry mean not carried. Update `core/roles/skeptic.md` (the "Write the headings exactly" bullet and the `### Prior change requests` template line, which now puts the quote before the disposition), design.md decision 2 and task 4.5, the `small-plan-fixes` spec delta, `reportText` and the prior cases in `test/plan-fixes.test.js`, and the rendered copies. Add a test for each of the five inputs above.

2. [behaviour] `core/scripts/lib/plan-fixes.cjs` (`checksOf`): an evaluator verdict with no report records and keeps its answers. `cleanProblem` only looks for a reused report, and `sameReport` is false for a missing `ref`. Observed: emit an evaluator `PASS` with `fixcheck=F1:yes:test/a.test.js` and no `ref`; `checked` holds F1, `plan-fixes.cjs pr` prints "checked by the code review", and after an owner `proceed-past-evaluation` answer `check-gate-verdicts.sh` exits 0. The same `PASS` without the answers would be refused by that check with no way for the owner to clear it. design.md decision 4 says only answers of a clean verdict "with its own report" count.

   Change: in `checksOf` count nothing unless the verdict's `ref` names an existing non-empty file (better: `reportProblem(ev.ref, dirs)` is empty, if the run's record folders are passed in), and add a test for the reportless `PASS` followed by an owner answer.

### Non-blocking Suggestions
- One review can be counted as both refusals: emit a refusal without `fix=`, then emit again with `fix=` and an edited copy of the report, and the second is carried. The roles forbid re-emitting a recorded verdict and the refusal budgets count the same way, so this is not blocking. A sentence in `core/roles/skeptic.md` that a forgotten `fix=` is never added by a second emit would be cheap.
- A change request written under a heading after `### Non-blocking notes`, or as an indented paragraph or heading under item 1, is not counted as an item. The count against the emitted findings is then the only guard.
- A `fixcheck=...:yes:` file may be any tracked file outside `openspec/` (`src/a.js` is accepted). design.md leaves "holds its own test" to the reviewer.
- The comments near lines 24 and 377 of `core/scripts/assert-phase.sh` still say the design gate needs a `CONFIRM`.
