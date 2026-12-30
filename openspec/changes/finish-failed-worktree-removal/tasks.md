## 1. Script

- [x] 1.1 In `core/scripts/cleanup.sh`, capture the pre-removal facts (design decision 2, conditions 1-4)
- [x] 1.2 Replace the `run_git "remove worktree"` call with a deferred failure (decision 1): `WT_OK=fail`, git's command and stderr printed
- [x] 1.3 Add the guarded fallback (conditions 5-9) and the reason message
- [x] 1.4 Skip branch deletion when the folder remains; after the fast-forward and re-render, exit 1 with `RESULT`, no `run.end`, no `READY`
- [x] 1.5 Update the header comment
- [x] 1.6 Render `scripts/concertino/cleanup.sh` with this branch's own `bin/concertino` into this worktree and commit it

## 2. Tests (scratch repositories only)

- [x] 2.1 New `test/scripts/cleanup-worktree-removal.test.sh`: reproduce a failed removal with a real git failure (a folder without write permission; skip as root) and with a `git` PATH shim that unregisters, leaves ignored files and exits non-zero
- [x] 2.2 Cover each scenario of the two added requirements, including that the fast-forward happens, and that a modified tracked file under `openspec/changes/` and an untracked file in another change folder each leave the folder in place
- [x] 2.3 Show that symlinks and `cp -al` hard links into the main checkout leave the main checkout intact
- [x] 2.4 Mutation check, on scratch copies of the script only: removing each testable condition turns a case red (record the results in the handoff)
- [x] 2.5 Run the existing cleanup and stack tests, then the full suite
