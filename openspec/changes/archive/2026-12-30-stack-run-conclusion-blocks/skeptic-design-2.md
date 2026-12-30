## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=1`; I read `skeptic-design-1.md` in full.
- `openspec validate stack-run-conclusion-blocks --strict`: "is valid", exit 0.
- The MODIFIED requirement keeps the 13 scenarios of the binding spec (`openspec/specs/ticket-stack-merge/spec.md`, from line 176) and adds "One name, skipped and successful in the newer run". Its requirement text, which carries the CON-358 rule, is unchanged.
- The bug is in the code as described: `dropSuperseded` in `core/scripts/lib/ci-rollup.cjs` adds a completed run only when `!seen[r.id]`.
- D1's note on unreadable conclusions holds against `classify`: with status `COMPLETED`, a non-string conclusion or a word in `RUNNING` is read as running, so adding it as `UNREADABLE` is needed.
- D2: a kept entry that is failed, cancelled or running cannot yield PASS in `judge`. D6: `judge` fails on any failed entry, required or not.
- D4 and D7: a run that is not completed is pushed as an entry with its own status, so for GitHub's run statuses the verdict stays short of PASS. See note 2.
- I read the CON-323 and CON-358 tests in `test/ci-rollup.test.js`, including the 36-case table and the no-check assertions, and cases C1 to C12 of `test/scripts/merge-stack.test.sh`, against D1 to D5. I found no expected verdict that would change. No test was run at this gate.
- Task 2.1: the mutant it names (`allRan: didRun`) lets the SKIPPED-then-SUCCESS order count as run, so with the shared helper the test can fail.
- `check-stack-readiness.sh` step 4, the `ci-gate.sh` header and the docs bullet that tasks 3.1 and 3.2 name exist with the quoted text.
- Coverage: AC1 by D1 to D5 and tasks 1.1, 2.2, 2.4; AC2 by task 2.1 and the new scenario; AC3 by tasks 1.1 and 3.1. The single-PR path never passes `opts.runs`.

### Stated selection criterion
"a bad end of a run is never passed over without proof that its work was redone; nothing refused today is accepted." (design.md, Goals)

### Prior change requests
- skeptic-design-1.md #1: "`specs/ticket-stack-merge/spec.md`, MODIFIED scenario "A superseded run": it says a one-attempt run that ended `cancelled`, `failure` or `timed_out` is hidden by a newer successful run "that ran every check that had run in it again", and then "only the newer run is judged". A `failure` or `timed_out` run with no check that ran meets this vacuously. That contradicts D1 ("with none it stays"), the ADDED requirement text ("or that ended `failure` or `timed_out` and had a check that ran"), the scenario "An older run that failed with no check" in the same requirement, and the existing assertion "stack: a superseded run that ended badly with no check counts, unless cancelled once". An implementation that follows this scenario accepts an answer that is refused today. State that for `failure` and `timed_out` the run must have had a check that ran." — RESOLVED. The scenario now reads "ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran".
- skeptic-design-1.md #2: "Same file, ADDED scenarios "A newer run is still running" and "A newer run did the work again" (through "such a one-attempt run"): "such" refers to "Every visible check passed", which a `failure` or `timed_out` run with no checks also meets. For that run D4 and the requirement text say the end is not deferred and no newer run clears it, so the verdict is a refusal, not pending, and a newer successful run does not unblock it. Word both scenarios so that they cover only a run that D1 says can be cleared." — RESOLVED. Both scenarios now state the condition themselves and no longer say "such", and the added scenario "A failed run with no check while a newer run goes on" states the other case as a refusal with no deferral.

The three non-blocking notes of round 1 were also taken up (task 2.1, design D1, task 3.2).

### Criterion drift
Unchanged: the quoted sentence is the same as in round 1.

### Verdict: CONFIRM

### Non-blocking notes
1. Scenarios "A superseded run", "A newer run did the work again" and "A cancelled run replaced by a full green run": for a cancelled run with no check, "ran every check again" is met by a newer successful run that ran nothing. The requirement text ("SHALL have a successful check"), D3 item 2 and the scenario "A newer run that did not pass" say it is not cleared, and they govern. Adding "with a successful check" to those three WHEN clauses would remove the gap. Task 2.2 should cover this case.
2. A run that is not completed is pushed with its raw `status`, and `classify` reads a status of `success`, `skipped` or `neutral` as that result. GitHub is not expected to report these as a run status, but D4 now leans on the entry to hold the verdict. Pushing a fixed running status for any value outside `RUNNING` would match D1's handling of conclusions.
3. `docs/ticket-stacks.md`, section "Not tested against GitHub", bullet "A cancelled older `ci-complete`", says "Our check ignores it when the newer run ran `ci-complete` again". After this change the cancelled run itself still blocks unless the newer run succeeded and ran every check that had run in it. Task 3.2 names only the other section; correct this sentence too.
