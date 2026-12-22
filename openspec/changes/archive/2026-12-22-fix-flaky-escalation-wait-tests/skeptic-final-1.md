## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: e14ba2ada28a4a1adf7279c708ab84c21cdab4c9 (base fab74ba271119ae53f4ccb463b23cf76b997a7cb, resolved live)

### What I verified (with evidence)

Acceptance criteria
- AC1, condition-based waits: read the full diff. The fixed `sleep N` then assert waits and "log file exists" waits in the escalation suites are replaced by `wait_until`, `wait_logged` and `wait_polled` (test/scripts/lib/wait-bounded.sh) and by poll proof in test/answer-targets-old-render.test.js.
- AC2, mutation: run on a `git archive` copy under my scratchpad, not on the worktree. Every mutant made its suite fail:
  - base emit-event.sh with the new tests: rc=1, the 3 "immediate answer" and 2 "second boundary" checks fail.
  - --await takes the latest answer.json: waiter-target rc=1, 13 failures including W1 and W7.6.
  - --await never resolves: waiter-target rc=1, 17 failures, no hang.
  - no malformed-warned marker: escalation-loop rc=1, 7 failures.
  - malformed file treated as resolved: escalation-loop, 25+ failures (I stopped my own run after about 9 minutes, see note 4).
  - --wait-only writes an event on TERM/INT: raise-wait rc=1, 6 failures.
  - --raise-only sleeps: raise-wait rc=1, "returned without polling" fails.
  - frozen script never polls: old-script test fails with "no --wait-only call polled" (wait bound lowered to 8s in the copy).
  - frozen script resolves unconditionally: old-script test fails.
- AC3, green under `taskset -c 0 nice -n 19`: emit-event 326/0, escalation-loop 75/0, raise-wait 31/0, waiter-target 30/0, kill-window 182/0, cleanup 177/0, answer-targets-old-render 7/0; emit-event and raise-wait twice more, 326/0 and 31/0. "Main green on several consecutive runs" can only be shown after merge and is NOT verified here.

Root causes (systematic debugging): both are recorded in files-modified.md with probe output, and both have deterministic regression tests that I saw fail against the base script.

Code: read append_raise, the move-aside/restore/record helpers, the --wait-only loop, the raise paths and close_unanswered. scripts/concertino render: rendered-scripts-drift 19/0. The diff touches no permissions, `.claude/settings.json` or agent-guard behaviour, so the owner's do-not-merge condition is not triggered.

I did not rerun the full `npm test`; I relied on the evaluator's pasted result (4753 node tests, 0 fail, every bash file rc=0) and reran the affected suites.

No UI change; no servers started.

### Verdict: CONFIRM

### Non-blocking notes
1. test/scripts/emit-event.test.sh:936 still names `discard_stale_answer()`, which no longer exists.
2. If `mv -n` in restore_stale_answer declines, or a --raise-only is killed between the move-aside and the record, `.answer-stale.<pid>` stays in the run directory.
3. By inspection, not reproduced: record_discarded_answer now runs while --await is in `writing`, where build_line uses command substitutions. A process-group signal landing in those few milliseconds, with a leftover answer present, could damage the discard record.
4. A real regression fails slowly: each unmet condition waits the full 60s, so a badly broken escalation-loop suite takes well over 9 minutes, and the workflows set no timeout-minutes. The result is still a failure, not a hang.

Resources: my samples peaked at a 1-minute load of 4.11 with at least 50 GB available. The session's resources.log shows a peak of 7.54 and a low of 49 GB.
