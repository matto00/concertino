## Skeptic Report — final gate (round 5, skeptic-final-5.md)

Reviewed head `0b3dec86c210962e890d58f9e0a3eb2d397e3e6d`, base `bc665739124b95dcf88966cb99233132a7e54cad` (resolved live).

**In short:** One defect of medium severity. When a person merges the lower part of a stack and closes the PR above it, that "no" is dropped without a word, and an agent can then merge the closed ticket. The code drops it because "GitHub closes the other PRs itself" after a part was merged. The probe repository shows the opposite: the PR stayed open. The fix is one word in one `case` line, tried below. I found nothing else of medium severity or higher.

### What I verified (with evidence)

- **Gates.** `git diff --stat ec05c27 HEAD` shows only `docs/ticket-stacks.md`, the fleet-driver skill and `openspec/`. I read `npm-test-ec05c27.log`: node 4943 tests, 4943 pass, 0 fail, 0 skipped; no `FAIL` count above 0 in any suite; last line `exit 0`. Spot check in the foreground: `stack-review.test.sh` 720 passed, 0 failed, exit 0.
- **Rendered copies.** Every script in `core/scripts` that has a copy in `scripts/concertino` equals it, apart from the header line.
- **Earlier final reports.** All four read. Their change requests are fixed in the code: merges during `rebuild`/`close`, a member's own REFUTE (at offer, and after the build), landed means on the base, the clean worktree, and the kept reservation. The security findings 1-9 are fixed too. evaluation-6.md CR1, CR3 and CR4 are answered. CR2 is answered except for the case below.
- **Single path.** I read the whole diff of the shared scripts. New behaviour needs a stack id, the sixth argument, `--runs`, or a `stack.offer` or `stack.landed` event. The rest only refuses more.

