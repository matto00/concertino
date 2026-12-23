# CON-219: The verification-vacuity document restates its instance counts in four places, so adding an instance silently drifts the totals

## Description

Found by the CON-192 delivery lane, which hit the drift twice and disclosed it rather than quietly patching the numbers.

`docs/verification-vacuity-2026-09.md` (and its accompanying `class-evidence.md`) restate instance counts and coverage figures in four separate places. Adding or reframing a single instance requires updating all four by hand, and a missed one is invisible — the document still reads as coherent.

Observed cost: it consumed two review rounds and an owner escalation on CON-192. Section D read "6 of 13" after a fourteenth instance was added, while task 7.3 said 14. The correction had to be derived (`8 caught + 3 missed = 11`, `overlap=0`) rather than typed. Re-opening the section to fix one number re-triggers the cascade.

## Suggested direction

Derive every count from a single machine-readable source — the instance list itself — rather than restating it in prose. Options, cheapest first:

1. Keep the instance table as the sole source and generate the summary figures (totals, caught/missed splits, per-family counts) at build or test time, asserting the rendered document matches.
2. Failing that, add a test that recomputes each stated figure from the instance list and fails on mismatch.

Either way the check must be demonstrably failable. Mutate one instance and confirm the check goes red.

## Acceptance criteria

1. Every instance count and coverage figure in the document derives from a single source; no figure is independently restated in prose.
2. Adding one instance updates all dependent figures without hand-editing more than one place.
3. A test detects a deliberately introduced inconsistency and fails before the fix (positive control included).
4. The existing document's figures are verified correct as of the fix, not assumed.

## Context

Related: CON-192 (Done), CON-218 (Done, #177). Blocks CON-220 (add a further instance; out of scope here).
Premise check (2026-12-23): minor staleness only; see the run's premise-validation.md. `class-evidence.md` now lives at `openspec/changes/archive/2026-09-17-followup-survival-report/class-evidence.md`.
