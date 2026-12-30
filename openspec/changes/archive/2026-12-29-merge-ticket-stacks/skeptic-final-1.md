## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `8d104a9231be37fa3d0942eac6399c24bd7fb323`, base `c987db720e17825956dbaf10256d89f12e70d63e` (resolved live).

**In short:** I found no way for an agent to merge something unreviewed, untested or only a part. The single-ticket path is as strict as before or stricter. One real defect remains in the bookkeeping: `stack.sh rebuild` can overwrite the only record of what a human just merged, and no command can bring it back. One weaker row is missing from the design table.

### What I verified (with evidence)

- **Gates.** `git diff f86f685..HEAD` touches only `openspec/`. I read `npm-test-f86f685.log`: node 4906 pass, 0 fail, 0 skipped; last suite 180/0; last line `exit 0`. The suites are joined with `&&`, so exit 0 means that all ran. Spot check: `merge-stack.test.sh` 216 passed, 0 failed, exit 0 (102 s).
- **Rendered copies.** The files under `scripts/concertino/` that I compared with `core/scripts/` differ only by the added header line.
- **Own probes**, in scratch worlds with the repository's stub:

| Attack | Result |
| --- | --- |
| Human merges all, or the lowest PR, before `rebuild` | control: refused, "run stack.sh landed first"; `landed` and `close` then work |
| Human merges all, or the lowest PR, during `rebuild` | **exit 0, READY; landing lost (CR1)** |
| Human merges during `close` | exit 0, "tickets are free"; `landed` still recovers it (CR1) |
| `rebuild` killed with SIGKILL after it moved the worktree | `rebuild` and readiness refuse; `close` and a new `build` work |
| A member's fix adds a new file after the reviews, then `rebuild` | `open` exits 4, STALE for evaluator and skeptic; no merge |
| Ticket id `#12`, file name with a quote, newline, `*` and `é` | built, opened, merged as its own commit |
| A member of an open stack in a second stack | refused, names the holder |
| Member reserved after readiness, before the request | merged; see notes |
| Member whose own final gate says REFUTE | **offered and built, REFUTE not shown (CR2)** |
| Landed ticket, reverted by the owner, built again | built as a new stack; see notes |

- **GitHub's API description** (`github/rest-api-description`, read with a GET): the 202 answer of `merge-async` carries `uuid`, `merge_method`, `merge_action` and `expected_head_sha`, as `merge-stack.sh` expects. The event schemas have `pull_request.stack` with `position` and `size`.
- **Single path.** I read the whole diff of `check-gate-verdicts.sh`, `gate-verdicts.cjs`, `check-merge-readiness.sh`, `ci-gate.sh`, `ci-rollup.cjs`, `merge-pr.sh`, `check-pr-mergeable.sh`, `assert-phase.sh`, `check-gate-chain-change.sh`, `setup-worktree.sh` and `cleanup.sh`. New behaviour is behind the stack id, the sixth argument, `--runs`, or a `stack.landed` event. The unconditional changes only refuse more.
- **The two patterns from the security review.** All seven findings are fixed in the code. A missing or unknown value refuses in `stack_judge_state`, `stack_compare_github`, `dropSuperseded`, `member-of` and `protected_paths_load`. I found one more place that asks less than the single path (CR2).

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table in design.md; the API answers agree with GitHub's description |
| AC2 | met: `build_commits`, `refresh_modules`; ms S1.5, S1.6 |
| AC3 | met: `missingSections` in `gate-verdicts.cjs`; ms V2 |
| AC4 | met: all or nothing, top head pinned, trees compared after |
| AC5 | met: `close`, then a new `build`; the table of what is reviewed again is in the docs |
| AC6 | met: checked at build and at readiness, per commit |
| AC7 | **not met when a merge lands during `rebuild`** (CR1); met otherwise |
| AC8 | met |
| AC9 | met as a requirement: modes, verdict table and the green-lower-PR risk are written down, and the text says that none of it has been run |
| AC10 | met; the first real stack stays open for the driver, as stated |

