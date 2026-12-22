## Why

`cleanup.sh` computes `REPO_ROOT` with `git rev-parse --show-toplevel` in the caller's cwd. Driven from another repository's session, Phase-4 teardown targets the wrong repository and fails. The same ambient-cwd assumption reaches the auditor-lease check (it can look in the wrong repo and find no lease, which fails open), the `run.end`/`gate.warning`/escalation events, and the TUI probe.

## What Changes

- `cleanup.sh` derives the target repository's main checkout from the `WORKTREE_PATH` argument only, before any side effect.
- It fails with a clear message and `not-attempted` RESULT fields when that derivation is impossible; no cwd fallback.
- It drops ambient `GIT_*` variables and, after resolution, changes into that main checkout, so every helper it runs resolves the same repository.
- Submodule and separate-git-dir layouts, where the checkout cannot be verified, fail loudly.
- Helper programs and `.concertino.env` are taken from the target repository when it has them, not from another repository that happens to own the script.
- Cross-repo tests with throwaway repositories.

## Capabilities

### New Capabilities

- `cleanup-target-resolution`: how Phase-4 cleanup identifies the repository it operates on.

### Modified Capabilities

(none)

## Impact

`core/scripts/cleanup.sh` and its committed rendered copy `scripts/concertino/cleanup.sh`; `test/scripts/cleanup.test.sh` (and any teardown test that relied on cwd). No CLI change, no permission, settings or agent-guard change.
