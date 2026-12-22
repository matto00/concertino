# CON-211: cleanup.sh resolves the git root from the ambient cwd, so it fails when driving one repo from another repo's session

## Description

`cleanup.sh` derives git's root from the ambient cwd rather than from the worktree path it was given. Run from a session whose cwd is repo A (helio) against a worktree of repo B (concertino), it ran `git -C <repo A> worktree remove <repo B worktree>` and failed. Re-running the identical command from repo B's cwd succeeded (`RESULT worktree=ok branch_local=ok branch_remote=ok base=updated`), so only the cwd mattered.

This breaks the pattern a fleet driver uses constantly, and it is a Phase-4 failure (after the merge). It failed safely (`not-attempted`, nothing half-removed).

Suggested direction: resolve the git root from the worktree path being operated on, pass `-C` explicitly, never rely on the caller's cwd; if the root cannot be resolved from the arguments, fail loudly. Related: CON-205 (branch deletion by glob when the worktree is already absent) is the same class of assumption (tracked separately; not an acceptance criterion here).

## Acceptance Criteria

1. `cleanup.sh` succeeds when invoked with a cwd outside the target repository.
2. A test exercises the cross-repo case: cwd in repo A, worktree argument in repo B, asserting the operation targets B.
3. When the repo root cannot be derived from the arguments, the script fails with a clear message rather than using the ambient cwd.
4. The existing safe-failure behaviour (`not-attempted`, nothing partially removed) is preserved.

## Test constraint (owner)

The cross-repo test uses throwaway git repos in a temp directory only, never a real repository.