**Own probes** (scratch repositories, the repository's stub):

| Attack | Result |
| --- | --- |
| Person closes the upper PR, nothing merged (control) | `close` reserves the ticket, a new agent stack refuses it |
| **Person merges PR 1 and closes PR 2** | **CON-2 stays free, `stack.md` of the next stack says nothing, `merge-stack.sh` lands it (CR1)** |
| **The same on a `--human` stack, and with three tickets (first two merged, third closed)** | **the same loss** |
| Person merges PR 1 and sets PR 2 to draft | reserved, refused |
| Part merged, rest untouched | `close` frees the rest, correctly |
| Part merged, `close` stops after closing one PR itself, then repeated | goes on, nothing reserved: our own close is not taken for a person's |
| Cleanup of a closed stack | works; see the first note |

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table with sources |
| AC2 | met: `build_commits`; one commit per ticket in the probes |
| AC3 | met: `missingSections` in `gate-verdicts.cjs` |
| AC4 | met: every member checked, one request pinned to the top head, trees compared on the fetched base |
| AC5 | met: `close`, new `build`, table in the docs |
| AC6 | **not met in one case**: the ticket a person held by closing its PR is free again after a part merge (CR1) |
| AC7 | met: only a commit on the fetched base counts |
| AC8 | met; condition 5 needs a stack offer |
| AC9 | met as a requirement for a later Helio ticket |
| AC10 | met; the first real stack stays open for the driver |

- **Checklists.** Both tables in design.md match the code, except the two places on a person's hold. They present the part-merge exception as harmless, and it is weaker than the single path without a good reason (CR1).
- **Can an orchestrator follow "Stack delivery"?** Yes, without a dead end. In CR1's case it follows step 7 exactly ("the others are free") and nothing tells it that a person said no.
- **Is `docs/ticket-stacks.md` honest?** Yes about what was not tested against GitHub. One sentence states something about GitHub as a fact that the probe contradicts (CR1).

### Verdict: REFUTE

### Change Requests

1. **`core/scripts/stack.sh`, `keep_hold`: a PR that a person closed is ignored once part of the stack was merged.** (medium)

   **What is lost.** `keep_hold` returns without a word for `partial:closed`. The docs tell the owner to say no by closing the PR. But "merge the lower one, close the upper one" is the natural way to say "only this ticket", and exactly then the close does not count.

   **Reproduction.** Offer, build, review and open CON-1 and CON-2. Merge PR 1 on the web page, close PR 2. Then:
   - `stack.sh landed STACK-1`: exit 0, `PARTIAL`.
   - `stack.sh close STACK-1`: exit 0, "its unmerged tickets are free". No NOTE.
   - `stack.sh build CON-2 CON-3`: exit 0. `stack.md` does not mention the closed PR.
   - After reviews and `open`, `merge-stack.sh` prints `MERGED` and CON-2 is on `main`.

   A normal delivery of CON-2 is open too, since `check-merge-readiness.sh` looks at the same offer.

   **The stated reason does not hold.** The comment, design.md D12 and the docs say that GitHub closes the other PRs itself after a merge by hand. I read the timeline of PR 9 in `matto00/con-323-stack-probe`. After PR 8 below it was merged alone, it shows `automatic_base_change_succeeded` and `head_ref_force_pushed`, no `closed` event, and PR 9 is still open. design.md's own findings table also says only that GitHub pushes the PRs above again. So the "commit" half of the exception is right, and the "closed" half is not.
   GitHub may still close a PR when someone deletes its base branch in some way. Then a reservation with a NOTE is the safe side: it costs one `released`.

   **Compared with the single path.** There a closed PR is not merged, and the role text says to ask the person.

   **How likely.** It needs a person to merge only a part, which the PR text asks them not to do. A person who disagrees with one ticket has a reason to do just that. `agentMerge.stacks` is off by default, so at first a human merges every stack, while the tickets themselves are still free for an agent. The result is a merge the owner refused, and nobody is told.

   **`core/scripts/stack.sh`, in `keep_hold`.** Old:
   ```bash
       open:*|partial:set*|partial:reviewed*) ;;
   ```
   New:
   ```bash
       open:*|partial:set*|partial:reviewed*|partial:closed) ;;
   ```
   In the comment above the function, old:
   ```bash
   # which only the owner's `released` lifts. After a merge by hand GitHub closes
   # and pushes the other PRs itself, so only a draft or a review counts then.
   ```
   New:
   ```bash
   # which only the owner's `released` lifts. After a merge by hand GitHub pushes
   # the other PRs again itself, so another commit does not count then.
   ```
   Then the same in `scripts/concertino/stack.sh`.

   **`test/scripts/stack-review.test.sh`.** Move `closed` from the H12 loop to the H11 loop. Old: `for kind in draft changes; do` (the one above `H11`) and `for kind in closed commit; do`. New: `for kind in draft changes closed; do` and `for kind in commit; do`. The H12 text becomes `after PARTIAL GitHub pushes that itself: nothing reserved`. Add a case where `close`, after a part merge, stops after closing one PR itself and is repeated: nothing may be reserved.

   **`docs/ticket-stacks.md`, "How a person says no".** Old:
   ```
   - `close` reserves the ticket. After part of the stack was merged by hand, GitHub
     itself closes and changes PRs, so only a draft or requested changes count then.
   ```
   New:
   ```
   - `close` reserves the ticket. After part of the stack was merged by hand, GitHub
     itself pushes the other PRs again, so another commit does not count then.
   ```
   **design.md D12** (last sentences of "A person's no on a PR") and the **spec scenario "A person holds a stack PR at close"** need the same correction: after a part merge a draft, requested changes or a closed PR reserve the ticket; another commit does not.

   **Tried in a scratch copy** (the code line only). The three failing probes above then reserve the ticket and the next build refuses it. "Rest untouched" and "our own half-finished close" still reserve nothing. `stack.test.sh` 145 passed, 0 failed. `stack-review.test.sh` 719 passed, 1 failed: the `H12 [closed]` line, which asserts the old behaviour. The comment, the texts and the changed tests were not tried.

### Non-blocking notes

- (low) **A closed stack is recorded as delivered.** Step 3 removes a closed stack's worktree with `cleanup.sh --phase4`, and that always writes `run.end status=delivered`, here for a `STACK-<n>` where nothing landed. `stack.cjs state` still says `abandoned`, and the tickets' own logs are untouched. On the single path the script does the same. It fits the follow-up for `lib/queue`.
- (low) **A closed PR that is not in the record.** If `open` is killed between creating a PR and noting its number, and a person closes that PR, `resolve_prs` skips closed PRs and the hold is not seen (probed by removing the number from the record). The window is a moment.
- (low) `docs/ticket-stacks.md` still says that `concertino queue` shows a waiting ticket as `running` "for 12 hours". It stays `running`; after 12 hours it only stops counting as a busy lane (evaluation-8.md, suggestion 1).
