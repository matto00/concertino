## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)

- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and round 1's report (through `prior-reports.sh`, `READY count=1`). Diffed the change directory between the two tree ids that `verdict-findings.cjs round` printed: decisions 4 and 5, the measurements, the spec delta and tasks 1.3 and 2.2 changed.
- Read `core/scripts/squash-branch.sh` in full (lines 120-149 and 733-784: the staged set is the index against the merge-base, so every archive commit on the branch is in it).
- Read `core/roles/orchestrator.md`: Phase 2, "Fix before merge", the commit wait, Phase 3 steps 0 to 2, step 7, "Triaging a suggested follow-up" (the `fold-in` path), "Address-Failure", "Stack delivery".
- Re-ran the author's measurement script over the archived lists: 31 lists; real list 30/31 (the 2026-09-16 list at 9/10); brace, no backticks, numbered and table forms 31/31; `folder/*` 22/31; `topfolder/**` 22/31; left-out file 802/802 in both variants. These match `design.md`.
- The author's saved dry runs with `openspec/specs/` kept in the staged set list `openspec/specs/<capability>/spec.md` among the refused files.

### Stated selection criterion

"No second reading of the accepted form exists, so check and squash cannot disagree." (design.md, decision 1; decision 3 adds that the second helper "chooses between `3` and `4` and never accepts a path".)

### Prior change requests

- skeptic-design-1.md #1, argument a: "after Phase 3 step 3, `openspec archive` has written `openspec/specs/<capability>/spec.md`. Those files are outside `<CHANGE_DIR>/**` and are in no list. An executor can still be resumed then [...] The dry run then exits `4`, and decision 4 tells the executor to add the spec file to the list "or take the file out of the branch". The second choice deletes the spec sync from the delivery." — UNRESOLVED. The gate run again after the archive and the stack fault fix are now excluded (decision 4), but the Phase 3 `fold-in` path still reaches this failure. See change request 1.
- skeptic-design-1.md #1, argument b: "The sentence "Nothing is added after a review here: no review of this pass has happened yet" is also not true of every executor return" — RESOLVED (the sentence is gone; decision 4 excludes the "Fix before merge" resume).
- skeptic-design-1.md #1, "Required": "say exactly when the check runs and when it does not [...] Carry the same scope into the spec delta and tasks.md 2.2." — UNRESOLVED. The scope is stated and carried into both, but the condition chosen, "the change directory is not archived", is true again on an already archived branch. See change request 1.
- skeptic-design-1.md #2: "Decision 5 (exit `3` at the squash goes to the executor, then "runs the squash again") contradicts the binding text it lands in" — RESOLVED. Decision 5 now runs a `DRY_RUN=1` check before the committing squash and reads its exit status directly; "The commit wait" is unchanged; tasks.md 2.2 and the spec delta say the same.
- skeptic-design-1.md #2, "Required", second part: "Also say whether the executor commits the corrected list" — RESOLVED (decision 5: "changes nothing else, and commits", then `git diff --name-only <old HEAD> HEAD`).

### Criterion drift

Unchanged.

### Verdict: REFUTE

### Change Requests

1. [behaviour] "Change directory is not archived" (design.md decision 4; spec delta "The list is checked before the reviews"; tasks.md 2.2) does not mean "a squash is still to come and no archive has written `openspec/specs/**`".
   - How it fails: Phase 3, a follow-up is answered `fold-in` after the change was archived. The `fold-in` path in `core/roles/orchestrator.md` ("Triaging a suggested follow-up", step 5, sub-steps 1 and 5) moves the change directory **back** to `openspec/changes/<name>/`, then goes through Execution and Evaluation on the same branch. The directory is now not archived, so decision 4 runs the check before the evaluator. The branch still holds the first archive commit, so the staged set against the merge-base includes `openspec/specs/<capability>/spec.md`, which no list declares. The dry run exits `4`, and the executor is told to add the spec file to the list "or take the file out of the branch". The second choice removes the spec sync, which sub-step 6 assumes is already merged (it re-archives with `--skip-specs` or with only the new deltas), so those requirements are lost from the delivery. Today no check runs there, so this check introduces it.
   - The same condition is also true for the stack's review (`Stack delivery`, step 2): its change directory is a review directory outside every branch and is never archived, and every member's branch is. The spec delta's SHALL therefore requires the check there, where no squash is to come and no list exists. Decision 4 excludes only "a stack fault fix in an archived member".
   - Required: state the condition by what actually matters, for example "never once Phase 3 step 3 has run for this branch, a `fold-in` reopen included, and never for a stack's review" (any wording that an orchestrator can decide from what it has). Carry it into the spec delta and tasks.md 2.2. This narrows the check; it needs no change to what a list can cover.

### Non-blocking notes

- A squash repeated after a Phase 3 `fold-in` already meets the unlisted `openspec/specs/**` files today. Decision 5 answers it `4`, an owner stop, which is what happens now. Not this ticket's defect; it can be filed.
