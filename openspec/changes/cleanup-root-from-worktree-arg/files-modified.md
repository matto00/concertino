- `core/scripts/cleanup.sh` — derive and verify the target repository from `WORKTREE_PATH`, strip `GIT_*`, cd into it, and take helpers and the env file from it
- `scripts/concertino/cleanup.sh` — rendered copy of the above
- `test/scripts/cleanup.test.sh` — CON-211 target-resolution cases; absent-worktree fixtures moved under `primary/.concertino/`; CON-131 6.1 retargeted to the new failure message
- `test/scripts/phase4-teardown-guard.test.sh` — comment above 9.5 updated for argument-based resolution

Root cause (CON-211): `cleanup.sh` resolved `REPO_ROOT` with `git rev-parse --show-toplevel` in the caller's cwd.
Probe: `bash test/scripts/cleanup.test.sh` with the new cases against the unfixed script.
Probe output: `203 passed, 32 failed`, including `FAIL cross-repo: B's worktree is gone` (expected absent, got present). With the fix: `235 passed, 0 failed`.

Source edit provenance: the `cleanup.sh` edit (both copies) was not made by the executor, whose own attempt was refused by auto mode. The driver session reports making it after the owner's approval.
