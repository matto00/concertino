## Context

`core/scripts/cleanup.sh` takes `<WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]` but resolves `REPO_ROOT` from cwd. `lease_resolve_root` (no argument), `emit-event.sh` and `tui-attached.sh` resolve from cwd too, all through bare `git`.

## Decisions

### 1. Resolve from WORKTREE_PATH, before any side effect

Resolution happens before `stop-servers.sh`, `fuser -k`, the teardown guard and removal.

- **Path exists:** it must be the top level of a git work tree (`--show-toplevel` equals the canonical path). The main checkout candidate is the parent of `--git-common-dir` (never `--show-toplevel`, which is the worktree itself). The main checkout itself as WORKTREE_PATH is refused.
- **Path absent** (idempotent re-run; "branch left behind"): take the nearest existing ancestor, derive the candidate from it the same way, and accept only if the requested path lies strictly inside that candidate (worktree bases are repo-relative by contract, `CONCERTINO_WORKTREE_BASE`). Otherwise fail.
- **Verify the candidate (both branches).** The parent of the common dir is only a candidate. It is accepted only if it is itself a work-tree top level AND its own canonical `--git-common-dir` equals the common dir derived from the argument (or ancestor). Submodule checkouts and `--separate-git-dir` repositories fail this check, where the parent can lie inside an unrelated repository. They fail with the message below and are not specially supported: the run log and lease location (`main_checkout()`, `lease_resolve_root`) already assume the parent-of-common-dir layout and would misroute them.
- **Relative WORKTREE_PATH** is made absolute against the caller's cwd first (it is an argument, so this is what the caller typed); everything later uses the canonical absolute path, including the `git worktree list` comparison.

Failure prints `cleanup.sh: FAILED: cannot derive the repository root from <path>: <why>` plus the RESULT line with every field `not-attempted`, exits non-zero, and has touched nothing (no server stop, no run.end).

Alternative rejected: an extra `--repo` argument. It changes the CLI every rendered orchestrator prompt calls, and the path already identifies the repo.

### 2. Unset `GIT_*`, then `cd "$REPO_ROOT"`

`git_child` strips `GIT_*` only from cleanup.sh's own git calls. `lease_resolve_root`, `emit-event.sh` and `tui-attached.sh` call bare `git`, and `GIT_DIR` / `GIT_COMMON_DIR` override cwd, so a `cd` alone would let the lease check look in another repository, find nothing and fail open. The script therefore unsets every `GIT_*` variable in its own process (the set `git_child` already strips) before resolution and before any helper, then `cd`s into REPO_ROOT once after resolution. The `cd` also keeps the script's own subshells out of the worktree during the cwd-holder probe. `SCRIPT_DIR` is already absolute; the `-C "$REPO_ROOT"` flags stay.

### 3. Helpers and configuration follow the target repository

`emit-event.sh` and `stop-servers.sh` source the `.concertino.env` beside themselves, so values cleanup.sh sources would not reach them. Therefore:

- The helper programs cleanup.sh executes (`stop-servers.sh`, `emit-event.sh`, `tui-attached.sh`) are taken from `$REPO_ROOT/scripts/concertino/` when that file exists and is executable there, else from SCRIPT_DIR. This is what running from the target repository did before. Sourced `lib/*.sh` stay SCRIPT_DIR's (they are part of this script).
- cleanup.sh itself sources `$REPO_ROOT/scripts/concertino/.concertino.env`; when that file does not exist, `$SCRIPT_DIR/.concertino.env` only if SCRIPT_DIR is inside REPO_ROOT; otherwise nothing (built-in defaults).
- The CON-150 re-source after a fast-forward re-tests `-f` on the target's candidate path at that moment, so a file delivered by the fast-forward is still picked up.
- A target with no `scripts/concertino/` helpers gets the script's own helpers, with whatever env file sits beside them. Such a repository is not a concertino adopter; this residual is accepted and the spec is worded to match.

When the script is run from the target repo's own `scripts/concertino/`, behaviour is unchanged.

### 4. Out of scope

CON-205 (glob branch match when the worktree is absent) stays its own ticket. This change only ensures the match runs in the right repository.

## Risks

- An absent worktree path outside its repo now fails instead of silently using cwd. This is what AC3 asks for.
- A `CONCERTINO_WORKTREE_BASE` that leaves the repository (`../x`, against its repo-relative contract) makes an absent-worktree re-run fail with the AC3 message.
- Submodule and separate-git-dir layouts now fail loudly (decision 1) where running from inside them previously worked.
- An absent path under an unrelated enclosing repository would resolve to that repo (containment holds). Removal is then a no-op; the branch lookup can only match `*/<TICKET_ID>` there and deletion still requires content identical to its base. Accepted and bounded; CON-205 covers that lookup.

## Gate-Chain Implications Checklist

Not applicable: no `.husky/**` or pre-commit script is touched.
