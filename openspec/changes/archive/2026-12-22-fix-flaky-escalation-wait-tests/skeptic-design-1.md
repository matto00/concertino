## Skeptic Report -- design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD fab74ba271119ae53f4ccb463b23cf76b997a7cb (planning artifacts untracked).

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/escalation-bubble-up/spec.md, workflow-state.md.
- Race 1 is real by reading: `core/scripts/emit-event.sh` computes `CALL_DEADLINE` from whole seconds and tests before the first `try_resolve`, so `max_wait_sec=1` can poll zero times. The old-script test (`test/answer-targets-old-render.test.js:68-80`) asserts status 0 after a `max_wait_sec=1` call, and runs a hash-pinned frozen script, so D3 (change the test, not the script) is the right shape.
- Race 2 is real by reading: line 1431 writes the raise, line 1438 then runs `discard_stale_answer`; `test/scripts/emit-event.test.sh` waits only for `events.jsonl` to exist before writing `answer.json`.
- Writers of answer.json: `lib/ui/store.js` `resolveTarget` (answer.json whenever the targeted raise is the latest in the log at write time), used by `writeAnswer`/`writeSubAnswer` for both the dashboard and `lib/cli/answer.js`. The file carries no escalation id.
- Existing main spec pins no discard/raise order that the ADDED delta contradicts (`openspec/specs/escalation-bubble-up/spec.md:9`).
- AC coverage: condition-based waits (D3, D4, task 3.2/3.3), mutation (D5, 3.4), repeated green and taskset (4.1; CI runs are post-merge).
- Did not run the test suites or a probe (design gate; probe is task 1.1).

### Verdict: REFUTE

### Change Requests
1. D2 as written opens a window in which a stale approval resolves the new question, and the Risks bullet that dismisses it is wrong on both points.
   - "That window is microseconds": D2 says "capture and remove the stale file first, then write `escalation.raised`". The write is `write_escalation_raised` (line 778), which for an oversized `context` runs `persist-evidence.sh` (line 834) and then a binary search spawning `node` on each step (lines 852-859) before the append. That is hundreds of ms to seconds on a loaded machine, not microseconds.
   - "`concertino answer` targets by escalation id (CON-216)": the id only selects the file at write time. While the new raise line is not yet in the log, the previous escalation is still latest, so `resolveTarget` writes plain `answer.json` with no id. Under D2 it survives and the new escalation consumes it. Today it is discarded and recorded.
   Required: place the removal (and the malformed-warned marker clear) immediately before the append itself, i.e. inside `append_raise` (line 677), which every raise path goes through (normal, truncated context, and the `write_line` fallback), with only a "stale file existed" flag handed back so `escalation.answer_discarded` is still written after the raise line. Update D2, the Risks bullet (state the residual rm-to-append window truthfully), and the spec requirement ("immediately before", not just "before"). Add a scenario and test that an `answer.json` written while the raise is still being built (slowed persist step, or a large `context`) is discarded and does not resolve the new escalation. Do not leave "say whether this is acceptable or needs a guard" for the executor to decide.

### Non-blocking notes
- With removal before the append, a failed raise write now deletes the stale file with no `answer_discarded` record (today the call exits before the discard, so the file survives). Either restore it on failure or state that this is accepted, given the code's "never vanish it silently" comment.
- `test/scripts/escalation-kill-window.test.sh` anchors on the line `^discard_stale_answer$` and sweeps a "leftover answer" case by line number; moving the removal will change those anchors and possibly the expected tallies. The update must not reduce what that test covers.
- D3 "`max_wait_sec=2` guarantees at least one poll" is very likely rather than guaranteed (two `date` calls more than 1 s apart under load would still poll zero times, a vacuous pass). Word it accurately, or prove the poll happened.
