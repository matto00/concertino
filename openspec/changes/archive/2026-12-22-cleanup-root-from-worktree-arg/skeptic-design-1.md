## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta in the change dir. No placeholders; all four ACs have a task.
- Read `scripts/concertino/cleanup.sh` (identical to `core/scripts/cleanup.sh` by `diff`), `lib/auditor-lease.sh` (`lease_resolve_root`), `emit-event.sh` (`main_checkout`, env sourcing at ~L249-257), `lib/git-child-env.sh`, `lib/cli/render.js` `renderEnv`. Reviewed HEAD 8cc1f93; the only untracked content is the change dir.
- Probe in throwaway repos under the session scratchpad (load 1.70, 52 GB available):
  - Worktree of a submodule checkout: `--git-common-dir` = `super/.git/modules/sub`; its parent is `super/.git/modules`; `git -C <parent> rev-parse --git-common-dir` answers `super/.git`, and `worktree list` shows the SUPERPROJECT.
  - Worktree of a `--separate-git-dir` repo whose git dir lives inside another repo: parent of the common dir has toplevel = that other repo.
  - `GIT_DIR=host/.git git rev-parse --git-common-dir` run with cwd in `sep` answers `host/.git`: ambient GIT_DIR beats `cd`.
- `renderEnv` writes plain `KEY=value` assignments with no `export`.

The overall approach (derive from the argument, fail before side effects, no new CLI flag) is sound. Three points need revision.

### Verdict: REFUTE

### Change Requests
1. **design.md Decision 1: "main checkout = parent of `--git-common-dir`" can select the wrong repository.** Reproduced above for a submodule checkout and for `--separate-git-dir`: the parent directory is inside another repository, so cleanup would `cd` there and run `worktree remove`, branch lookup/`branch -D`, `push --delete`, fast-forward, `concertino sync` and the lease check against that other repo. That is the ticket's own defect class, and for submodules it is also a regression (today, cwd=submodule works). The design must verify the candidate before any side effect: it must be a work-tree top level whose own common dir (canonical) equals the common dir derived from the argument. Otherwise either derive the checkout correctly for these layouts or fail with the AC3 message. State which. Apply the same check to the absent-path branch, and add a throwaway-repo test (submodule or separate-git-dir) to tasks.md section 2.
2. **design.md Decision 3 / spec "configuration from another repository SHALL NOT apply to it" / proposal: not achieved for helpers.** When a foreign repo A's copy of the script is run against B (the case Decision 3 and task 2.4 cover), `emit-event.sh` runs from A's `SCRIPT_DIR` and sources `${SCRIPT_DIR}/.concertino.env` FIRST, before B's (`emit-event.sh` ~L249). B's values that cleanup.sh sourced are not exported, so they do not reach it. Result: B's `run.end`/`gate.warning`/escalation take A's `CONCERTINO_PROJECT`, ask timeout and so on. Either extend the design so helpers get the target's config (for example run B's own helpers, or change helper env precedence, listing the affected files in proposal Impact), or narrow the spec and proposal wording to what cleanup.sh itself reads and say why the helper leak is acceptable. Task 2.4 must assert whichever is chosen (for example the `project` field of B's run.end).
3. **design.md Decision 2 is false under an inherited `GIT_DIR`.** "One `cd` makes `lease_resolve_root`, `emit-event.sh`, `tui-attached.sh` ... agree with REPO_ROOT": all three call bare `git`, and `GIT_DIR`/`GIT_COMMON_DIR` override cwd (reproduced). With those set, the lease lookup reads another repo, finds nothing and fails open. The design must also drop the `GIT_*` variables in cleanup.sh before these helpers are used (or route them through `git_child`), and task 2 must include a case with a poisoned `GIT_DIR` asserting the lease in B is still honoured and `run.end` lands in B.

### Non-blocking notes
- Decision 3, "the CON-150 re-source uses the same chosen file": keep the current behaviour of testing `-f` at re-source time against the candidate path. If the file is chosen once at startup and is absent then, a fast-forward that delivers B's `.concertino.env` would be missed (a CON-150 regression). Worth one sentence in the design.
- Decision 1's containment rule assumes `CONCERTINO_WORKTREE_BASE` stays inside the repo; a `../x` base makes an absent-worktree re-run fail. Acceptable under AC3, but say so in Risks.
