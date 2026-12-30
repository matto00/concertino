## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: 2cf58e3740feae9c22a399c9bd68527c5d0de879, against base b49638d4348674437d8c01500d0deaf8849be710.

### Phase 1: Spec Review — FAIL

Issues:

- The fallback can delete uncommitted work that lies inside an initialised submodule of the ticket worktree. This breaks the first conditions of "cleanup.sh finishes a failed worktree removal only when it can show that is safe" ("no uncommitted or untracked change other than these" and "No file was marked `assume-unchanged` or `skip-worktree`"), and the acceptance criterion "deletes only when safety can be shown". Both cases were reproduced in scratch repositories with the test file's own fixture:
  - A submodule file marked `assume-unchanged` and then modified: exit 0, folder deleted, the modification gone. `git ls-files -v` in `core/scripts/cleanup.sh:734` does not look inside submodules.
  - A submodule with `status.showUntrackedFiles=no` and an untracked file: exit 0, folder deleted. The `--untracked-files=all` at `core/scripts/cleanup.sh:708-709` does not reach the child `git status` that git runs inside the submodule. This also happens when the setting is only in the user's global git config, which makes it a realistic setup and not only a contrived one.
  - Control: a plain modified submodule file with no such setting is correctly refused (` M sub`).
- Everything else in Phase 1 passes: the fast-forward is attempted, no branch is deleted and no `run.end` is recorded while the folder remains, tasks match the diff, the change stays in scope, and `CONSTRAINTS` is empty. The reversed assertion in `test/scripts/cleanup.test.sh` matches the new requirement.

### Phase 2: Code Review — FAIL

Gate: `test` answered REUSED. The stored log shows `npm test`, 200 of 200 files passed, exit status 0, on a commit that differs from 2cf58e3 only in files under `openspec/`. The new test file was also run fresh here: 385 passed, 0 failed.

Checked and found sound:

- Every `return 1` path of the pre- and post-checks sets `WT_UNSAFE`, so a failed check cannot fall through to `rm -rf`.
- Failed `git status`, warnings on stderr, a corrupt index, an unreadable run log and a failing `mktemp` all leave the folder in place (probed or covered by a case).
- `rm -rf` is limited to the canonical path, strictly inside the worktree folder, and does not follow links. Hard-linked files in the main checkout keep their contents.
- Octal decoding of mount points with `printf %b` works for space, tab, newline and backslash.
- Two mutants re-run independently (dropping the stderr check, dropping the holder check) each turn their case red.
- The rendered copy differs from the core script only by the sync header. No local paths in the committed diff.

Issues: the submodule gap above.

### Phase 3: UI Review — N/A

No UI review is configured and the change has no UI.

### Overall: FAIL

### Change Requests

1. `core/scripts/cleanup.sh`, `_wt_precheck` (lines 706-743): do not allow the fallback when it cannot show that submodules hold no hidden work. The simplest form, erring towards not deleting, is to set `WT_UNSAFE` and return 1 when the worktree has an initialised submodule (a mode `160000` entry in `git ls-files -s -z` whose path holds a `.git`; a failed command or unreadable output must also refuse). The alternative is to check each submodule recursively for both conditions (`-c status.showUntrackedFiles=all` on the `status` call covers the untracked case, but not the `assume-unchanged` / `skip-worktree` one).
2. Add cases to `test/scripts/cleanup-worktree-removal.test.sh` for the two reproductions (submodule file marked `assume-unchanged` and modified; untracked submodule file with `status.showUntrackedFiles=no`), show that they fail without the fix, re-render `scripts/concertino/cleanup.sh`, and state the rule in `design.md` condition 4 and the spec delta.

### Non-blocking Suggestions

- `recorded_branch` skips unparseable log lines. That behaviour predates this change, but it now feeds a deletion condition. It is backed by the comparison with the checked-out branch, so no change is required.
