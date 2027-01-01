## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 53434824706270cc9697c7861a38ac5c7a997ba3 (planning files untracked).

### What I verified (with evidence)

- `assert-cwd.sh`: READY. `prior-reports.sh`: `READY count=1`. `verdict-findings.cjs round`: `ROUND 2`,
  `SINCE b5cddda1…`, `NOW fdede3f0…`. `design.md`, `proposal.md`, `tasks.md` and the spec deltas changed; two
  spec deltas are new.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the four spec deltas, `workflow-state.md`,
  `lib/next/{decide,facts,done,verdicts,answers,safe}.js`, `core/scripts/lib/verdict-findings.cjs`, the counter,
  execution, final-gate, stack and circuit-breaker parts of `core/roles/orchestrator.md`, the evaluator's
  clean-worktree and emit lines, the `next-action` spec, and the CON-342 branch's diff of `lib/`.
- `openspec validate next-drives-execution-review`: valid.
- Probe for finding 1, scratch repository: after `git add` and then `rm openspec/x.md`,
  `git ls-files -co --exclude-standard -- openspec` still prints `openspec/x.md`, and `git hash-object openspec/x.md`
  exits 128.
- Both reviewers emit their verdict from `WORKTREE_PATH`, also with `CLEAN_WORKTREE=true`, so the recorded tree is
  the run's worktree.
- I ran no test suite (nothing is implemented yet).

### Stated selection criterion

"**Goals:** close the four gaps; make the orchestrator follow `next`; delete the replaced text and counters; keep every
rule that `next` does not hold." (design.md, Goals / Non-Goals). For D1: "Rejected: keeping `snapshot` / `check-since`
in the prompt. `next` would not know the result, so a resumed run would answer `finished` over a failed check."

### Prior change requests

- skeptic-design-1.md #1: "D1 and D3 compare a verdict's `tree` with `HEAD`. These are not the same kind of thing."
  (D1: an untouched untracked `ticket.md` forces a review again and again) — RESOLVED (D1, `planningChanges`
  compares the tree with the worktree as it is now).
- skeptic-design-1.md #1: "D3: after any refusal the planning files \"differ\", so `moved()` is true. [...] The
  refusal never reaches the executor and the used-up budget is never raised." — RESOLVED (D3 uses
  `planningChanges`, asked only after an executor returned).
- skeptic-design-1.md #1: "`splitSettled` also uses `changedSince`, if D3's \"same question\" reaches it." —
  RESOLVED (D3: "The split-review question (`splitSettled`) stays about code").
- skeptic-design-1.md #1: "The reverse fails too. D1's check reads only `HEAD`, so an uncommitted edit [...] is not
  seen" — RESOLVED (D1: "Uncommitted and committed edits are both seen"; D9 and task 1.5 case).
- skeptic-design-1.md #1: "Say what happens when the tree object is unreadable for D1 as well as D3." — RESOLVED
  (D1: counts as a hit; D3: code only). What that rule then does is finding 1 below.
- skeptic-design-1.md #1: "State that `next` still writes nothing" — RESOLVED (D1: `hash-object` without `-w`).
- skeptic-design-1.md #1: "Add to D9 and task 1.5 a case where the planning files are untracked at the verdict [...]
  and a case with an uncommitted stray edit." — RESOLVED (D9, task 1.5).
- skeptic-design-1.md #2: "D6 deletes text that other parts of the role still depend on [...] say which text the stack
  section keeps or gains [...] and where the verdict-record rule and \"never emit a verdict\" live" — RESOLVED (D6,
  the two new paragraphs after the bullet list; task 2.1). Review order, fault handling, limits, the refusal count,
  `LAST_ROUND` and both kept rules are each named.
- skeptic-design-1.md #3: "Two living specs will disagree with the code and neither has a delta" (`blocking-rule`,
  `gate-report-numbering`) — RESOLVED (both deltas exist, `proposal.md` lists both, task 2.2 names `eval_cycles`).
- skeptic-design-1.md #4: "The dashboard loses the last evaluator refusal when it matters most." — RESOLVED (D5:
  every covered answer carries the counts, `phase.enter` after every review verdict).
- skeptic-design-1.md #4: "The telemetry section's `phase.enter ... eval_cycles=<EVAL_CYCLES>` also has no source
  [...] D6 does not say who emits the `Execution` and `Evaluation` phases." — RESOLVED (D5 names the orchestrator and
  both phases; D6 gives the telemetry section its source).

### Criterion drift

Unchanged.

### Verdict: REFUTE

Both findings are in the new comparison of D1. The rest of the revision holds.

### Change Requests

1. [behaviour] `planningChanges` as written fails on a deleted planning file, and the failure has no bound. D1 takes
   `git hash-object` "of every file `git ls-files -co --exclude-standard -- openspec` lists". `ls-files -c` lists a
   file that is in the index and no longer on disk, and `hash-object` exits 128 on it (probe above). D2 lets such an
   uncommitted deletion inside a change folder through to a reviewer. If that failure is "cannot tell", D1 counts it
   as a hit and reviews again. The new confirmation's tree (`add -A`) lacks the file, but the index still lists it, so
   the next comparison fails the same way, and again after that review. "The new confirmation records a new tree, so
   this ends" is then false: passing reviews use no budget, and the `TRIES` bound in `decide.js` applies only to a
   review that does not cover the code. The same holds for a `tree` that `emit-event.sh` cannot record at all.
   Fix in `design.md` (D1) and task 1.5: a listed path that is not a file on disk is absent (a difference exactly when
   the tree holds it); and bound the hit that another review cannot clear (for example, `raise` when the confirmation
   recorded after the re-review still gives "cannot tell"). Add the uncommitted-deletion case to D9.

2. [behaviour] D1 does not say when the comparison is asked, and as written it contradicts D8. D1 says `facts` asks
   about "the latest final confirmation's `tree`" and that "an unreadable or missing `tree` counts as a hit", with
   one exception (archived change folder). D8 says a verdict "without `tree` compares code only, as before". The
   `blocking-rule` delta limits the check to paths "that changed while the list was applied", and the `next-action`
   delta to "a path changed by it". Read as D1 is written: a run under way whose final `CONFIRM` has no `tree`
   (almost every one on record) gets the evaluator and final review again instead of `finished`; and a run whose
   latest final refusal the owner let pass, with an earlier confirmation and planning edits since, is sent back to
   review over the verified answer.
   Fix in `design.md` (D1, D8): state that the comparison is asked only when an executor was resumed with a
   `Fix before merge` list and has returned (and say how that resume is told apart on record), or, if it is meant for
   every confirmation, say so, correct D8 and both deltas, and say what an override does. Add a D9 case for a
   confirmation with no `tree` and no list.

### Non-blocking notes

- D6 has the stack run call `resolve-speed.sh`. The orchestrator's guardrail says never to call it a second time, and
  the guardrails are kept. Task 2.1 should reword that guardrail.
- D6 writes "both, fresh, at `slow`" for stacks and sends any `REFUTE` to "A fault". The deleted `slow`-only section
  sends a split between the two skeptics to the owner. One sentence would say which a stack does.
