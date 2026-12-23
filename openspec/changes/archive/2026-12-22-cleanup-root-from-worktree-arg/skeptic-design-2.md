## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- **The artifacts were not revised after round 1.** proposal.md, design.md, tasks.md and the spec delta all have mtime 05:53:21; skeptic-design-1.md has 05:54:29. This does not rest on mtime alone: reading the content, none of the three changes is there. sha256 prefixes of what I reviewed: design.md `dee8e44a956c`, tasks.md `cd7e17e11c54`, proposal.md `a2c438667c5b`, spec.md `0de74aeb4937`.
  - design.md Decision 1 still says "The main checkout is the parent of `--git-common-dir`", with no verification of the candidate. tasks.md has no submodule or separate-git-dir test.
  - design.md Decision 3 and the spec ("configuration from another repository SHALL NOT apply to it") are unchanged; helper config is not mentioned.
  - design.md Decision 2 still says one `cd` makes the helpers agree; neither design nor tasks handles an inherited `GIT_DIR` for them.
- Reproduced in fresh throwaway repos in the session scratchpad (load 1.35, 53 GB available):
  - Submodule worktree: common dir `super/.git/modules/sub`; its parent resolves to common dir `super/.git`, i.e. the superproject.
  - `--separate-git-dir` repo with its git dir inside `host`: the parent of the common dir has toplevel `host`, an unrelated repository.
  - `GIT_DIR=host/.git git rev-parse --git-common-dir` run from another repo answers `host/.git`.
- `scripts/concertino/emit-event.sh` ~L249 still sources `${SCRIPT_DIR}/.concertino.env` before `${ROOT}`'s; `lib/auditor-lease.sh` `lease_resolve_root` calls bare `git`.
- HEAD is 8cc1f93; the change dir is the only untracked content.

### Verdict: REFUTE

The overall approach is still sound. All three round-1 change requests are open.

### Change Requests
1. **design.md Decision 1: verify the derived main checkout.** Before any side effect, require the candidate to be a work-tree top level whose own canonical common dir equals the one derived from the argument; otherwise fail with the AC3 message (or derive submodule and separate-git-dir checkouts correctly; state which). Apply it to the absent-path branch too. Without this, cleanup can remove, delete branches, fast-forward and sync in the wrong repository, and submodules regress from working today. Add a throwaway-repo test to tasks.md section 2.
2. **design.md Decision 3, spec and proposal: helper configuration.** When repo A's copy of the script targets B, `emit-event.sh` sources A's `.concertino.env` first (and `stop-servers.sh` sources the one beside it). Either make helpers take B's config, listing the affected files in proposal Impact, or narrow the spec and proposal wording to what cleanup.sh itself reads and say why the leak is acceptable. Task 2.4 must assert the chosen behaviour, e.g. the `project` field of B's `run.end`.
3. **design.md Decision 2: inherited `GIT_*`.** `git_child` covers only cleanup.sh's own calls. `lease_resolve_root`, `emit-event.sh` and `tui-attached.sh` call bare `git`, so a poisoned `GIT_DIR` beats the `cd`, and the lease check can look in another repo, find nothing and fail open. Unset the `GIT_*` variables in cleanup.sh before any helper is used (or route the helpers through `git_child`), and add a task 2 case with a poisoned `GIT_DIR` asserting B's lease is honoured and `run.end` lands in B.

### Non-blocking notes
- Keep the CON-150 behaviour: test `-f` on the target's `.concertino.env` again at re-source time, so one delivered by the fast-forward is not missed (one sentence in Decision 3).
- Add to Risks that a `CONCERTINO_WORKTREE_BASE` outside the repo makes an absent-worktree re-run fail.
- For the orchestrator: check that the planner has actually written the revisions before spawning round 3; the design budget is 3 rounds.
