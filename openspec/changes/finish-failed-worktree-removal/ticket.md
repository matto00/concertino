# CON-274: cleanup.sh's worktree removal can fail with "Directory not empty," aborting before the fast-forward step

## Description

In a Phase-4 cleanup, `cleanup.sh --phase4` failed with `error: failed to delete '<worktree>': Directory not empty`. `git worktree remove --force` had already unregistered the worktree, but left real files behind (`node_modules/`, build output, logs; nothing was open). Because the script exits on that failure, the fast-forward of the base branch never ran and local `main` stayed stale until someone finished by hand.

Scope: make the worktree removal more robust to this failure, for example a plain `rm -rf` fallback after `git worktree remove --force` fails, and/or reorder so that a removal failure does not block the fast-forward from at least being attempted.

## Acceptance Criteria

- A `git worktree remove` failure that leaves files behind no longer prevents the fast-forward from being attempted.
- When it is safe to do so, the leftover folder is removed by the script.
- The script deletes only when safety can be shown; otherwise it leaves the folder, names its exact path, and ends with a failure status.
- Deleting the leftover never follows links out of the folder and never changes the main checkout's files (including hard-linked `node_modules`).

## Constraints (fleet driver)

This code deletes, and other lanes' worktrees with uncommitted work lie next to each other. Default to not deleting. Tests only in scratch repositories under a temporary folder. Keep the change to the removal and what follows from it (other lanes edit `cleanup.sh`). Related tickets CON-119, CON-292, CON-276, CON-269, CON-250, CON-273 are out of scope.
