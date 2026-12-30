## Why

Every merge makes the next PR merge the base branch and repeat its tests, reviews and CI. HEL-606 took 5 h 40 min from its turn to its merge, about 1.5 h of it CI. GitHub's PR stacks merge several PRs in one atomic operation, with one squash commit per PR (Helio's stack 459 did it on 2026-08-28).

## What Changes

- A finished ticket can be *offered* for a stack instead of getting its own PR.
- `stack.sh` joins two or more offered tickets into a *stack run* (`STACK-<n>`): a run of its own, with a worktree holding all of them, one commit per ticket.
- One evaluator and one final skeptic review the top of the stack and answer each ticket separately. The auditor does the same.
- New `check-stack-readiness.sh` and `merge-stack.sh` verify every member and merge all or nothing, pinned to the audited heads, then compare what landed with them.
- `check-gate-verdicts.sh` judges a stack run: the design gate and evaluator of each member, and the evaluator and final gate of the stack.
- A stack with a ticket reserved for the owner can only be built as a human's stack, which no script merges.
- New settings `agentMerge.stacks` (default `false`) and `agentMerge.stackLowerChecks`. `agentMerge.stacks: true` adds one permission rule for `merge-stack.sh`.
- Merging a single ticket does not change.

## Capabilities

### New Capabilities

- `ticket-stack-merge`: forming, reviewing, checking and merging a stack of finished tickets.

### Modified Capabilities

- `gate-verdict-assertion`: which verdicts a stack run needs.

## Impact

`core/scripts/` (new: `stack.sh`, `check-stack-readiness.sh`, `merge-stack.sh`, `lib/stack.cjs`, `lib/stack-common.sh`, `lib/protected-paths.sh`; changed: `check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/ci-gate.sh`, `lib/ci-rollup.cjs`, `check-merge-readiness.sh` (a function moved out, no behaviour change), `check-agent-merge-permission.sh`, `lib/merge-settings.cjs`, `assert-phase.sh`, `setup-worktree.sh`, `cleanup.sh`), their rendered copies, the orchestrator, evaluator, skeptic and auditor roles, `lib/config.js`, `lib/cli/claude-settings.js`, the schema, docs, the fleet-driver skill, tests. **It changes how agents may merge and adds a permission rule, so the owner merges this PR.**
