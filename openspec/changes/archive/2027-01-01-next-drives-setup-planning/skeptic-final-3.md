## Skeptic Report — final gate (round 2, skeptic-final-3.md)

Reviewed `6b921362...f95de3c5` (the re-review after the archive and squash). `origin/main` was not merged.

### What I verified (with evidence)

- `git diff --stat 2455cc0c HEAD`: since the round 2 confirmation only files under `openspec/` changed. The new
  material is the synced `openspec/specs/next-action/spec.md` (+91 lines), the archived delta and reports.
- Gate `test` (`npm test`): `run-gate.sh` answered `REUSED` for `f95de3c5`; log
  `gate-logs/test-1798813633543-1526822.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.
- Spot check (`run-gate.sh --spot-check`, run fresh, 2 workers on cores 3-8, no other suite running):
  `228 of 228 files passed`, `SPOT-CHECK PASS test` (`gate-logs/test-1798815375839-1948817.log`).
- Procedure sizes (`wc -w`): 62 to 197 words, all 200 or fewer.
- Read `lib/next/plan.js`, the changes to `facts.js`, `done.js`, `planning.js`, `replay.js`, `safe.js`, the
  procedures, "The loop" in the prompt, `design.md`, and compared the synced spec's new requirements with the code.
- `node --test --test-name-pattern='a code edit while the list is applied' test/next-plan.test.js`: 1 of 1 passed.
  It shows the behaviour in change request 1.
- `concertino verify`: `CON-343-1798795158899-e5bed1` (`extend-design-gate`) and `CON-343-1798811618591-0f5bdb`
  (`extend-evaluator-gate`) both exit 10. Both are **driver rulings**, not the owner's answer. They granted rounds
  only and settle no finding. The `budget.grant` for the second reads `reason=owner-extension` all the same.

### Acceptance criteria

- Setup, premise, design loop and design tickets run through `next`/`done`: met in the code; the binding spec
  states one design-loop case wrongly (change request 1).
- Procedure text of 200 words or fewer: met.
- Prompt sections deleted in the same PR: met.
- Stop and fresh orchestrator continues: met (tests).
- Five helio tickets: cannot be met before the merge; the ticket stays In Progress.
- Must not change what a plan contains: met.

### Verdict: REFUTE

### Change Requests

1. [contract] `openspec/specs/next-action/spec.md`, requirement "Planning is a set of next actions", scenario
   "A Fix before merge list that changed more" (the same text is in the archived delta,
   `openspec/changes/archive/2027-01-01-next-drives-setup-planning/specs/next-action/spec.md`). It says: "WHEN
   applying a design confirmation's list changed a file a record finding may not name THEN the action is a new design
   review". That is false for code and for anything else outside the planning folder, none of which a `record` finding
   may name. How it fails: design `CONFIRM` with a list, the list step also edits `src/a.js`, record
   `step-record-list`, ask `next`: the action is `raise` with `retry-step, halt`, not a design review
   (`lib/next/plan.js`, `list = 'outside'` when `state.tree.outside` or code changed since the verdict's commit;
   `test/next-plan.test.js`, "a code edit while the list is applied goes to the owner"). The code matches
   `design.md` decision 4, so the spec is what is wrong. Fix in both files: narrow the scenario's WHEN to "applying a
   design confirmation's list changed a planning file a record finding may not name, and nothing outside the planning
   folder", and add a scenario "WHEN something outside the planning folder changed since a design confirmation with a
   list, committed or not, THEN the action is `raise` with `retry-step, halt`". No code or test change is needed.
   The synced spec changed since the last refused round, so this blocks although earlier reports did not raise it.

### Non-blocking notes

- `openspec/changes/archive/2027-01-01-next-drives-setup-planning/evaluation-6.md` is untracked; commit it with this
  report.
- Those of `skeptic-final-2.md` still stand.
