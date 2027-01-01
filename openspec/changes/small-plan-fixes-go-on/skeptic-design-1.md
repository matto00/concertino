## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and both spec deltas. `prior-reports.sh` printed `READY count=0`.
- Read `core/scripts/lib/{gate-verdicts,verdict-findings,verdict-repeats}.cjs`, `check-gate-verdicts.sh`, `prior-reports.sh`, the verdict parts of `emit-event.sh`, `lib/next/{facts,decide}.js`, and the design-gate and delivery parts of the orchestrator and auditor roles.
- Read the diff `main...origin/bug/safer-review-records/CON-352` for the gate library files and `emit-event.sh`. The design's account of it (`clean: true`, unused report, `cleanProblem`) matches that branch.
- HEAD `96fd1542bc8bc6902b52f4897e2b719270ff8a95`; the change directory is the only untracked path. No code exists yet, so nothing was run as a test.

### Stated selection criterion
"Goals: the ticket's five `Done when` points, failing closed." (`design.md`, Goals / Non-Goals)

### Verdict: REFUTE

### Change Requests

1. [behaviour] **The change-request count can be passed with a request that has no finding.** `design.md` decision 2 counts lines matching `^[0-9]+\. ` only "up to the next line starting `## ` or `### `", and ignores everything else in the section.
   - Fails with: a section holding `1. [behaviour] small thing`, then `### Also` (or a fenced block with a `## ` or `### ` line inside item 1), then `2. This needs an owner's choice`, emitted with one finding that has a fix. One item is counted, one blocking finding exists, so it is carried and request 2 is dropped.
   - The same happens when request 2 is written as `- ...`, `2) ...`, `**2.** ...` or an unnumbered column-0 paragraph.
   - This breaks the first `Must not` and the stated "failing closed".
   - Fix: define the section so that anything unexpected means not carried. The section starts at the exact heading `### Change Requests` and ends only at end of file or at a named template heading (`### Fix before merge`, `### Non-blocking notes`). Every non-blank line in it must be a numbered item at column 0 or an indented continuation of one. Any other column-0 line, including another heading or a fence, means not carried. Add these shapes to the tests in task 4.1 and to the `small-plan-fixes` spec.

2. [contract] **Requiring `fixcheck` on `FAIL` changes how the code review can refuse.** Decision 4 says `PASS` and `FAIL` "must answer every listed fix", and unknown or repeated ids are refused. The ticket's third `Must not` forbids changing how the code review can refuse, and `proposal.md` states "No change to how the evaluator or final review can refuse". That sentence is false under decision 4.
   - Fails with: a carried fix is listed and the evaluator emits `verdict=FAIL finding=behaviour:...` for a broken build without `fixcheck`, or with `fixcheck=F1:yes:<a file that is not tracked>`. The emitter refuses the refusal. Today it is recorded.
   - Fix: a `FAIL` is never refused because of `fixcheck`. A missing or invalid answer on a `FAIL` is recorded as not checked (the role may still be told to answer each one). Only `PASS` is strict. Correct decision 4, the `small-plan-fixes` requirement "Every carried fix is checked by the code review", and add a test that a `FAIL` with no or bad `fixcheck` is recorded.

3. [behaviour] **An owner override with an unchecked fix leaves `concertino next` asking the owner forever.** Decision 5 makes the evaluator gate `fail` even when the owner answered `proceed-past-evaluation`. Decision 6 changes `lib/next/decide.js` only where it detects a re-reviewed plan.
   - `facts.js` gets `ownerCleared` from `ownerAnswer`, which still says cleared, while `gates.evaluator` from `judge` says `fail`. Today the two cannot disagree (the comment on `ownerAnswer` says so).
   - Fails with: the evaluator rounds are spent on a `FAIL` with an unchecked fix, `next` raises the budget question, and the owner answers `proceed-past-evaluation`. In `decide.js`, `overridden('evaluator')` is false (status is not `override`), `staleOverride` is false, and `outOfRounds('evaluator')` raises the same question again. The offered option can never do anything.
   - Fix: design what happens instead. For example, `next` and the orchestrator offer no `proceed-past-evaluation` while a listed fix is unchecked, or `next` says which fixes are unchecked and what is left to do (`extend-...` or `halt`). Add the task and a `next` test for this case.

4. [contract] **The modified spec contradicts itself.** The `gate-verdict-assertion` delta lets a carried design `REFUTE` pass, but keeps the scenario "A later refusal": "WHEN a gate's CONFIRM is followed by a REFUTE of the same gate THEN the script exits 1".
   - Fails with: design `REFUTE` (first), design `CONFIRM`, then a plan re-review whose `REFUTE` is carried. The requirement and decision 5 say exit 0; the scenario says exit 1.
   - Fix: qualify the scenario ("a REFUTE that is not carried") and add a scenario for a carried refusal after a `CONFIRM`.

### Non-blocking notes
- Decision 1's meaning of "small" does not say the fix must be checkable by a test, while `PASS` needs a tracked test file for each one. A wording fix in `design.md` has no honest test, and the evaluator could only name an unrelated file. Consider telling the skeptic to give `fix=` only when a test can check it.
- Decision 3 keeps a fix until `run.end delivered`, even after a halted run is replanned and the fix no longer applies. Since no override stands in, no route removes it. This fails closed, but it is worth stating under Risks.
- `judge` is called with slices (`stack.cjs`, and CON-352 adds a `log` argument for this reason). The fix list must be read from the whole log. Task 5.1 is the place to say so.
- Task 4.1 lists no test for `plan-fixes.cjs pr` or for the event fields behind the fourth `Done when` point.
- The stack's own evaluator never re-answers a member's fixes, so a test removed by a later stack fix commit is not caught mechanically.
