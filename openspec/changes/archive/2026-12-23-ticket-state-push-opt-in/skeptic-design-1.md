## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `assert-cwd.sh` returned `READY`. `prior-reports.sh` returned `READY count=0`, so there are no prior change requests.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta.
- Read `core/scripts/set-ticket-state.sh`, `core/scripts/cleanup.sh` (root derivation, `attempt_fast_forward`, escalation, sync, branch deletion), the existing tests, the existing `local-ticket-state-durability` spec, `docs/config-reference.md` (write-back section), Phase 4 of `core/roles/orchestrator.md`, and the branch-cut path in `setup-worktree.sh`.
- `cleanup.sh` line 704: the test is `merge-base --is-ancestor local_tip remote_tip`. When local is strictly ahead of the remote (remote unmoved), this is false, so `FF_STATUS=diverged`.
- No code exists yet and I ran no tests. The findings below come from reading the design against the current code.

### Stated selection criterion
For the cleanup reconcile: "Without this, unpushed state commits would bring back the CON-90 escalation on every run." and "Rebase over merge: a merge would add a merge commit to the local base at every run and never converge."
For the lock: "so all worktrees of one repository share it and no tool beyond coreutils is needed (no `flock`, which macOS lacks)."

### Verdict: REFUTE

The overall approach (opt-in push, gated commit, shared lock, reconcile of ticket-state-only commits) is reasonable. Four gaps would each let the script's own write-backs raise the escalation that the ticket says must not happen.

### Change Requests
1. **Local strictly ahead of the remote is not handled.** With push off by default this is an ordinary state: a `started` commit exists and the remote has not moved (the design-ticket no-code path, a second cleanup, a run with nothing merged). `cleanup.sh` classifies it as `diverged`. Decision 5 then requires a clean base worktree and the lock, runs a rebase that does nothing, and reports `updated`, which also triggers the `concertino sync` re-render although the base did not move. With a dirty tree or a busy lock it escalates `diverged`. Specify that when the remote tip is an ancestor of the local tip and every local-only commit is a ticket-state commit, cleanup reports `current`: no rewrite, no clean-tree or checkout requirement, no lock needed, no escalation. Add the spec scenario (the current one begins "WHEN the remote base has advanced") and a test case in task 3.2.

2. **The base branch not checked out anywhere still escalates.** Decision 5 reconciles only when "the base branch is checked out in a worktree". State commits made while the main checkout was on `main` stay local; if the owner then switches the main checkout to another branch, every later cleanup after a remote merge raises `diverged`, caused only by the script's own commits. Either specify how to replay without a checked-out base (and add the scenario and test), or state in the design, spec and docs that this case still escalates and why that is acceptable under the CON-90 constraint.

3. **Two different definitions of "clean".** The commit gate ignores untracked files (`--untracked-files=no`), while the reconcile requires an empty `status --porcelain`, which counts them. An untracked file in the main checkout (for this provider, a newly written `tickets/<ID>.md` not yet committed is a likely one) lets the state commit happen and then blocks its replay, giving a `diverged` escalation from the write-back. State which definition the reconcile uses. Git itself refuses a rebase that would overwrite an untracked file, and Decision 5 already aborts and falls through on failure, so ignoring untracked files looks safe. Add a test with an untracked file present.

4. **The consequence of a skipped commit is not addressed.** Decision 2 rewrites the file and leaves it uncommitted when the tree is dirty or off base. From then on that modification is itself a tracked change:
   - every later state write in this checkout, for every ticket, fails the clean check and also goes uncommitted, so one momentary unrelated edit stops durability until a human commits the ticket files;
   - once the unrelated edit is gone and the base is checked out, `cleanup.sh`'s existing check raises `dirty` because of the ticket file alone.

   Both conflict with the carried CON-90 constraints ("no spurious dirty-tree escalation from its own write-backs"; "durable, or the docs state plainly when it is not and why"). Neither Risks nor the spec mentions them. Decide and write down the behaviour. For example, define how the gate and cleanup treat a tracked modification that is only a `state:` line change to a ticket file (without committing anything the ticket's "clean and on base" rule forbids), or keep the strict rule and state the cascade, the resulting `dirty` escalation and the recovery step in the design, spec and docs, with the stderr note naming that step. Add a test for a second write after a skipped one.

### Non-blocking notes
- `<tickets dir>` in Decision 5 is not defined for `cleanup.sh`, which takes no such argument. Say that it is the literal `tickets/` at the repository root.
- Opted-in push sends the whole base branch, including any unrelated unpushed commits the owner has on it. This is existing behaviour, but it is worth one line in the docs for the new key.
- `GIT_TERMINAL_PROMPT=0` does not stop an SSH passphrase prompt. Consider `GIT_SSH_COMMAND` with `BatchMode=yes` (without overriding a user's own value), since the lock is held across the push.
- The `cleanup.sh` lock must be released right after the rebase, not only on exit, because the script can then block on an `--await` escalation.
- The existing spec's Purpose line still says write-backs are "pushed to the remote when possible"; update it when the delta is archived.
