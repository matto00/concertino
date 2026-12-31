## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 53434824706270cc9697c7861a38ac5c7a997ba3 (planning files untracked).

### What I verified (with evidence)

- `assert-cwd.sh`: READY. `prior-reports.sh`: `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, both spec deltas, and `workflow-state.md`.
- Read `lib/next/{decide,facts,done,verdicts,answers,safe}.js`, `core/scripts/lib/verdict-findings.cjs`, the
  execution, final-gate, stack, Address-Failure, telemetry and circuit-breaker parts of `core/roles/orchestrator.md`,
  and the specs `next-action`, `blocking-rule`, `cycle-counters`, `gate-report-numbering`.
- Probe for finding 1, in a scratch repository using this branch's own `worktreeTree` and `recordProblem`: with
  `ticket.md`, `.openspec.yaml` and `design.md` untracked and nothing changed after the tree was taken,
  `git diff --no-renames --name-status <tree> HEAD` prints `D` for all three. `recordProblem` refuses `ticket.md`
  and `.openspec.yaml` and accepts `design.md`.
- One hook refusal (`env-file-read`, a recursive grep of mine that would have reached an env file). I searched
  tracked files with `git grep` instead, which the refusal names as the route.

### Stated selection criterion

"**Goals:** close the four gaps; make the orchestrator follow `next`; delete the replaced text and counters; keep every
rule that `next` does not hold." (design.md, Goals / Non-Goals). For D1: "Rejected: keeping `snapshot` / `check-since`
in the prompt. `next` would not know the result, so a resumed run would answer `finished` over a failed check."

### Verdict: REFUTE

### Change Requests

1. [behaviour] D1 and D3 compare a verdict's `tree` with `HEAD`. These are not the same kind of thing. `tree` is the
   whole worktree, untracked and modified files included (`verdict-findings.cjs`, `worktreeTree`: `add -A`). `HEAD`
   holds only what is committed. Every file that was uncommitted when the verdict was emitted therefore reads as
   changed although nobody touched it. D2 says planning files "are normally uncommitted", and nothing in the design
   requires them to be committed before a review.
   How it fails, with `ticket.md` untracked at the final CONFIRM:
   - D1: `ticket.md` is a path `recordProblem` refuses, so `next` answers evaluator then final review. The new
     CONFIRM records a tree with the same file, so it answers the same again. No review refused, so no budget ends it.
   - D3: after any refusal the planning files "differ", so `moved()` is true. In `decide.js` that path returns
     `review(...)` before `outOfRounds`, and `standing()` returns null. The refusal never reaches the executor and the
     used-up budget is never raised.
   - `splitSettled` also uses `changedSince`, if D3's "same question" reaches it.
   The reverse fails too. D1's check reads only `HEAD`, so an uncommitted edit that the notes executor made to a
   tracked path a record finding may not name (for example `ticket.md`) is not seen, and D2 lets `done` pass it. The
   `check-since` it replaces compared the worktree.
   Fix in `design.md` (D1, D3): compare the verdict's tree with the tree of the worktree now (the same
   `worktreeTree`, or an equivalent that also sees commits, as `checkSince` does). Say what happens when the tree
   object is unreadable for D1 as well as D3. State that `next` still writes nothing (`worktreeTree` writes git
   objects, and the `next-action` spec says it writes nothing). Add to D9 and task 1.5 a case where the planning files
   are untracked at the verdict and nothing changes, expecting no re-review and an executor after a refusal, and a
   case with an uncommitted stray edit.

2. [behaviour] D6 deletes text that other parts of the role still depend on, and the Non-Goals give a false reason why
   stacks are safe: "its section keeps its own prose with its round limits". The stack section has no round limits of
   its own. It says "Round budgets are the usual ones" (`orchestrator.md`, stack step 3), and gets its review order,
   verdict handling and budget check from the sections being deleted. D7 also removes the fields they were read from.
   A `STACK-<n>` run, for which `next` answers "not covered", would be left with no bound on evaluator or final
   refusals and no rule for what a FAIL or REFUTE does.
   The same deletion takes "A verdict counts only with its record" (inside Phase 2). `next` holds that rule only for
   the evaluator and final gates. The design gate and the stack reviews still need it, and Delivery cites it by name
   (`orchestrator.md:1420`).
   Fix: in D6, say which text the stack section keeps or gains (review order, FAIL/REFUTE handling, the round limits
   and where they are read from, how refusals are counted without the removed fields, what the stack evaluator gets
   for `last_round`), and where the verdict-record rule and "never emit a verdict" live for the design gate and stacks.
   Add these to task 2.1.

3. [contract] Two living specs will disagree with the code and neither has a delta or appears under "Modified
   Capabilities".
   - `blocking-rule`, "Fix before merge is applied once": "A script SHALL check every path that changed while the list
     was applied". D1 replaces that with a comparison against the final confirmation's tree, skips
     `workflow-state.md`, and stops at archive.
   - `gate-report-numbering`, "The evaluator writes its report to the disk-derived filename": the header states the
     "orchestrator-supplied `EVAL_CYCLES`" that "the final-cycle behaviour and the `EXECUTION_CYCLES` budget read".
     D7 replaces that with `inputs.last_round` and removes `EXECUTION_CYCLES`.
   Fix: add both deltas and list both capabilities in `proposal.md`. Task 2.2 should also say where the evaluator's
   header count now comes from (`inputs.eval_cycles`).

4. [behaviour] The dashboard loses the last evaluator refusal when it matters most. Today the prompt emits
   `phase.enter eval_cycles=<n>` on every FAIL, "an exhausted budget is followed by no spawn or resume that would
   carry it" (`orchestrator.md`, Verdict handling). `lib/ui/reducer.js:114` takes the counter only from event fields.
   D5 puts the counts only on spawns and resumes, and D6 records them only there. With a budget of 3, the third FAIL is
   followed by a `raise` and the dashboard keeps showing 2. D7's "unchanged (D5)" is wrong for this case. The
   telemetry section's `phase.enter ... eval_cycles=<EVAL_CYCLES>` also has no source for its value once the counters
   are gone, and D6 does not say who emits the `Execution` and `Evaluation` phases.
   Fix: give the counts on every answer that follows a verdict (the budget `raise` included) and say which event the
   orchestrator records them on, or derive them in the reducer. Update the telemetry section in the same task.

### Non-blocking notes

- D2 offers CON-352 "this one assignment in `facts`". That covers a recorded clean worktree. CON-352 also needs a
  passing verdict to have a new report, which belongs where verdicts are read (`verdicts.js` / `decide.js`). Saying
  so would answer the driver's "one place" more exactly.
- "Tokens per ticket before and after" is post-merge. Take the "before" figure while old runs are still the only
  ones.
