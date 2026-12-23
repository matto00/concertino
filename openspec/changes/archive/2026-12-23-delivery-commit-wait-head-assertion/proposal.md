## Why

A Delivery commit whose `pre-commit` hook outlasts the tool call is backgrounded, and orchestrators have ended their turn on it, stalling the run. CON-184 added a prose rule to wait in-turn and "check the effect", but nothing checks that HEAD moved, so a wait can report success while measuring nothing.

## What Changes

- New script `await-commit.sh`: records HEAD before a commit command, waits (bounded, wall clock) for that command's exit status, and succeeds only if the status is 0 and HEAD moved.
- Orchestrator Phase 3 runs every commit (squash, archive, later report commits) through that wait, and states that ending a turn while a commit or CI poll is outstanding is a stall.
- Tests with real git repos: a slow hook, a failing hook, an unmoved HEAD.

## Capabilities

### New Capabilities

- `delivery-commit-wait`: the bounded in-turn wait for a Delivery commit and its completion assertion.

### Modified Capabilities

None.

## Impact

`core/scripts/await-commit.sh` (and its rendered copy under `scripts/concertino/`), `core/scripts/README.md`, `core/roles/orchestrator.md`, one new `test/await-commit.test.js`. No change to `.claude/settings.json`, permissions, the agent guard, `squash-branch.sh`, `await-sentinel.sh` or `package.json`.
