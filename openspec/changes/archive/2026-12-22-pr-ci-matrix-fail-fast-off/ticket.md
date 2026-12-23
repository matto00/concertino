# CON-196: PR CI has been red on main since 2026-09-11, on two different flaky process-teardown assertions

## Description

`main`'s PR CI failed on consecutive runs from 2026-09-11 on two different assertions about bounded waits and child-process teardown (`CON-180 repro: its reason describes the STALE content`, and `self-test: after cleanup, assert_children_dead reports it gone` in `test/scripts/emit-event.test.sh`). Separately, the matrix in `.github/workflows/pr-ci.yml` uses the default `fail-fast: true`, so when one Node version fails the other is `cancelled`, which `gh pr checks` renders as `fail`: a reviewer sees two red jobs when only one failed.

Suggested scope as filed:

* Diagnose both assertions and fix each, without loosening a guard that is catching something real.
* Set `fail-fast: false` on the matrix so cancelled-vs-failed is never conflated.
* Get `main` back to green, then keep it there.

## Scope for this run (after the premise check, 2026-12-22)

The two assertions were already fixed on main (CON-200 #142, CON-189 #143) and main is green. Only the second bullet is left.

## Acceptance criteria

1. The `test` job's matrix in `.github/workflows/pr-ci.yml` sets `fail-fast: false`, with a short comment saying why.
2. Nothing else about the workflow changes: triggers, `permissions`, matrix versions, job names and steps stay as they are.
3. The `pr-ci` spec states that each matrix leg runs to its own result.
4. CI on the PR is green on both matrix legs.

## Out of scope

The two teardown assertions (already fixed), branch protection, and any test or script change.
