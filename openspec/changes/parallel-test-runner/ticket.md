# CON-362: The full test run takes under 12 minutes in CI again

## Description

`npm test` finishes in under 12 minutes in CI and uses the cores it is given, with the same tests as today.

**Why:** Every PR waits for CI at least once, and each lane runs the same suite on this machine before a review. CI took about 14 minutes until 2026-12-29. Since CON-323 added its stack tests it takes 28 to 48. Of the 34 minutes measured in one run, the 5,035 Node tests take about one. The rest is shell test files that run one after another.

## Done when

* Shell test files run several at a time. The number follows the cores available to the process, and can be set by hand.
* Test files are found by name, and not listed one by one in `package.json`. A file that is deliberately left out is listed with its reason. Every file that runs today still runs, shown by a comparison of both lists.
* One failing file fails the run, and its full output is shown under its name. A file that crashes, hangs or is not found also fails the run.
* The two required checks are still called `test (16)` and `test (22)`, and each still covers the whole suite.
* Both checks take under 12 minutes in three CI runs in a row. If one file alone is longer than that, it is split without dropping a case.

## Must not

* Remove, skip or weaken a test, or shorten a wait that a test is about.
* Hide a test that only fails when it runs beside others. Fix its shared state, or run it alone with the reason written down.

## Fields

Priority: High. Surfaces: ci-merge. Origin: followup of CON-323. Decide: none.

## Delivery constraints (from the fleet driver, not the ticket)

* Do not change anything under `core/scripts` to make a test pass in parallel; report a real race instead.
* Before the final review: at least five full parallel runs without a failure, with results shown.
* The project has no dependencies; add none. The runner must run on Node 16.
* On a developer machine the runner respects `taskset` and never takes every core by default (owner rule: at most 3-4 workers).
* Keep the change small.
