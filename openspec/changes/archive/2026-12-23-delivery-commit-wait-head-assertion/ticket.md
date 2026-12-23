# CON-225: Delivery phase has no bounded in-turn wait for a commit that outlives the tool timeout, so orchestrators end their turn and stall the lane

## Description

When a consumer repo's `pre-commit` chain runs longer than the harness tool timeout, the `git commit` is backgrounded. The orchestrator then has no bounded in-turn mechanism to wait for it, so it ends its turn ("waiting for the Husky chain to finish"). The run is not terminal and nothing wakes it.

Field evidence (helio, 2026-09-17/18): three yields across two lanes, on a CI poll, on `squash-branch.sh`'s commit and on the archive commit. Prose warnings did not fix it.

`COMMIT_EDITMSG` presence is not "this commit finished": it can hold an earlier attempt's message while the current chain runs. The authoritative signal is HEAD movement, not sentinel presence.

## Scope (from the ticket)

* Give Delivery a bounded, in-turn wait for a commit whose hook outlives the tool timeout, built on `await-sentinel.sh`, asserting HEAD moved rather than a sentinel existing.
* Bound it on wall clock, never iteration count.
* Never re-run or re-invoke the commit as a recovery: a second commit races the live hook against the same index.
* The role's Delivery instructions state that ending a turn while a commit or CI poll is outstanding is a stall, with the bounded wait as the prescribed alternative.

## Acceptance criteria

* A run against a repo whose `pre-commit` exceeds the tool timeout completes Delivery without a driver nudge.
* A mutation proves the wait is real: make the hook fail, and the wait must surface the failure rather than reporting success or hanging unbounded.
* The completion assertion is shown to go red when HEAD has not moved (it is not satisfiable by sentinel presence alone).

## Premise check at c3e8968 (narrows this run's scope)

CON-184 (17c8040) already added a generic rule to every role doc: long per-call timeout, wait in-turn, do not re-run, check the effect. What is missing, and in scope: a mechanical commit wait that asserts HEAD moved, its failing-hook and unmoved-HEAD tests, and Delivery instructions that use it. Out of scope: CON-226, executor commits, git push hooks.
