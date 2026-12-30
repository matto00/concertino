## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=0`, so there are no earlier change requests.
- The bug is as described. In `core/scripts/lib/ci-rollup.cjs` (`dropSuperseded`), a completed run is added only when `!seen[r.id]`, so a run with a successful visible check and conclusion `failure` is never added.
- The single-PR path does not read workflow runs. `judge` calls `dropSuperseded` only with `opts.runs`, and `lib/ci-gate.sh` sets `--runs` only for the `superseded` argument.
- The delta's MODIFIED requirement keeps all 13 scenarios of the binding spec (`openspec/specs/ticket-stack-merge/spec.md`, lines 176-232) and adds one. `openspec validate stack-run-conclusion-blocks --strict` answered "is valid", exit 0.
- D7 holds against the code. For a run with a check that ran nothing is added today, and D3 clears a subset of what is superseded today. In the deferred case (D4) a running entry is in the list, so the verdict is not PASS.
- I read the existing assertions in `test/ci-rollup.test.js` and cases C5 to C10 of `test/scripts/merge-stack.test.sh` against D1 to D5 and found none that would have to change.
- AC1 maps to D1 to D5 and tasks 1.1, 2.2 and 2.4. AC2 maps to task 2.1 and the new scenario. AC3 maps to tasks 1.1 and 3.1.

### Stated selection criterion
"a bad end of a run is never passed over without proof that its work was redone; nothing refused today is accepted." (design.md, Goals). D3 applies it: "Rejected: conclusion `success` alone. A light run (test jobs skipped) would then clear a full run whose hidden job failed, though none of that work was redone."

### Verdict: REFUTE

The rule in design D1 to D5 is sound. The spec delta, which becomes the binding spec, does not state it consistently.

### Change Requests
1. `specs/ticket-stack-merge/spec.md`, MODIFIED scenario "A superseded run": it says a one-attempt run that ended `cancelled`, `failure` or `timed_out` is hidden by a newer successful run "that ran every check that had run in it again", and then "only the newer run is judged". A `failure` or `timed_out` run with no check that ran meets this vacuously. That contradicts D1 ("with none it stays"), the ADDED requirement text ("or that ended `failure` or `timed_out` and had a check that ran"), the scenario "An older run that failed with no check" in the same requirement, and the existing assertion "stack: a superseded run that ended badly with no check counts, unless cancelled once". An implementation that follows this scenario accepts an answer that is refused today. State that for `failure` and `timed_out` the run must have had a check that ran.
2. Same file, ADDED scenarios "A newer run is still running" and "A newer run did the work again" (through "such a one-attempt run"): "such" refers to "Every visible check passed", which a `failure` or `timed_out` run with no checks also meets. For that run D4 and the requirement text say the end is not deferred and no newer run clears it, so the verdict is a refusal, not pending, and a newer successful run does not unblock it. Word both scenarios so that they cover only a run that D1 says can be cleared.

### Non-blocking notes
- Task 2.1: if D3 does not share the `ranAgain` helper with the check-entry filter, the run-level rule can keep "workflow CI (FAILURE)" under the `allRan: didRun` mutant, and a test that asserts only the verdict would still pass. Assert that the message names the job.
- D1 says a missing, empty or other value blocks. `classify` reads an added conclusion that is a non-string, or a word in `RUNNING` such as `pending`, as running, so the result is a wait and then a refusal, not an immediate FAIL. It never passes. Adding such values as `UNREADABLE` would match the table.
- Task 3.2: the paragraph in `docs/ticket-stacks.md` under "When a newer CI run replaces an older one" that says "One that ended badly without running any check counts, unless it was cancelled and never re-run" needs to change with the new rule. A newer run must now be successful, or be waited for.
