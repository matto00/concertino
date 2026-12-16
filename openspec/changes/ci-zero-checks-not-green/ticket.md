# CON-207: check-pr-mergeable.sh returns PASS on an empty statusCheckRollup, so zero checks read as green

## Description

`check-pr-mergeable.sh` returned PASS for a PR whose `statusCheckRollup` was empty. That is the normal state for the first seconds after `gh pr create`, before GitHub has registered any check run. The gate therefore cannot tell "no checks have started" from "all checks passed", and it fails in the unsafe direction at the moment every lane calls it. CON-185 plans an automated merge gate on top of this one (not part of this ticket).

Direction: fail closed and separate three states (no checks yet, checks running, checks complete and successful). Require the known required check names (`test (16)` and `test (22)` in this repo) to be present and successful. Related trap: `gh pr checks` shows a fail-fast CANCELLED leg as `fail`, and a running check is blank under a `.conclusion // .state` probe.

## Acceptance criteria

1. An empty `statusCheckRollup` yields a non-PASS result with a message distinguishing "no checks yet" from "checks failed". Owner ruling 2026-12-15 (`explicit-opt-out`): the one exception is a repo whose config explicitly declares that it has no CI. It passes, and says that no CI was checked.
2. A rollup with checks still in progress yields non-PASS.
3. A PASS requires every required check to be present and successful; absence of a required check is never a pass.
4. A test covers the empty-rollup case and fails before the fix.
5. A cancelled leg is not reported as a plain failure, and a running leg is not reported as blank/unknown-green.

## Scope notes

- `check-merge-readiness.sh` condition 1 has the same loop and is fixed in the same change.
- The refusal message for "no checks" names the config setting to add.
- Stale-commit route (after the script's own base merge and push, the old commit's green rollup is read and the new commit then passes): prove red first, then close; if large, list as a follow-up.
- Exit 3 plus `PENDING` keeps its meaning: still running, come back.
- No config edits in rama, graft or helio. Not here: CON-185, CON-283, CON-224, CON-295.
