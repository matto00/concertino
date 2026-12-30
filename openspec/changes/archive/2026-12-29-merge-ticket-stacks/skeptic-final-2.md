## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed head `d2c72526950b412ba0ddf58489c8d3112ff05fa7`, base `c987db720e17825956dbaf10256d89f12e70d63e` (resolved live).

**In short:** The merge request itself held. I could not make `merge-stack.sh` send it for a stack that was changed, reserved, incomplete or judged on a garbled answer. The single-ticket path is as strict as before. Two defects remain. A ticket can be recorded as landed although its code never reached the base (CR1). And a ticket's own final REFUTE is ignored when it arrives after the build (CR2). Both have a small fix.

### What I verified (with evidence)

- **Gates.** `git diff --stat 46e17a3..HEAD` touches only `openspec/`. I read `npm-test-46e17a3.log`: no failing test or suite, last line `exit 0`, suites joined with `&&`. Spot check: `stack-review.test.sh` 337 passed, 0 failed, exit 0.
- **Rendered copies.** Every file under `core/scripts` equals its copy in `scripts/concertino`, apart from the header line.
- **skeptic-final-1.md.** CR1 (merge during `rebuild` or `close`) and CR2 (final REFUTE at offer and build) are fixed in the code and tested (sr F1-F7, Q1-Q5). CR2 is fixed only up to the build, see CR2 below. Its notes are answered in the code or the docs, except the comment above `stack_require_worktree`, which now says what the function does.
- **Security findings 1-9.** Each fix is in the code. I looked for the same two patterns elsewhere: CR1 is "an unknown value gives the more permissive answer", CR2 is "the stack asks less than the single path".

**Own probes** (scratch repositories, the repository's stub):

| Attack | Result |
| --- | --- |
| Each of the 18 GitHub answers of a merge replaced in turn by nothing, `null`, `{}`, `[]`, HTML, all values null, or a failed call (126 runs), plus 18 runs with numbers and booleans as strings | no merge request on any unusable answer before the request; after it, never a false `MERGED` |
| `rebuild` killed with SIGKILL at the unstack, at the first and at the second PR close | readiness, merge and rebuild refuse; the message's `reset --hard` and a repeat work; the stack then lands |
| The same ticket built into two stacks at the same moment | both build; the first lands; the second gets exit 6, and its rebuild refuses the landed ticket |
| A member's fix touches a protected path | rebuild and merge refuse |
| A member's run restarted, or its evaluator says FAIL, after `open` | merge refuses |
| A member's own final gate says REFUTE after `build` | **merged (CR2)** |
| Upper PR merged into the lower PR's branch, lower PR merged into main | **`MERGED`, exit 0, both recorded as landed; one is not on main (CR1)** |

- **Single path.** I read the whole diff of the shared scripts. New behaviour needs a stack id, the sixth argument, `--runs` or a `stack.landed` event. What changed without a condition only refuses more.

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table in design.md, with sources |
| AC2 | met: `build_commits`; probes end with one commit per ticket |
| AC3 | met: `missingSections`; ms V2 |
| AC4 | **not met in one case**: "what landed is checked against them" (CR1). The all-or-nothing request and the pin are met |
| AC5 | met: `close`, new `build`, table in the docs |
| AC6 | met |
| AC7 | **not met in one case**: a run learns that its ticket landed when it did not (CR1) |
| AC8 | met |
| AC9 | met as a requirement for a later Helio ticket |
| AC10 | met; the first real stack stays open for the driver |

**Can an orchestrator follow "Stack delivery"?** Yes; I found no dead end. **Is `docs/ticket-stacks.md` honest about what was not tested?** Yes. **Is the design table complete?** One row is too generous (CR2), and no row covers CR1.

### Verdict: REFUTE

### Change Requests

1. **`core/scripts/lib/stack-common.sh`, `stack_read_landing`, `stack_report_landed` and `stack_record_landing`: a PR counts as landed without a check that its commit is on the base.** (medium)
   A PR counts when it is `MERGED` at the recorded head. Nobody checks where it was merged to. An upper PR's base is the branch below it, not `main`. Once the stack is unstacked, or before `open` has linked it, a human can merge the lower PR into `main` and then the upper one into the old lower branch. This is the usual mistake with stacked PRs, and the docs already list unstacking and merging before the link as human mistakes.

   Reproduced with an agent stack and a `--human` stack. `main` held only CON-1's file:
   - `merge-stack.sh` and `stack.sh landed` exit 0 with `MERGED` and `LANDED ticket=CON-2`. The auditor's table turns that into `MERGE`.
   - The extra lines mislead. `RACED the commits on main are not the audited ones` is printed although CON-2 is not on `main`. If the lower branch was not fetched, it says `RACE-CHECK unknown` and records the landing all the same.
   - CON-2's log has `stack.landed`, and the stack is `landed`, `complete=true`.
   - `close` exits 0. `cleanup.sh --phase4` removes CON-2's worktree and prints `READY cleaned`. Step 8 of "Stack delivery" then sets the ticket to done.
   - Only the local branch survives, because `cleanup.sh` does check the base.

   Fix: count a PR as landed only when its merge commit is an ancestor of the freshly fetched `origin/<base>`. If the commit is known and not on the base, name the PR and where it was merged (`baseRefName`), record nothing, never report the whole stack as merged, and end non-zero. If the fetch fails or the commit is missing, record nothing and say "run stack.sh landed again", as is done today when GitHub gives no merge commit. `close` must still work afterwards, so that the ticket is free again and there is no dead end.
   Tests: this case for `merge-stack.sh` and `landed`, the variant where only the upper PR was merged (into the lower branch), and a failed fetch. Add the row to the design table and the case to "What a human can still do by mistake".

2. **`core/scripts/lib/stack-common.sh`, `stack_check_offers` (or the member lines in `gate-verdicts.cjs`): a member's own final REFUTE that is recorded after `build` is ignored.** (medium)
   The single path refuses as long as the latest final verdict is not a CONFIRM. For a member this is asked only at `offer` and `build`. A ticket without a final verdict can be offered, so a lane that is moved into a stack while its own final skeptic still runs gets through. When that skeptic says REFUTE on the very code in the stack, nothing notices.

   Reproduced: offer, build, then `role=skeptic gate=final verdict=REFUTE` at CON-1's offered head, then the stack's reviews. `stack.md` does not mention it, `open` exits 0, readiness says `PASS`, and `merge-stack.sh` lands it. A repeated `stack.sh offer CON-1` at the same moment refuses: "the ticket's own final gate refused this code". The stack's own skeptic did review the code, but it was never told of the refusal.

   Fix: at readiness, and in the last read before the request, refuse when a member's latest final verdict was recorded after its `stack.built`, is not a CONFIRM, and no owner answer cleared it. A refusal from before the build must stay as it is, or a fix that `stack.md` already shows to the skeptic could never land. Correct the row "The latest final verdict refuses the run ..." in design.md and add tests: a REFUTE between `build` and `open`, one between readiness and the request, and one that the owner cleared.

### Non-blocking notes

- (low) If a human merges a stack in two steps, GitHub rewrites the upper head after the first merge, so the second PR is "merged at another head". `landed` exits 1 and `close` calls that ticket free, although it is on the base. Building it again then stops with "changes nothing". The message names the PR, so nothing is lost, but the docs could say what to do with that ticket.
- (low) sr F7.1 does not test `landed`'s own search for an unrecorded PR (evaluation-3.md says the same).
- (low) The design's row on forks says that the base is checked. Only `open` checks it. With CR1's fix this matters less.
