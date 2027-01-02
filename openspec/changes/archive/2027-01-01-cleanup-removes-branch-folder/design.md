## Context

`setup-worktree.sh` builds the path as `${REPO_ROOT}/${CONCERTINO_WORKTREE_BASE:-.concertino/worktrees}/${BRANCH}` and lets `git worktree add` create the folders. `cleanup.sh` already canonicalises `WORKTREE_PATH` (`pwd -P` of the worktree, or of its nearest existing ancestor plus the missing part).

## Decisions

1. **One `rmdir`, one folder.** After the block that sets `WT_OK` (and `git worktree prune`), when `WT_OK=ok`: take the parent of `WORKTREE_PATH`; canonicalise the worktree base with `_canon_dir`; if the parent matches `"<base>"/?*`, run `rmdir -- "<parent>" 2>/dev/null || true`. If the base cannot be entered, do nothing. No `rm -r`, no `find -delete`, no loop. Both sides are canonical, so a base reached through a symlink still matches, and a holding folder that resolves to a place outside the base is left alone.
2. **Only the immediate parent.** In the usual layout that is `<slug>`; `<type>` stays. A branch with more slashes loses only its innermost folder. A two-part branch (`<type>/<TICKET>`) has `<type>` as its holding folder, which is removed if empty. A one-part branch is held by the base itself, which the `?*` pattern never matches.
3. **The already-absent path removes it too.** `WT_OK=ok` there as well. This is the re-run after a removal that did not finish (the CON-274 message tells the operator to remove the folder by hand and re-run). It still touches only the parent of the path it was given, so it is not a sweep over earlier tickets.
4. **Silent.** A folder that stays (not empty, no permission, already gone) is not a failure: no message, no change to the exit status or the `RESULT` line.

## Risks / Trade-offs

- Concurrent setup: `rmdir` is atomic, so a folder that already holds another worktree is never removed. `setup-worktree.sh` creates no folder itself. A parent removed before `git worktree add` runs is created again by git. A parent removed in the instant between git creating `<slug>` and creating `<TICKET>` in it would make that `git worktree add` fail (from knowledge of git, not tested). That needs two tickets that share the holding folder (the same type and slug, or only the same type with a two-part branch), and a second run of setup covers it. Accepted, not widened here.
