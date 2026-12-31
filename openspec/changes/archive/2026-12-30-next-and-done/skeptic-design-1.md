## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn cwd: `assert-cwd.sh` printed READY for this worktree and branch. `prior-reports.sh` printed `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, all of `lib/next/*.js`, `docs/next-replay.md`,
  the first attempt's `lessons.md`, and the gate scripts and orchestrator role text the code relies on.
- Replay run on the saved logs: exit 0, and `diff` against `docs/next-replay.md` was empty. 475 logs, 3033 steps,
  2483 agreed, 550 disagreed. All 1807 covered verdicts in those logs carry a `head_sha`.
- Probes of `decide` and `done` on made-up states (my scratch directory, `sk/probe.js`). Its output is quoted below
  as "probe n". A second script counted kinds in the replay rows (counts only).
- Not run: the test suite (no tests or CLI exist yet, by design).

### Stated selection criterion
"The owner ordered: rules as running code, replayed on saved logs, before design review. The rules are therefore
**in the code**, not here." (`design.md`, Context). The ticket calls this "Record first, then small". No other axis is
stated.

### Verdict: REFUTE

The shape (one pure decision function, gate status from the gate module, replay through the same function) is sound.
The rules themselves still have dead ends and places where they accept what the spec says they must not. Tests are not
written yet, so nothing in tasks 2 to 6 would be bound to find these.

### Change Requests

1. **The slow speed's split review has no way out** (`decide.js`, the `split` block).
   - First final `REFUTE`, second `CONFIRM`, owner answers `proceed-to-delivery` (an option `next` itself offered):
     `next` answers `raise | the two final reviews disagree` again, every time. The gate is `ok`, not `override`
     (the latest verdict is the CONFIRM), `confirms()` is 1, and nothing in the block reads `proceed-to-delivery`.
   - `rework-after-split` hands the executor `report: v.ref`, the latest verdict. In that order it is the confirming
     report (probe: `report=confirming`). The orchestrator role says the refuting report's requests.
   - A final `BLOCKER`, then `retry-review`, then `CONFIRM` is reported as "the two final reviews disagree": `both`
     counts the BLOCKER as one of the two reviews.
   Required: every offered option leads somewhere, the refuting report is passed (both when both refute), and only
   PASS or REFUTE verdicts count as one of the two reviews.

2. **A `problem` raise cannot be answered** (`decide.js`, `if (state.problem) return raise(...)`). It returns before
   the `halt` and open-escalation checks. With a raise recorded and answered `halt`, `next` still says `raise` (probe 2),
   so an owner cannot stop the run and a caller would raise again on every call. It never says `wait`, its id has
   position 0, and `done` can never report it done. Its options are also `retry`/`halt`: the shared bare `retry`
   token that finding 8 refused, which `design.md`'s option list leaves out.

3. **An unreadable commit is read as "code changed", and then nothing is bounded.** `changedSince` in `facts.js`
   returns true for a verdict with no `head_sha` or one git cannot resolve (exit 128). `decide` then takes
   `review('the code changed after the refusal')` before the budget check. After 8 evaluator `FAIL`s with either,
   `next` still says resume the evaluator (probe 3), with no executor run and no raise. This breaks the spec's "A step
   that keeps producing nothing SHALL end in `raise`" and `facts.js`'s own "never a guess". Required: unknown becomes
   a problem or a bounded raise. In the same place, `covers()` falls back to the plain diff when
   `check-gate-verdicts.sh` did not run at all (status -1). That diff skips `openspec`, so a spec change the script
   would call STALE reads as covered. Treat a script that did not run as a problem.

4. **`done` accepts without the evidence that `done_when` names.**
   - `raise`: any later `escalation.raised` passes. An unrelated `yes,no` question from the executor satisfied a
     BLOCKER raise that offers `retry-review,halt` (probe 4). `answers.offers()` exists and `done` does not use it.
   - `wait` for an answer: after an evaluator spawn and return with no answer, `done` says done (probe 4). The named
     evidence is an `escalation.answered`.
   - An id `next` never issued is accepted: `spawn.executor.evaluator.1.0000000` returned `done: true` on an old
     executor slot (probe 5). The position and commit are the caller's words, against "takes no caller's claim".
     Either check that the record up to that position yields that action, or state this limit in the design and spec.

5. **Finding 3 is still open where no return is recorded.** A successful return is written only by the Claude Code
   `SubagentStop` hook (`report-cost.sh`), which needs `costTracking` on. The orchestrator writes `agent.return` only
   for `error` or `empty`. With no such event, an executor that finished (committed, dirty or nothing) reads `wait`
   for ever (probe 6), and the replay cannot see it because it infers every return. `design.md` must decide this: for
   example, `next` says not covered, or raises, when the run records no hook returns (`run-facts.cjs` already detects
   that), for any harness still supported.

6. **An answer is still not tied to what it answers.**
   - `chosen` pools the values of every accepted answer since the last step, whatever raise they answer and whatever
     it offered. A `driver` answer of `retry-executor` to a skeptic's question unlocked a fourth executor run (probe 7).
     `design.md` says "one answer cannot serve two rules", which the code does not enforce.
   - After an executor returns, the orchestrator asks a question and it is answered: `next` sends the evaluator
     (probe 8). The answer rides along in `inputs.answers` to an agent it was not about, and the executor that
     should act on it is not run. Decide where an orchestrator question's answer goes, or record it as a gap.

7. **The replay list explains some rows with a claim the logs contradict** (`replay-explained.js`).
   - The 133-step entry says the executor "was run again with no review in between: taken to have come back unfinished
     or been lost", filed as a bug in that run. In 22 of the 133 a question was answered between the two executor
     runs. Those are the case in request 6, not a lost executor, and belong under `next` or an unwritten rule.
   - The 22-step "no fixed name (before CON-340)" entry includes 2 steps whose own context column reads
     `after an answer (extend-final-gate)`, a fixed name.
   - Both come from entries matched on `said`/`did` alone, which also makes "unexplained: 0" close to automatic.
     Narrow them by context so a kind the text does not describe can show as unexplained.

8. **`tasks.md` must carry the above.** Add the fixes with a test each: the split (all three options), a problem
   raise answered `halt`, a verdict with an unreadable commit, `done` for `raise` and `wait`, and the no-return case.
   Make task 6 one thing: "lines per finding in `docs/next-replay.md`'s neighbourhood or the tests" and "the design
   document" name no file, and `docs/next-replay.md` is generated and says not to edit it by hand.

### Non-blocking notes
- A `proceed-to-delivery` override keeps the final gate passed after later code changes: the evaluator runs again and
  the skeptic does not. `check-gate-verdicts.sh` does the same, but the ticket's order sentence reads otherwise.
- A ticket whose change lives only under `openspec` has `hasCode` false for ever and ends in repeated raises.
- With both reviews refusing in the split case, only the latest report reaches the executor.
- The 31 spawn-against-resume differences are counted but have no explanation line.
