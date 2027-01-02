## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta. `prior-reports.sh` answered `READY count=0`.
- Read `core/scripts/squash-branch.sh` in full. Only `<CHANGE_DIR>/**` and declared paths are allowed; the list refusals are the two `exit 1` sites after the parser, plus the two hand-over refusals, as the design says.
- Read `core/roles/orchestrator.md` (verdict handling, final gate, "Fix before merge", Phase 3, stack delivery), `core/roles/executor.md` steps 2 to 6, `core/scripts/await-commit.sh` and the current `delivery-squash-guard` spec.
- Re-ran the author's read-only measurement script over the archived lists: 31 lists; brace, no backticks, numbered and table forms 31/31; `folder/*` 22/31; left-out file 802/802 in both variants; the real list of 2026-09-16 leaves 9 of 10 files unnamed. These match the design's numbers. The script's prototype rejects every `**`, while decision 3 lets `**` count after a literal first folder, so no measurement covers `**`.
- Read the author's saved dry runs that keep `openspec/specs/` in the staged set: the current guard refuses them with `openspec/specs/<capability>/spec.md` named nowhere.

### Stated selection criterion

"No second reading of the accepted form exists, so check and squash cannot disagree." (design.md, decision 1; decision 3 adds that the second helper "chooses between `3` and `4` and never accepts a path".)

### Verdict: REFUTE

### Change Requests

1. [behaviour] The pre-review check is scoped to "every executor return" (design.md decision 4; spec delta "after every executor return and before the evaluator"; tasks.md 2.2 "Phase 2"). It is wrong once the change is archived.
   - How it fails: after Phase 3 step 3, `openspec archive` has written `openspec/specs/<capability>/spec.md`. Those files are outside `<CHANGE_DIR>/**` and are in no list. An executor can still be resumed then: step 0a says a gate that must run again after the archive (base update, or a refusal at step 4, 5 or 7) re-runs the evaluator and final skeptic, and an evaluator `FAIL` or skeptic `REFUTE` there resumes the executor. The stack fault path also spawns an executor in an already archived member worktree. The dry run then exits `4`, and decision 4 tells the executor to add the spec file to the list "or take the file out of the branch". The second choice deletes the spec sync from the delivery. The design's own measurement had to leave `openspec/specs/` out to get these results.
   - The sentence "Nothing is added after a review here: no review of this pass has happened yet" is also not true of every executor return: the "Fix before merge" resume comes after the final `CONFIRM`, and no gate runs after it.
   - Required: say exactly when the check runs and when it does not (for example, only while the change directory is not yet archived, and not after the "Fix before merge" resume), or say how the archive's spec files are treated without widening what a list can cover. Carry the same scope into the spec delta and tasks.md 2.2.

2. [behaviour] Decision 5 (exit `3` at the squash goes to the executor, then "runs the squash again") contradicts the binding text it lands in, and the design plans no change to that text.
   - How it fails: the committing squash runs through "The commit wait". The orchestrator does not receive the squash's exit code; `await-commit.sh wait` exits `1`, prints "the commit command exited with status 3" and "Do not run the commit again as a recovery: report this as a BLOCKER." The role text says the same: "`FAIL` (exit 1 or 2): a `BLOCKER`", and "Never run a Delivery commit again as a recovery ... it is a `BLOCKER`". An orchestrator that follows it sends a format refusal to the owner, which is the third "Done when" item failing as it does today.
   - Required: state how the orchestrator learns the squash's status (`<STATE_DIR>/status`, the `wait` message, or a `DRY_RUN=1` call before the committing squash, which keeps the commit wait untouched), and, if the committing squash can be refused and run again, name the exception in "The commit wait" text. Add it to tasks.md 2.2. Also say whether the executor commits the corrected list; `git diff --name-only <old HEAD>` between commits shows nothing for a change that was only staged.

### Non-blocking notes

- A glob entry turns an undeclared file under that folder into `3`. At the squash, a cheap extra guard would be for the orchestrator to confirm that every refused file is already in the reviewed diff (merge-base to the old HEAD) before resuming the executor, so that a file the reviews never saw stays an owner stop instead of relying on the later stale check.
- Existing assertions in `test/scripts/squash-branch.test.sh` that expect exit `1` from a list refusal will need the new codes; tasks.md 1.3 does not say so.
