## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: `c171bc60c2caf0e17aa5562363332d1da5c55fa4`. Base, resolved live: `baddb9ab32b0afe0eb95797d64d6652e6d9fe24f` (still origin/main at the end of the review).

### What I verified (with evidence)

All runs are mine, one test process at a time, nice 19.

**Criterion 1, a kill after the raise gives one timeout: met.** Code: the trap is installed before `write_escalation_raised`; `append_raise`, `on_kill`, `close_unanswered`. My own fuzz sends 1 to 3 signals, TERM or INT, to the script or its whole process group, at random moments, over single, oversized, long-context and sub_questions calls:

| When | Runs | Result |
| --- | --- | --- |
| at once after the raise line, main's script | 40 | 36 exited with an open question, 2 hung, 2 right |
| at once after the raise line, this branch | 100 | 100 one raise, one timeout, exit 1 |
| 0 to 1.5 s after the raise, this branch | 80 | 80 the same |
| deadline plus signals | 60 | 60 the same |

No torn line, no second timeout, no hang on this branch.

**Criterion 2, a kill before the raise records nothing: met.** 120 kills at 0 to 250 ms after the start: 46 left no event at all, 74 left a raise with its timeout. No lone raise and no lone timeout. The one documented exception (a signal in the instant between the phase change and the append gives both events) is inherent to bash and is stated in the spec delta.

**Criterion 3, no timeout after a recorded answer: met.**
- `concertino answer`, then signals: on main, 28 of 40 runs ended answered then timeout. On this branch, none in 80, plus 100 runs that answered as soon as the raise was visible.
- Answered, then a newer raise, then the kill: none in 60 plus 60 runs.
- An `answer.json` stored but not read: 160 of 160 recorded as answered once. Main wrote a timeout in 40 of 40.
- A matrix of 58 cases (question kind by short, long, partial or no answer, or an answer to the newer question, by no, normal or oversized newer raise, by TERM to the script or INT plus TERM to the group): every log is right. The waiter's own answer is never followed by its timeout, and the newer question's answer is never taken for it.

**Criterion 4, a test that fails on main every time: met.** The held-gap part of the new suite against main's script: 19 passed, 27 failed, three times out of three, with `1/0/0` instead of `1/1/0`. The window is held by a file, not a sleep.

**Criterion 5, W7.5: met.** Main's own unmodified `escalation-waiter-target.test.sh` against the new script: 30/0, three of three. So neither the raised `WAIT_GONE` bound nor the added waits are what makes it pass.

**Suites:** escalation-kill-window 161/0 (23 s), escalation-waiter-target 30/0, escalation-raise-wait 29/0, escalation-loop 75/0, emit-event 246/0, answer-targets-old-render 7/0. Full npm chain in two parts: 60 of 60 elements exit 0. `openspec validate close-raise-kill-gap --type change`: valid. The two copies of `emit-event.sh` are byte-identical.

**Could the new suite be a new random failure in CI?** I see no sign of it. In an Ubuntu 24.04 container (bash 5.2.21, mawk, node 22, no network), which is closer to the CI runner than this machine: 5 of 5 runs at 2 cpus (25 to 28 s) and 2 of 2 at 0.4 cpu (65 s), all 161/0. Its waits are for files, with 15 to 30 s bounds. The waiter suite passed 3 of 3 there.

**Other paths:** ordinary events, a plain `escalation.raised`/`escalation.timeout`, `--raise-only`, `--wait-only` (answer, sub-answers, deadline, TERM, INT) and an unwritable log give the same exit status, output and events with main's script and this one. The only difference is the line number in bash's own error text.

**Cost of the handler:** median 80 to 160 ms from the first signal to the exit, at most about 1 s (the running `sleep 1`), similar to main.

**Known limit in design.md: acceptable.** It needs two oversized questions on one ticket, with the second raised and closed within a few node calls of the first one's raise. See the first note.

### Verdict: CONFIRM

### Non-blocking notes

- The known limit has a second direction, by reading: while `OWN_RAISE_N` is unset, a newer raise without an id resets `closed`. If the first oversized question was already answered within that same short time, a kill would write a timeout after its answer. Same window, same cause; worth a clause in "Remaining limit".
- The evaluator's surviving mutant (reset `closed` at every raise) is still unpinned. The behaviour is right in my matrix and fuzz runs, but a suite case "answered, then a newer raise, then the kill" would guard it.
