## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Reviewed at HEAD a262e2e521fbd3ec8b3a466f3531cce9b7a6c241; the change dir is the only untracked content. Artifacts were revised since round 2 (sha256 prefixes: design.md 632b6d6ff77c, was dee8e44a956c; tasks.md a34deb933381; proposal.md 1597c2c4ebf1; spec.md f243f45771bf).
- Read ticket.md, proposal, design, tasks, spec delta, both earlier reports, `core/scripts/cleanup.sh` (identical to the rendered copy by `cmp`), `lib/auditor-lease.sh`, `lib/git-child-env.sh`, the env and root resolution in `emit-event.sh`, `stop-servers.sh`, `tui-attached.sh`, and the fixtures in `cleanup.test.sh` and `phase4-teardown-guard.test.sh`.
- Round 1/2 CR 1 (verify the derived checkout): resolved. Decision 1 now requires the candidate to be a work-tree top level sharing the common dir, in both branches; submodule and separate-git-dir fail loudly; tasks 1.2 and 2.6.
- CR 2 (helper configuration): resolved. Decision 3 takes the executed helpers from the target repository, so each sources the target's env file beside itself first; residual for non-adopters is stated; task 2.4 asserts `project` on B's `run.end`.
- CR 3 (inherited GIT_*): resolved. Decision 2 unsets them before resolution and helpers; task 2.5.
- Earlier non-blocking notes (CON-150 `-f` re-test, worktree base outside the repo) are in Decision 3 and Risks.
- Canonicalising WORKTREE_PATH cannot break the lease match: `lease_acquire` and `lease_find_by_worktree` both normalise with `realpath -m`.
- The containment rule for absent paths matches `setup-worktree.sh:393` (`${REPO_ROOT}/${WORKTREE_BASE}/${BRANCH}`).
- AC1: tasks 2.1, 2.2. AC2: 2.1. AC3: 2.3, 2.6. AC4: 2.3 and decision 1's ordering.
- No tests were run; this is a design gate.

### Verdict: CONFIRM

### Non-blocking notes
- Task 2.7 is larger than it reads. `cleanup.test.sh` places many worktree paths as siblings of `$BASE/primary`. Those whose directory is absent at cleanup time (`nonexistent-worktree`, `local-llm-harnesses`, the absent `TICK-10`, `wt-gone`, `wt-amb1`, and similar) will now fail with the AC3 message. Moving them under `primary` in a gitignored directory (`.concertino/`) keeps every assertion and avoids a dirty tree.
- Test 6.1 (CON-131) forces a failure with `core.bare true` and asserts `FAILED resolve repo root` plus git's "must be run in a work tree" stderr. The new resolution replaces that call. Include git's stderr in the `<why>` of the AC3 message, and keep the failure-visibility assertions (retargeted if needed) rather than dropping them.
