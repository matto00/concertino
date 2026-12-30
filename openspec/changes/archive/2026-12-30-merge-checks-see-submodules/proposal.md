## Why

A repository can tell git to leave a submodule out of comparisons (`ignore = all` in `.gitmodules`, or `diff.ignoreSubmodules`). The merge checks call git without overriding this, so a moved submodule passes "changed since the review" and the protected-path check unseen.

## What Changes

- Every `git diff`, `git diff-tree` and `git status` in `core/scripts` whose result decides about a merge, a stale review, a protected path or the deletion of a merged branch passes `--ignore-submodules=none`.
- The command that the stack's review notes print for reading a ticket's change passes it too, and so do the diff commands that the executor, evaluator, skeptic and auditor roles and the verification law tell an agent to run.
- The rendered copies in `scripts/concertino/` are rendered again.
- A new test file covers the behavior with `ignore = all` set.
- `squash-branch.sh` is not changed here (another ticket is changing it).

## Capabilities

### New Capabilities

- `submodule-visibility`: the delivery and merge checks see a moved submodule whatever the repository says about ignoring it.

### Modified Capabilities

## Impact

`core/scripts/`: `check-gate-verdicts.sh`, `lib/protected-paths.sh`, `check-gate-chain-change.sh`, `assert-phase.sh`, `stack.sh`, `check-stack-readiness.sh`, `lib/ticket-state.sh`, `cleanup.sh`; their copies under `scripts/concertino/`; `core/roles/` (auditor, skeptic, evaluator, executor); `core/laws/verification-before-completion.md`; `test/scripts/`. A repository with no submodules, or with no ignore setting, behaves as before.
