## Context

Removal today (`core/scripts/cleanup.sh`, the `if [ -d "$WORKTREE_PATH" ]` block): the branch is read from `git worktree list --porcelain`, then `run_git "remove worktree" -- ... worktree remove "$WORKTREE_PATH" --force`, whose failure calls `fail()` and exits. Git's `worktree remove` deletes the work tree and then its admin directory even when the first step failed, so the worktree is unregistered while files remain. A re-run cannot help: the leftover is no longer a worktree, so repository derivation (CON-211) refuses it. Whatever is to be done must happen in the failing invocation.

Before the removal the script checks the auditor lease, stack state, cwd holders and fixtures. It does not check for uncommitted changes (`--force` discards them), and it compares the branch with the base only after the removal. This change does not alter when `git worktree remove --force` itself runs.

## Goals / Non-Goals

**Goals:** attempt the fast-forward after a failed removal; finish the removal when that is demonstrably safe; never report such a run as clean unless the folder is gone.

**Non-Goals:** CON-119 (empty parent folders), CON-269, CON-276, CON-292, lease tickets; changing what git's own `--force` removal discards; recovering a leftover on a later re-run; a `--force` path for the fallback.

## Decisions

### 1. Defer the failure, do not exit

The removal is no longer wrapped in `run_git`. Its stderr is captured. The folder "remains" when anything exists at the path afterwards (`-e` or `-L`). If git failed but nothing remains (for example only removing its admin directory failed), the postcondition is met: print git's command and stderr as a note, set `WT_OK=ok` and continue exactly as after a clean removal (the following `worktree prune` drops a leftover registration; a branch that still cannot be deleted fails as today). If something remains and the fallback does not remove it: print the failing command and git's stderr, set `WT_OK=fail`, and continue. Then: no branch deletion (`branch_local=skipped branch_remote=skipped`), the soft `worktree prune` and the fast-forward (with its escalation and re-render) run as usual, and the script ends with `print_result` and exit 1, with no `run.end` and no `READY` line.

No `run.end`, as today: the run is not finished, and `assert-phase.sh cleanup` would also fail on the folder. Branch deletion is skipped although the content check would protect it: the branch is what lets someone inspect or re-attach the leftover, and a re-run after removing the folder deletes it through the recorded-branch path.

### 2. Conditions for `rm -rf`

All must hold. The first one that does not is printed as the reason, and nothing is deleted. A condition that cannot be evaluated (a command fails, `/proc` is missing) does not hold.

Captured **before** git removes anything:

1. `--force-teardown` was not given (so the lease, holder and fixture checks really passed rather than being overridden).
2. `git worktree list --porcelain` names exactly `WORKTREE_PATH` as a worktree with a branch checked out, and names no other worktree beneath it.
3. It is this ticket's: the ticket's run log records, in `run.start` events for this path, exactly one branch (`recorded_branch`, already used by CON-205), and it is the checked-out one.
4. Nothing uncommitted would be lost. `git status --porcelain -z --no-renames --untracked-files=all --ignore-submodules=none` succeeds and every entry it prints is one of the two kinds a finished run leaves behind:
   - a path under `openspec/changes/` whose file name is `workflow-state.md` (run state, written after the last commit);
   - an untracked regular file (not a symbolic link) under `openspec/changes/` that is byte-identical (`cmp`) to the persisted copy at the same relative path in `.concertino/runs/<TICKET_ID>/evidence/` of the main checkout (the auditor's report, written after the push, is persisted this way), so deleting it loses nothing.
   In addition `git ls-files -v` shows no `assume-unchanged` or `skip-worktree` entry, because `status` does not report changes to those. Ignored files (`node_modules/`, build output, logs: the ticket's case) do not count, exactly as for git's own non-forced removal.

Anything `git status` prints on stderr also counts as "cannot be evaluated": an unreadable folder is only a warning there, and its entries would be missing from the list.

Condition 4 also covers what `status` can be told not to see:
- Configuration: `status` is run twice, once with `core.fileMode=true`, `core.ignoreCase=false`, `core.fsmonitor=false`, `core.untrackedCache=false`, `core.trustctime=true` and `core.checkStat=default`, and once with no override. Every entry of either run must be an allowed one, and a failure or stderr output of either refuses. An override can also make `status` report less (`core.ignoreCase=false` where an ignore negation differs in case from the file), so neither run alone is enough.
- Submodules: every mode `160000` entry of `git ls-files -s` whose path exists must be an empty directory (not a link). A submodule's own `assume-unchanged` flags and `status.showUntrackedFiles` hide work from the outer `status`, and `status` does not look into an uninitialised submodule's folder at all. No recursive check: not deleting is the simpler answer.
- Filters: `git check-attr filter` must report `unspecified` or `unset` for every tracked file, because a clean filter decides what `status` compares. A repository using Git LFS therefore never gets the fallback.

Not covered, by choice: ignored files and whatever lies inside them, including a nested repository (ignore rules from `.gitignore`, `info/exclude` or `core.excludesFile` count alike, as for git's own removal); differences that line-ending, `ident` or `working-tree-encoding` conversion removes; and the contents of a hand-made `.git` folder below the root, which git never lists. A `core.worktree` that points elsewhere is already refused when the script derives the repository root (CON-211).

Checked **after** git failed:

5. `git worktree list --porcelain` succeeds and no longer names the path, or any path beneath it.
6. The path is not a symbolic link, is a directory, and resolves (`cd -P`) to itself.
7. It lies strictly inside `${REPO_ROOT}/${CONCERTINO_WORKTREE_BASE:-.concertino/worktrees}` after that folder's links are resolved; that folder is neither the main checkout nor a parent of it; and the path is neither the main checkout nor a parent of it.
8. `/proc/self/mountinfo` is readable and names no mount point at or beneath the path (`rm -rf` would delete through it). The mount-point field is compared after decoding its octal escapes (`\040` and so on).
9. `/proc` exists and `worktree_holders` (the CON-171 cwd probe, one pass) reports nothing.

Then `rm -rf -- "$WORKTREE_PATH"`, and the folder is probed again. `rm -rf` removes a symbolic link, never its target; a hard-linked file is only unlinked, so the main checkout's `node_modules` (CON-351) keeps its contents. The fallback runs no `chmod`, which would change the shared inode.

Alternative considered: delete whenever git no longer lists the path (the ticket's suggestion). Rejected: it would extend deletion to worktrees with uncommitted work after a partial failure, and to any path a caller passes.

The fallback never applies when git reported success: something then re-created the folder, and whoever did may still be writing.

### 3. Exit status

Fallback succeeded: `worktree=ok`, a stderr note carrying git's error, and the run proceeds normally (exit 0 is possible). Folder remains: exit 1 as described in decision 1. The message gives the exact path. When git no longer lists it, it says to check the folder and remove it by hand, then re-run the same command, which then records `run.end`. When git still lists it (it refused outright, for example a locked worktree), it says that git's error above must be resolved first and then the command re-run.

## Risks / Trade-offs

- A writer with its cwd elsewhere can re-create files during `rm -rf`. `rm` then fails or the re-probe finds the folder: reported as left in place.
- The cwd probe cannot read other users' processes (unchanged limitation of CON-171).
- A worktree with stray untracked files is left in place; the fast-forward still runs and the path is reported. That is the intended direction of error.
- Time passes between the checks and `rm`. The path is this ticket's own worktree folder, unregistered by then, so no other lane is expected to use it.

## Planner Notes

Self-approved: the two allowed kinds of uncommitted entry (condition 4) and skipping branch deletion (decision 1). Helpers stay inside `cleanup.sh`, because test fixtures copy `lib/` files one by one.
