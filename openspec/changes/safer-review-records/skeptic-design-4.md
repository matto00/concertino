## Skeptic Report — design gate (round 4, skeptic-design-4.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered READY on the run's branch. `prior-reports.sh` answered `READY count=3`; `verdict-findings.cjs round` answered `ROUND 4`, `SINCE 3b315f1b`, `NOW 8900ad52`.
- `git diff <SINCE> <NOW>`: `design.md` (D3's `refusedIn` sentences, a last paragraph in D4), `tasks.md` (2.2a, 5.1) and `workflow-state.md` changed. `proposal.md` and the three spec deltas are unchanged. This matches the orchestrator's account.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the three spec deltas.
- This round was granted by a driver ruling (`CON-352-1798713494958-730f8f`, `answer_source=driver` in the run's log). It is not an owner answer and settles no change request.
- `refusedIn` (`core/scripts/lib/stack.cjs` lines 133-157) runs every gate but design and appends the report sentence when the verdict is the gate's passing one, so D3's new wording covers the case it names. The report check it needs (`reportProblem`) is in `lib/gate-verdicts.cjs`.
- The stack entries that judge a member's final gate all ask `judge`: `offer` (`stack.sh` line 77, through `check-gate-verdicts.sh`), `build` (`check_members`, line 122, `OFFER=yes` in both modes, lines 85-86 and 169-176) and `open` (`lateRefusal`).

### Stated selection criterion
For what "clean" means (D1): "Why exactly this: reviewers write their reports and evidence in the change folder, and `workflow-state.md` and other planning files sit there untracked, so a plain `git status` is never empty. The rest of the change folder is what the stale check already ignores as not reviewed source."

For silent git failures (D5): "Rule: where a gate script's decision rests on a `git` command's output, a non-zero exit fails the check."

### Prior change requests
- skeptic-design-1.md #1: "D3 says the new rule covers "stack members, stacks" because they all ask `gate-verdicts.cjs`, but two readers in that module's orbit do not go through `judge`. [...] Required: D3 decides what `lastFinal` answers for a CONFIRM that does not count (as it already does with `CONFIRM_without_a_valid_report`), what `refusedIn` in `lib/stack.cjs` prints for it (today "without a valid report"), and tasks get a red-first test for the `stack.md` line."
  - `lastFinal` answer — RESOLVED (D3: `CONFIRM_that_does_not_count`).
  - `refusedIn` wording — RESOLVED (D3 states both sentences for `PASS` and `CONFIRM`).
  - red-first test — RESOLVED (task 2.2a).
  - `untoldRefusal`, "a rebuild still does not tell it" — RESOLVED (`write_attempt` reads `lastFinal` over the whole delivery).
- skeptic-design-1.md #2: "D5's two lists are not complete [...] Required: add both to the table with a test each (or state why a failure there already refuses), and redo the search for process substitutions and `$(git ...)` inside `[ ]`."
  - `base_checkout` — RESOLVED (D5 row; task 3.1).
  - "changes nothing" `rev-parse` — RESOLVED (D5 row).
  - redo the search — RESOLVED (paragraph under the table).
- skeptic-design-1.md #3: "D2 adds `clean` and `dirty` to the fields `verdict-repeats.cjs` leaves out of identity. [...] Required: add a MODIFIED delta for `emit-write-status`, and list it under Modified Capabilities." — RESOLVED (`specs/emit-write-status/spec.md`; `proposal.md` lists it).
- skeptic-design-1.md #4: "The delta [...] says `emit-event.sh` SHALL record on every `verdict` event [...]. D2 says that for an auditor a failed measurement omits the field. [...]" — RESOLVED (D2 and the requirement both say not clean for every role, never refuses the event).
- skeptic-design-1.md #5: "D3 says "The one message in `check-gate-verdicts.sh`" [...] There are two [...] Required: reword both, and say so in D3." — RESOLVED (D3 says "Both messages").
- skeptic-design-2.md #1: "The D5 row for `test-gate-in-isolation.sh` points at the wrong reads [...] Required: rewrite the row to name `real_snapshot` (each of its three commands, since a brace group returns only the last status) and `fixture_bare`, with a red-first test for each that fails the script." — RESOLVED (two D5 rows; task 3.1).
- skeptic-design-2.md #2: "D3 on `refusedIn` can be read two ways [...] Required: state in one sentence which text each case prints (report problem; not clean or no record)." — RESOLVED (D3).
- skeptic-design-3.md #1: "D3 words `refusedIn` for a `CONFIRM` only, but that line is also printed for the evaluator gate. [...] Required: D3 says the two sentences apply to `PASS` as well ("PASS that does not count" when the report is good), decided from the report check of that gate's own report, and task 2.2a adds the evaluator line to its red-first test." — RESOLVED (D3: "For a passing verdict (`PASS` or `CONFIRM`) that does not count it prints ... when that gate's own report is the problem ... and ... when that report is good but the record is not `clean: true`"; task 2.2a names the evaluator `PASS`).

### Criterion drift
Unchanged. Both quoted criteria are word for word those of rounds 1 to 3.

### Verdict: CONFIRM

The plan covers each "Done when" line with a task and a red-first test, and every earlier request is resolved.

### Non-blocking notes
- `lastFinal` takes the last raw verdict event, while `judge` first drops repeats. Once `clean` is left out of identity, a not-clean `CONFIRM` emitted again as clean within 60 seconds is answered as `CONFIRM` by `lastFinal` and refused by `judge`. It does not let anything through, because `offer`, `build` and `open` ask `judge` and refuse. Reading `withoutRepeats(events)` in `lastFinal` would keep the two answers the same. Read from code, not probed.
- Task 2.2a, for the implementer: `build` refuses a member whose final `CONFIRM` does not count before `stack.md` is written (`check-gate-verdicts.sh` lines 173-176). The `stack.md` line is reached through `build` when the owner's verified answer covers the code, or can be tested at `stack.cjs final`.
