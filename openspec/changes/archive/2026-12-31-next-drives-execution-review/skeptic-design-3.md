## Skeptic Report — design gate (round 3, skeptic-design-3.md)

Reviewed at HEAD 53434824706270cc9697c7861a38ac5c7a997ba3 (planning files untracked). This is an extra round that
the orchestrator says a driver ruling granted (not the owner). No change request below is treated as settled by it.

### What I verified (with evidence)

- `assert-cwd.sh`: READY. `prior-reports.sh`: `READY count=2`. `verdict-findings.cjs round`: `ROUND 3`,
  `SINCE a3b18492…`, `NOW 9bd45421…`. `design.md`, `tasks.md`, the `next-action` delta and `workflow-state.md`
  changed between them.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the four spec deltas, the SINCE/NOW diff,
  `lib/next/{decide,facts,done,verdicts,answers}.js`, `core/scripts/lib/verdict-findings.cjs`, and the final-gate,
  `slow`, "Fix before merge", Delivery and stack parts of `core/roles/orchestrator.md`.
- `openspec validate next-drives-execution-review`: valid.
- "The auditor's `STALE` re-runs reviewers, not the executor" (D1): matches `core/roles/orchestrator.md`, circuit
  breakers, "Auditor `STALE`".
- `git grep -i push core/roles/executor.md`: no match, so the executor does not push.
- I ran no test suite (nothing is implemented).

### Stated selection criterion

"**Goals:** close the four gaps; make the orchestrator follow `next`; delete the replaced text and counters; keep every
rule that `next` does not hold." (design.md, Goals / Non-Goals). For D1: "Rejected: keeping `snapshot` / `check-since`
in the prompt. `next` would not know the result, so a resumed run would answer `finished` over a failed check."

### Prior change requests

- skeptic-design-1.md #1: "D1 and D3 compare a verdict's `tree` with `HEAD`. These are not the same kind of thing."
  — RESOLVED (D1, `planningChanges` compares the tree with the worktree as it is now).
- skeptic-design-1.md #1: "D3: after any refusal the planning files \"differ\", so `moved()` is true." — RESOLVED (D3
  uses `planningChanges`, asked only after an executor returned).
- skeptic-design-1.md #1: "`splitSettled` also uses `changedSince`" — RESOLVED (D3: it stays about code).
- skeptic-design-1.md #1: "The reverse fails too. D1's check reads only `HEAD`" — RESOLVED (D1: "Uncommitted and
  committed edits are both seen").
- skeptic-design-1.md #1: "Say what happens when the tree object is unreadable for D1 as well as D3." — RESOLVED (D1
  "Cannot tell"; D3 code only).
- skeptic-design-1.md #1: "State that `next` still writes nothing" — RESOLVED (D1: `hash-object` without `-w`).
- skeptic-design-1.md #1: "Add to D9 and task 1.5 a case [...]" — RESOLVED (D9, task 1.5).
- skeptic-design-1.md #2: "D6 deletes text that other parts of the role still depend on" — RESOLVED (D6, the stack
  paragraph and "Kept outside that section").
- skeptic-design-1.md #3: "Two living specs will disagree with the code and neither has a delta" — RESOLVED (both
  deltas exist and `proposal.md` lists them).
- skeptic-design-1.md #4: "The dashboard loses the last evaluator refusal when it matters most." — RESOLVED (D5).
- skeptic-design-1.md #4: "The telemetry section's `phase.enter` [...] has no source" — RESOLVED (D5, D6).
- skeptic-design-2.md #1: "`planningChanges` as written fails on a deleted planning file" — RESOLVED (D1: a listed
  path that is not a file on disk is absent; D9 and task 1.5 add the uncommitted deletion).
- skeptic-design-2.md #1: "the failure has no bound [...] The same holds for a `tree` that `emit-event.sh` cannot
  record at all." — RESOLVED (D1: two confirmations that carried a list and cannot be told raise).
- skeptic-design-2.md #2: "D1 does not say when the comparison is asked, and as written it contradicts D8." — RESOLVED
  (D1 "When it is asked" states the condition, says the log cannot tell the list run apart, and excludes an overridden
  refusal; D8 and D9 cover a confirmation with no `tree` and no list). The new condition has its own defect, below.

### Criterion drift

Unchanged.

### Verdict: REFUTE

### Change Requests

1. [behaviour] At `slow` speed the list can be applied and never checked. D1 has two conditions that do not match.
   - The step (first paragraph of D1): the executor is resumed when "the latest evaluator pass or a counted final
     confirmation carries a `record` finding".
   - The check ("When it is asked"): "Only when the final review's latest verdict is a `CONFIRM`, it or the evaluator
     pass before it carries a `record` finding".
   How it fails: `slow` run (two final confirmations, `finalVerdicts()` in `decide.js` counts both). Evaluator `PASS`
   with no finding; first skeptic `CONFIRM` with `record:design.md`; second skeptic `CONFIRM` with none. The step is
   due, and the executor gets the first skeptic's report. The check is not asked, because neither the latest final
   verdict nor the evaluator pass carries a finding. The executor also changes `ticket.md` (a path a record finding
   may not name; the gate scripts ignore the planning prefix, and D2 lets a change-folder file through). `next`
   answers `finished`. The `blocking-rule` delta says such a path "SHALL send the change back through the gates".
   The split case has the same gap: first `CONFIRM` with a list, second `REFUTE`, the owner chooses
   `proceed-to-delivery`. The latest final verdict is then the `REFUTE`. The first paragraph says "Only a final
   `CONFIRM` triggers it", which does not say whether the earlier confirmation's list is still applied.
   Fix in `design.md` (D1) and task 1.5: use one condition for both. Ask the comparison whenever any verdict that the
   notes step would take its list from carries a `record` finding and an executor has returned after the latest of
   them. Say which `tree` is compared when two confirmations carry lists, or only the evaluator's pass does (for
   example, the latest counted confirmation's). Say whether the list is applied in the split case, consistently in
   both places. Add the `slow` case (list on the first confirmation only, stray edit, expect a review) to D9.

2. [record] D1 says of a list from a review run again while a PR is open that "the prompt then pushes". No task and no
   D6 sentence plans that text, and the executor role does not push. If it is left out,
   `check-pr-mergeable.sh` / `check-merge-readiness.sh` find the PR head unlike local `HEAD`.
   Fix in `tasks.md` 2.1: add "Delivery: after a building step taken while a PR is open, push before repeating the
   call".

### Non-blocking notes

- "The new confirmation records a new tree and has no executor after it, so it is not compared, and this ends." A new
  confirmation that carries its own list makes the step due again, and that run is compared again. Passing reviews use
  no budget, so it ends only when the executor stays within its list. Today's prompt behaves the same way.
- The "cannot tell" raise offers `retry-problem`. Say that a verified `retry-problem` runs the review again, as
  `problemWith()` does in `decide.js`; without that the same question would return.