**Can an orchestrator follow "Stack delivery"?** Yes, apart from CR1, which ends in a dead end. **Is `docs/ticket-stacks.md` honest?** Yes; it is even too cautious on two points (notes). **Too complicated?** It is large, but I found no part to remove.

### Verdict: REFUTE

### Change Requests

1. **`core/scripts/stack.sh`, `cmd_rebuild` and `dissolve_attempt`: a merge that lands while `rebuild` runs is lost.**
   `require_not_merged` runs at the start. After it come the fetch, the gate checks, the new commits and `refresh_modules`, which can run `npm ci` for minutes. `dissolve_attempt` then reads each PR again, but skips every PR that is not `OPEN` (`[ "$(prv '.state // ""')" = OPEN ] || continue`), including `MERGED`. It deletes the branches, and `write_attempt` makes attempt 2 the record. `landed` only reads the latest attempt, so the merge cannot be recorded any more.

   This can happen in normal use: step 6 tells the human to merge, the base moves, and the orchestrator rebuilds (step 5) while the human merges. Reproduced with a `--human` stack whose lowest PR was merged during `rebuild`:
   - `rebuild` exits 0 with `READY attempt=2`.
   - `open` exits 0 and opens a **new PR for the ticket that already landed**.
   - Readiness exits 6 and says to rebuild. `rebuild` says "CON-1 changes nothing on top of what is below it".
   - `landed` says "nothing of STACK-1 is merged at its recorded head".
   - `close` exits 0 and calls the unmerged tickets free. CON-1 has no `stack.landed`, so `cleanup.sh` has no proof for its branch.

   With both PRs merged the result is the same: 0 landing records for 2 landed tickets. Nothing wrong reaches the base. But AC7 fails, and so does D12 ("`rebuild` refuse[s] from then on").

   Fix: in `dissolve_attempt`, a PR that is `MERGED` and has no landing record must stop the command with "run stack.sh landed first". Check this before unstacking, and again when each PR is about to be closed. `rebuild_undo` then puts the worktree back and the old record stays current. A `MERGED` PR that is already recorded must still pass, or `close` after `PARTIAL` breaks. `close` has the same gap: it exits 0 and says the tickets are free, although `landed` can still repair it afterwards.
   Tests: a merge during `rebuild` (whole and lowest only) and during `close`. Each should end non-zero, and `landed` must then record every landed ticket.

2. **`core/scripts/stack.sh` `offer` and `write_attempt`, design.md table: a member's own final REFUTE is dropped without a word.**
   The single path refuses while the latest final verdict is REFUTE. `offer` skips the final gate, and `stack.md` lists only the evaluator report. In my probe a ticket with a final REFUTE on its unchanged head was offered with `PASS stack-offer` and built. The stack's reviewers were not told. D5 allows offering a ticket that has already been through its own final gate, so this can happen, for example when a refused lane is moved into a stack. The table row says "members have no final gate of their own", which is not true for these tickets.

   Fix, either is enough: refuse the offer while the latest final verdict is a REFUTE on the same code with no owner answer; or write the latest final verdict and its report path into `stack.md`, and tell the stack's skeptic to answer it. Correct the table row and add a test.

### Non-blocking notes

- **Reservation window.** Offers are read in readiness and not again before the request. A ticket reserved in those last seconds is still merged (reproduced). Reading the offers once more next to `stack_compare_github final` would be cheap. Otherwise add the window to "The race that stays".
- **A landed ticket can be built again.** If the owner reverted it on the base, and its branch still exists, naming it in `build` puts the change back into a stack. It takes an explicit mistake and gets new reviews. `check_members` could refuse a ticket whose `stack.landed` is newer than its last offer.
- **After a hard kill of `rebuild`** the message says "rebuild it", and `rebuild` gives the same message. Only `close` helps. Say so in the message.
- **`docs/ticket-stacks.md`, "Not tested against GitHub".** GitHub's API description documents the 409 answer (same fields as the 202) and `pull_request.stack.position` and `.size`. Cite it. They are still not tried in practice.
- The comment above `stack_require_worktree` says "clean", but the function does not check that.
- The two suggestions in evaluation-2.md (block lists for `needs`, D9's "skips everything") are still open.
