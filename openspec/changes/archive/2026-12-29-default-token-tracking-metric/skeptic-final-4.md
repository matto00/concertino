## Skeptic Report — final gate (round 4, skeptic-final-4.md)

Reviewed commit: 7fa2ab37b38fec23e8a6f64d62f956c1fb18c7f1, base bea1a67eb243f92da69e8e5287656ecd0d8ebaa8 (resolved live). origin/main has since gained 09e5ee7, which this head does not contain and I did not review.

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`.
- Read ticket.md, the live token-metrics spec, all three earlier final reports, evaluation-6.md and evaluation-7.md, `lib/token-metrics.js`, `core/scripts/lib/usage.cjs`, `report-cost.sh`, the stack section of the orchestrator role, `lib/stack.cjs`, the landing writers, and the diff of the last commit. `prior-reports.sh` accepts only the design gate, so I read the reports directly.
- Full suite, run once (`nice -n 19 taskset -c 0,1 npm test`): exit 0; node runner 5068 tests, 5068 pass, 0 fail, 0 skipped; last shell section 180 passed, 0 failed.
- End to end in a scratch repo with the real rendered `report-cost.sh`, `usage.cjs`, `emit-event.sh` and `report tokens` (every stop fired twice): two members landed through `STACK-1`, one ticket delivered alone, and a stack orchestrator, evaluator and skeptic with 1000, 2000 and 3000 input tokens. Result: 3 merged, 1 complete, 2 unknown (naming STACK-1); the complete ticket averaged in 40 / cache-write 160 / cache-read 120 / out 80, exactly four roles of 10; the STACK-1 line showed in 6.0k, the sum of all three stack agents, so the stack orchestrator was attributed; no unattributed trace; no double count.
- AC1-AC5: unchanged since the round 3 check apart from the merge and the stack commit; the config, hook and migration tests are in the passing suite.
- The change request in evaluation-6 is addressed: a stack run is in no ticket count, a stacked ticket is unknown, and spec, docs and tests say so.
- `stack.sh`, `lib/stack.cjs` and both copies of `check-merge-readiness.sh` show no diff against the base. No `gates.json`.
- Added lines and the four commit messages have no home paths or email addresses; commit authors are noreply addresses; `evaluation-7.md` has none either.

### Verdict: CONFIRM

### Non-blocking notes
- A main session started as `/concertino-deliver STACK=CON-1,CON-2` (two members, inline or as driver) is booked to `CON-2`: the strict ticket filter drops the `STACK=CON-1` token. With three or more members it books nothing. The command file documents no `STACK` argument, and a landed member reads unknown anyway, but if the stack is closed and that ticket is later delivered alone, its figure includes the stack session's usage. Treating a `STACK` argument as naming no ticket would close it.
- A ticket delivered alone after a closed stack excludes that stack's review usage; it is shown on the stack line. Worth remembering in before/after comparisons.
- Once stacks are used, most stacked tickets read unknown, so averages cover only tickets delivered alone. This is stated, not hidden.
- No real stack run has been made; the stack behaviour rests on the writers' code and synthetic events.
- Carried from round 3: a `concertino-orchestrator` sub-agent that never reports any stop leaves no record and no trace, and the limits list names only the after-resume case. Old Claude Code (2.1.293) writes placeholder output counts.
- `evaluation-7.md` and this report are untracked and need committing with delivery. The PR body still has to say the energy estimate was left out, and show the added hooks.
