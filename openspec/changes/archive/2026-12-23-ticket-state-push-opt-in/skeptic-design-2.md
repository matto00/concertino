## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `assert-cwd.sh` returned `READY`. `prior-reports.sh` returned `READY count=1`; I read `skeptic-design-1.md` in full from that output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`.
- Read `core/scripts/set-ticket-state.sh`, `attempt_fast_forward`, the escalation block and the sync block of `core/scripts/cleanup.sh`, Phase 4 of `core/roles/orchestrator.md` (cleanup runs before the Done write), and the branch-cut path in `setup-worktree.sh`.
- Probed git in disposable scratch repositories: `git reset --keep` with a staged change on a file the target does not touch succeeds and keeps the content; with an untracked file the target would overwrite it exits 128 and leaves HEAD and the file unchanged; `git commit -- <untracked path>` fails with "pathspec did not match".
- No implementation exists yet (only the change dir is untracked); no test suite was run.

### Stated selection criterion
For the cleanup reconcile: "Replay over merge: a merge would add a merge commit every run and never converge. Only commits absent from the remote are rewritten." and "Without this, unpushed state commits would bring back the CON-90 escalation on every run."
For the lock: "so all worktrees of one repository share it, with no `flock` (absent on macOS)."

### Prior change requests
- skeptic-design-1.md #1: "**Local strictly ahead of the remote is not handled.** With push off by default this is an ordinary state: a `started` commit exists and the remote has not moved (the design-ticket no-code path, a second cleanup, a run with nothing merged). `cleanup.sh` classifies it as `diverged`. Decision 5 then requires a clean base worktree and the lock, runs a rebase that does nothing, and reports `updated`, which also triggers the `concertino sync` re-render although the base did not move. With a dirty tree or a busy lock it escalates `diverged`. Specify that when the remote tip is an ancestor of the local tip and every local-only commit is a ticket-state commit, cleanup reports `current`: no rewrite, no clean-tree or checkout requirement, no lock needed, no escalation. Add the spec scenario (the current one begins "WHEN the remote base has advanced") and a test case in task 3.2." — RESOLVED (design Decision 5 "Strictly ahead" states exactly this, including no re-sync; spec scenario "Local is only ahead by ticket-state commits"; task 3.2 lists strictly-ahead).
- skeptic-design-1.md #2: "**The base branch not checked out anywhere still escalates.** Decision 5 reconciles only when "the base branch is checked out in a worktree". State commits made while the main checkout was on `main` stay local; if the owner then switches the main checkout to another branch, every later cleanup after a remote merge raises `diverged`, caused only by the script's own commits. Either specify how to replay without a checked-out base (and add the scenario and test), or state in the design, spec and docs that this case still escalates and why that is acceptable under the CON-90 constraint." — RESOLVED (Decision 5 replays with plumbing in a temporary index and moves the ref with `update-ref <new> <old>`; spec scenario "Base branch is checked out nowhere"; task 3.2 lists base-not-checked-out).
- skeptic-design-1.md #3: "**Two different definitions of "clean".** The commit gate ignores untracked files (`--untracked-files=no`), while the reconcile requires an empty `status --porcelain`, which counts them. An untracked file in the main checkout (for this provider, a newly written `tickets/<ID>.md` not yet committed is a likely one) lets the state commit happen and then blocks its replay, giving a `diverged` escalation from the write-back. State which definition the reconcile uses. Git itself refuses a rebase that would overwrite an untracked file, and Decision 5 already aborts and falls through on failure, so ignoring untracked files looks safe. Add a test with an untracked file present." — RESOLVED (design "Definitions": one definition, untracked never count; spec scenario "An untracked file is present"; task 3.2 lists untracked-file; my probe shows `reset --keep` refuses to overwrite an untracked file).
- skeptic-design-1.md #4, argument (a): "every later state write in this checkout, for every ticket, fails the clean check and also goes uncommitted, so one momentary unrelated edit stops durability until a human commits the ticket files" — RESOLVED (pending state writes are ignored by "clean", Decision 2; spec scenario "A later write after a skipped one"; task 3.4).
- skeptic-design-1.md #4, argument (b): "once the unrelated edit is gone and the base is checked out, `cleanup.sh`'s existing check raises `dirty` because of the ticket file alone." with "Decide and write down the behaviour." — RESOLVED by disclosure (design Decision 2 "Residual, stated in docs" names the `dirty` escalation and its cause; the stderr note carries the recovery command). The spec delta does not mention this residual; see note 3.

### Criterion drift
Refinement. The reconcile criterion (avoid the CON-90 escalation, converge without merge commits, rewrite only unpushed commits) is the same; "rebase" became a plumbing replay so it also works with no checkout. The lock criterion is unchanged.

### Verdict: CONFIRM

The ticket's four proposals each have a decision, a spec requirement and a task, and the two carried CON-90 constraints are either met or disclosed.

### Non-blocking notes
1. Decision 2's recovery command `git commit -m ... -- <path>` fails when the reason is "ticket file not tracked". The note for that reason needs `git add -- <path>` first.
2. Decision 5 should say outright that the local tip and the local-only range are read again after the lock is taken. `attempt_fast_forward` reads `local_tip` before any lock, and `git reset --keep` has no compare-and-swap, so reusing that value could drop a state commit made in between.
3. Add the residual (a skipped write can later cause a `dirty` escalation at cleanup, and how to clear it) to the spec delta, and name it in task 4.1. The plain fast-forward path keeps the old `status --porcelain` check while the reconcile path ignores pending writes; the docs should not suggest both ignore them.
4. A newly filed, untracked local ticket is no longer committed by a state write (today `git add` commits it). Say so in the docs.
5. The existing `merge --ff-only` path takes no lock, so a concurrent writer can still make it fail. This predates the change.
