## Skeptic Report — final gate (round 1 of refusals, skeptic-final-2.md)

Reviewed head `e7ee36c945d37b9e6160f62c097d731189c69167` against base `b151e2b025c39784ba9595f6276c01778294cb31` (resolved live with `resolve-review-base.sh`). `verdict-findings.cjs round` answers `ROUND 1`, `SINCE none`: no earlier final refusal. `skeptic-final-1.md` confirmed an older head.

### What I verified (with evidence)

- **Spawn guard and tree:** `assert-cwd.sh` answered `READY`. `git status --porcelain --untracked-files=all` lists only `evaluation-4.md`, in the change folder.
- **Gate:** `run-gate.sh CON-352 test` answered `REUSED` for this commit; the log ends `225 of 225 files passed, 0 failed, 0 not run`, `exit status: 0`. The spot check ran the suite again (after waiting for another lane's run to end) and ended `SPOT-CHECK PASS test` (225 of 225, 690.8 s).
- **Owner's answer on the settings:** `concertino verify CON-352-1798749978616-4c424e` exits 0, `status: owner`, "Close letter case only (Recommended)". The code matches it: `core.ignoreCase` is closed, `core.fileMode` and `core.symlinks` are not overridden and are stated as limits.
- **Rendered copy:** the changed files under `scripts/concertino/` that I compared differ from `core/scripts/` by the sync header line.
- **Disposable probes of the measurement** (repositories outside the worktree, through `verdict-findings.cjs clean`). Controls: a fresh worktree records clean, a modified file does not.
  - Sparse checkout, cone and non-cone: an absent file outside the patterns is clean. A deleted skip-worktree file inside the patterns, a present and edited one outside them (also with `sparse.expectFilesOutsideOfPatterns`), and a deleted skip-worktree file with sparse off are not clean.
  - Own worktree: `core.worktree` naming another folder, a detached HEAD, a listed path that now holds another repository, another project's worktree and a `.git` file pointing at a sibling worktree are each not clean. The main checkout as the run's worktree is clean.
  - Assume-unchanged edit, a case-variant new file under `core.ignoreCase=true`, and an untracked file under `status.showUntrackedFiles=no` are each not clean.
- **Stack reviews:** the stack's review folder is under `.concertino/runs/`, outside the stack's worktree, so a stack reviewer's report does not make that worktree unclean.

### Acceptance criteria

| Criterion | State |
| --- | --- |
| Every verdict says whether the worktree was clean; a gate refuses an unclean or unrecorded one | Met with git 2.36 or later. Below that, see change request 1: a clean worktree is recorded as not clean. |
| The plan says what happens to runs under way | design D4 and `core/scripts/README.md`. Neither names the git version of change request 1. |
| A git command that fails silently fails the check | the D5 rows, read in the diff; `silent-git.test.sh` is in the passing suite. |
| Both names of a renamed file; a staged submodule move | `squash-branch.sh` `--no-renames --ignore-submodules=none`, exit status checked; scenarios 22.1 to 22.5 pass. |
| Each has a test that was red first | `skeptic-final-1.md` records the red runs at the older head, `evaluation-4.md` the two added cases. I did not repeat them. |

UI: none configured.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **With git older than 2.36 every verdict is recorded as not clean, so every gate refuses.** `core/scripts/lib/own-worktree.cjs:20` runs `git worktree list --porcelain -z`. The `-z` option of that sub-command came with git 2.36 (from git's release history; I did not run an old binary). When it fails, `ownWorktree` returns null and `dirtyOf` records `"not a worktree of this project: <path>"`, which is also untrue.
   - How it fails, shown with a `git` shim that rejects only `worktree list ... -z` and passes everything else to the real git: the same clean worktree records `"clean":true` with real git and `"clean":false,"dirty":"not a worktree of this project: ..."` with the shim.
   - Who it hits: Ubuntu 22.04 ships git 2.34.1. There, after syncing, no `PASS` or `CONFIRM` counts, running the gate again does not help, and the only way on is the owner's answer for each gate.
   - Why it is new: the measurement at the older confirmed head `4a3c8f2d` used `rev-parse --show-toplevel` only; `bd13099a` brought in the shared `ownWorktree`. At the base, `-z` is used by `concertino next` and by `cleanup.sh`'s teardown, not by any review gate. No file states 2.36 as a minimum; the documents name 2.38 for stacks only and 2.41 for sparse checkouts only.
   - Fix (small, one place): in `own-worktree.cjs`, when the `-z` listing fails, read `git worktree list --porcelain` without it and split on newlines. A path the plain form cannot carry then fails to match, which only refuses. Keep the exit status check: if both fail, the worktree is not trusted. Re-render `scripts/concertino/lib/own-worktree.cjs`, and add a test with a shim like the one above (red first). If a minimum of git 2.36 is preferred instead, state it in `core/scripts/README.md`, the spec's limits and `design.md`, and have `dirty` name the git version rather than "not a worktree of this project".

### Non-blocking notes (follow-up ideas, nothing filed)

- A directory git cannot open (for example mode 000) is passed over: `git status` warns on stderr and exits 0, so an edit or a new file under it is not listed and the verdict records `clean: true`. Seen in a probe. It takes a deliberate permission change between review and emit, which gives no more than the stated limit "a change read and then removed before that is not seen", and design D1 defines "cannot be read" by exit status and a missing worktree. It would fit in the stated limits.
- `evaluator.md` and `skeptic.md` say a pass "given over an uncommitted or untracked file does not count"; files in the ticket's change folder and ignored files are exempt.
- `workflow-state.md` in the change folder was noted by `skeptic-final-1.md` as holding a local path. Check what is published.
