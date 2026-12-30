## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `assert-cwd.sh` printed READY for this worktree and branch. `prior-reports.sh` printed `READY count=1`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, all of `lib/next/*.js`,
  `docs/next-replay.md`, `check-gate-verdicts.sh`, the gate, run-facts and repeat modules, and the orchestrator's
  final-gate and escalation sections.
- Replay run on the saved logs: exit 0, `diff` against `docs/next-replay.md` empty. 475 logs, 3033 steps, 2493 agreed,
  540 disagreed, 0 unexplained.
- Probe of `decide` on made-up states (`sk2/probe.js` in my scratch directory), output:
  - `A1 design skeptic out, design missing -> wait | skeptic | design`
  - `A2 design question open -> wait | | | an escalation is open`
  - `A3 control: design missing, nothing out -> NOT COVERED planning`
  - `B  10 evaluator PASSes without a readable commit -> resume | evaluator | evaluator | the evaluator passed`
  - `C  10 CONFIRMs without a readable commit -> spawn | skeptic | final | the code changed after the reviews`
  - `D  refusal without a commit -> raise` (control)
- Not run: the test suite (no tests or CLI exist yet, by design). The probe sets `covered: false` by hand; that
  `facts.gather` produces it for a verdict with no `head_sha` is from reading `stale_check`, not from a run.

### Stated selection criterion
"The owner ordered: rules as running code, replayed on saved logs, before design review. The rules are therefore
**in the code**, not here." (`design.md`, Context). No other axis is stated.

### Prior change requests
- skeptic-design-1.md #1: "**The slow speed's split review has no way out** ... Required: every offered option leads
  somewhere, the refuting report is passed (both when both refute), and only PASS or REFUTE verdicts count as one of
  the two reviews." — RESOLVED. `splitSettled()` reads `proceed-to-delivery` when the CONFIRM is latest, the gate
  override covers the other order, `halt` finishes, `rework-after-split` passes the refusing refs, the both-refuse case
  joins both, and `finalVerdicts()` keeps only passed or refused.
- skeptic-design-1.md #2: "**A `problem` raise cannot be answered** ..." — RESOLVED. `halt` and the open escalation
  are checked before `state.problem` (`decide.js`), the id carries the position and the options, `done` accepts a
  `raise` under a problem, and the option is `retry-problem`, listed in `design.md`.
- skeptic-design-1.md #3 (first argument): "**An unreadable commit is read as "code changed", and then nothing is
  bounded.** ... Required: unknown becomes a problem or a bounded raise." — UNRESOLVED. Fixed only where `moved()` is
  called (a refusal, the split). A passing verdict never calls it and still re-runs the reviewer for ever (probe B, C).
  See change request 1.
- skeptic-design-1.md #3 (second argument): "Treat a script that did not run as a problem." — RESOLVED (`facts.js`,
  `![0, 1, 4].includes(r.status)`).
- skeptic-design-1.md #4 (`raise`, `wait`): "**`done` accepts without the evidence that `done_when` names.**" —
  RESOLVED (`done.js`: a raise must offer the id's options; a wait needs the answer or the return of the event at its
  position).
- skeptic-design-1.md #4 (made-up id): "Either check that the record up to that position yields that action, or state
  this limit in the design and spec." — UNRESOLVED. `design.md` states it; the spec delta does not, and still says
  `done` "SHALL take no caller's claim". See change request 3.
- skeptic-design-1.md #5: "**Finding 3 is still open where no return is recorded.** ..." — RESOLVED. `design.md` "No
  recorded return"; `wait` carries the `agent.return` line to record; task 4 names the test.
- skeptic-design-1.md #6 (pooled values): "`chosen` pools the values of every accepted answer ..." — RESOLVED
  (`picked` keeps only values the answered question offered).
- skeptic-design-1.md #6 (orchestrator question after an executor): "Decide where an orchestrator question's answer
  goes, or record it as a gap." — RESOLVED (decided in `design.md`: to the executor; the replay lists the differences).
- skeptic-design-1.md #7: "**The replay list explains some rows with a claim the logs contradict** ..." — RESOLVED. The
  lost-executor entry requires the context "after a executor with no verdict" (97 steps, answered ones are elsewhere);
  the "no fixed name" entry requires "after an answer (other)"; entries are narrowed by context or reason.
- skeptic-design-1.md #8: "**`tasks.md` must carry the above.** ... Make task 6 one thing" — RESOLVED (tasks 4 and 7).
  Task 4's line "never loops on the evaluator" is not met by the code today; change request 1 covers it.

### Criterion drift
Unchanged.

### Verdict: REFUTE

The shape is sound and most of round 1 is fixed. One loop that round 1 named is still there, and one acceptance
criterion is not met by the code. Both are small fixes.

### Change Requests

1. **A passing verdict with an unreadable commit re-runs its reviewer for ever** (`decide.js`,
   `if (v.passed) return review(...)`). `check-gate-verdicts.sh` answers `STALE ... has no recorded head_sha` (or
   `unresolvable`), so `covered` is false, and `decide` asks for the same review again with no count. Ten evaluator
   `PASS`es in a row still give `resume evaluator`; ten `CONFIRM`s still give `spawn skeptic final`, with the reason
   "the code changed after the reviews", which is not known. The same holds for any other lasting `STALE` (no merge
   base, a git error, a spec comparison that cannot be made). This breaks the spec's "A step that keeps producing
   nothing SHALL end in `raise`, never repeat without bound" and round 1's request 3. Required: a passing verdict whose
   commit cannot be read raises a problem (call `moved(v)` there too), and a re-review that is `STALE` although the
   verdict is on HEAD (or repeats past `TRIES`) ends in `raise`. Name both cases in task 4.

2. **`next` returns an action for parts it says it does not cover** (`decide.js`: the `open` and `child` blocks come
   before `if (!designPassed) return uncovered('planning', ...)` and before the `shipping` test). With the design gate
   not passed, an out design skeptic or an open design question gives `wait` (probes A1, A2). By the same order, after
   a pull request with both reviews covering, an open delivery question or an auditor that has not returned gives
   `wait` (from reading; not probed). The spec scenario "A part outside building and review" says the answer names
   `planning` or `delivery` "and holds no action", and `ticket.md` says "For any other part of a run it says that it
   does not cover it." The replay cannot show this (it leaves those steps out or infers every return). Required: either
   answer "not covered" there, or change the spec to say that waiting is answered in every part and why that meets the
   ticket. Add the test to task 4.

3. **State the `done` limit in the spec** (`specs/next-action/spec.md`, "Done is checked on record"): `done` judges the
   id it is given and does not prove `next` issued it, as `design.md` already says.

### Non-blocking notes
- Slow speed: after a first final `REFUTE`, `next` spawns the second skeptic. The orchestrator text reaches the second
  skeptic only after a `CONFIRM` (its "Both REFUTE" step is written for re-runs). Say in `design.md` which is meant.
- After `rework-after-split`, an executor that commits nothing is not noticed when the `CONFIRM` is the latest verdict
  (`before.refused` is false), and the split is asked again after one more review.
- `done` requires a new commit from an executor that was resumed only to take an answer, while `next` moves on to the
  review without one.
- `facts.gather` runs `git status`, which may rewrite the index. `--no-optional-locks` keeps "write nothing" exact.
