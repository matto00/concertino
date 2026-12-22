## 1. Implementation

- [x] 1.1 In `core/scripts/cleanup.sh`, resolve REPO_ROOT from WORKTREE_PATH (design decision 1) before any side effect, with the clear failure message
- [x] 1.2 Verify the candidate main checkout (decision 1) in both the present and absent branches
- [x] 1.3 Unset `GIT_*` before resolution and helpers, `cd "$REPO_ROOT"` after resolution (decision 2), and use the canonical absolute worktree path afterwards
- [x] 1.4 Choose helper programs and `.concertino.env` per decision 3, including the post-fast-forward re-test and re-source
- [x] 1.5 Update the script header comment; sync the rendered copy `scripts/concertino/cleanup.sh`

## 2. Tests (throwaway repos in a temp dir only)

- [x] 2.1 Cross-repo: cwd in repo A, worktree of repo B; assert B targeted (worktree, branch, run.end location, fast-forward) and A unchanged; show it fails without the fix
- [x] 2.2 Cwd outside any repository succeeds; absent worktree with cwd elsewhere succeeds
- [x] 2.3 Underivable root: clear message, all `not-attempted`, nothing removed, no run.end, cwd repo untouched; non-toplevel and main-checkout arguments refused
- [x] 2.4 Lease held in B is honoured from cwd A; A's copy of the script run against B uses B's helpers and config (assert the `project` field of B's `run.end` is B's, not A's)
- [x] 2.5 Poisoned `GIT_DIR`/`GIT_COMMON_DIR` pointing at A: B's lease is still honoured and `run.end` lands in B
- [x] 2.6 Submodule and separate-git-dir worktree arguments: the underivable-root failure, the enclosing repository unchanged
- [x] 2.7 Update existing tests that relied on cwd resolution without weakening their assertions
