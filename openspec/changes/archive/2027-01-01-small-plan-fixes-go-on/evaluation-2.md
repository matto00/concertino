## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed commit: 24d5b4d349602041c983e29ec1ec4cf262085590, against base 982a6f511e456bfabfd71d6e48cc5f9627f7d9fb.

No plan review confirmed this plan. The owner chose to build it: escalation CON-370-1798776547809-9562eb, `concertino verify` exit 0 in cycle 0 (owner's answer).

`plan-fixes.cjs list CON-370` printed nothing, so there is no plan fix to answer.

### Phase 1: Spec Review — FAIL
Issues:
- The `small-plan-fixes` spec delta says answers of a verdict that reuses a report check nothing. The code counts them (change request 1).
- Both change requests of evaluation-1.md are fixed as asked. Tasks, design and spec otherwise match the code.

### Phase 2: Code Review — FAIL
Gate: `run-gate.sh CON-370 test` ran on this commit: 227 of 227 files passed, exit status 0.

Probes ran the real `emit-event.sh` and gate scripts of this commit in throwaway repositories.

Issues: change request 1. It was already present at 82bf2c9c and my first review missed it.

Prior change requests:
- Entry dispositions: fixed. `NOT RESOLVED`, `PARTIALLY RESOLVED`, a quoted RESOLVED with "still open", `#1 and #2`, and a second entry for the same request marked UNRESOLVED and not restated are all not carried.
- Reportless evaluator answers: fixed. A report outside the run's record and an empty one also check nothing that passes the gate, and a reportless second refusal is not carried.

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: FAIL

### Change Requests

1. [contract] `core/scripts/lib/plan-fixes.cjs` (`checksOf`): answers of a verdict that reuses a report are counted. `cleanProblem` refuses only a report used by an earlier verdict of the same gate that was not clean or was a carried refusal. Observed, each ending with `check-gate-verdicts.sh` printing `PASS`, exit 0, after a final CONFIRM:
   - an evaluator `FAIL` with `fixcheck=F1:no`, then a `PASS` with `fixcheck=F1:yes:test/a.test.js` and the same `ref`;
   - an evaluator `PASS` whose `ref` is the design reviewer's carried refusal report.

   The spec delta says "Answers of a verdict that is not clean, that has no report, or that reuses one, SHALL check nothing", and design.md decision 4 says only answers of a verdict "with its own report" count. Neither holds, so a fix can be recorded as checked by a code review that wrote no report.

   Change: in `checksOf`, count nothing when any earlier `verdict` event in the log (evaluator or skeptic, either gate, repeats left out) used the same report by `sameReport`, as `carriedProblem` already does for a carried refusal. Add one test for each of the two cases above (both must leave F1 unchecked), keep a control where a `PASS` with a new report counts, and update the rendered copy. Do not weaken the spec sentence instead.

### Non-blocking Suggestions
- An entry that starts `RESOLVED` and goes on "still open", "not yet resolved" or "not fully resolved" is carried. The disposition at the start is what the report states, and design.md leaves a wrong `RESOLVED` to the reviewer.
- Any `#<n>` in quoted text, such as a pull request number, needs an entry of its own, so such a report is never carried. This fails closed.
