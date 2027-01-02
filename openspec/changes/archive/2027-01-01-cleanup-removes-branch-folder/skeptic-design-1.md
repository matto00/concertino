## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 521e732f15e44e5200ffb49bac525b6774e406b5. The change folder is untracked, as expected before building.

### What I verified (with evidence)
- Ticket: read CON-119 from Linear. `ticket.md` carries the same three "Done when" items and two "Must not" items, and the issue has no comments.
- Earlier reports: `prior-reports.sh` printed `READY count=0`.
- Artifacts read: proposal, design, tasks and `specs/cleanup-branch-folder`. No placeholder or deferred decision found.
- Coverage of the acceptance criteria:
  - Empty branch folder removed: decision 1, spec scenario 1, task 1.1 (shown failing first).
  - Folder with content stays and cleanup succeeds: plain `rmdir` with `|| true`, decision 4, task 3.1.
  - Base never removed: the `"<base>"/?*` pattern excludes the base itself. Task 3.1 covers the one-part branch.
  - Nothing outside the base, no sweep of earlier tickets: decisions 1 to 3. Only the parent of the given path is touched.
- `core/scripts/cleanup.sh`: `WORKTREE_PATH` is canonicalised both when present and when absent (with `.` and `..` refused in the absent part). `WT_OK=ok` is set only when nothing remains, or when the path was already no directory. `_canon_dir` and the base expression (in `_wt_postcheck`) exist as the design says.
- `core/scripts/setup-worktree.sh`: the path is `${REPO_ROOT}/${WORKTREE_BASE}/${BRANCH}`, and no holding folder is created before `git worktree add`.
- Rendered copy: differs from core only by the banner line (`diff <(sed 2d ...)` printed `same`).
- The leftover exists: 97 empty directories at depth 2 under the main checkout's `.concertino/worktrees` (read only).
- `test/scripts/cleanup-worktree-removal.test.sh:472` swaps the holding folder for a symlink. In that case the worktree stays (`WT_OK=fail`), so the new step does not run there.

### Stated selection criterion
none stated

### Verdict: CONFIRM

### Fix before merge
- `openspec/changes/cleanup-removes-branch-folder/design.md`, Risks bullet: the sentence "That needs two tickets with the same type and slug, and a second run of setup covers it." is wrong for a two-part branch, where `<type>` is the holding folder (decision 2), so two tickets of the same type are enough. Replace it with: "That needs two tickets that share the holding folder (the same type and slug, or only the same type with a two-part branch), and a second run of setup covers it."

### Non-blocking notes
- The spec scenario "The worktree was already absent" cannot be reached when the worktree base is outside the repository: the script already refuses an absent path outside the repository before the new step. The default base is inside it. Nothing to change in the code.
