## Evaluation Report — EVAL_CYCLES=2 (evaluation-7.md)

Reviewed head: `277e82f0b7285559c1c3182dd653d21fe9657245`, base `183a72e9eaf5da07370bf50ff699971992eaa6d7`. Scope: the diff since `de06545`, which answers evaluation-6.md.

**In short:** the second version of the patch is better than mine. All three reproductions and the extra routes are closed. I found no medium or higher defect.

### Phase 1: Spec Review — PASS

- CR1-CR4 of evaluation-6.md are met. AC6 holds through a restarted run, a rebuild, a close and a normal delivery.
- The spec delta has six new scenarios, each with a test. The role text, docs and design tables match the code, apart from the wording notes below.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from `npm-test-bf0cefa.log`: node 4906 pass, 0 fail, 0 skipped; no suite reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `bf0cefa`.
- Own runs in the foreground: `stack-review` 719/0, `check-merge-readiness` 281/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**The applied patch against mine, hunk by hunk.** `last-offer`, the delivery window, `final` over the delivery and the `closed` mark are as I wrote them. The differences, all sound:

| Difference | Why it is right |
| --- | --- |
| `check-merge-readiness.sh`, condition 5 | mine left the way out through a normal delivery open |
| refusals looked up per gate, over all earlier stacks | mine asked only the newest one, which may have closed before any review |
| `close` reserves for a person's commit too, unless something was merged by hand | mine left it with a NOTE |
| after a part merge, a draft or requested changes still reserve | mine concluded nothing then |
| a human's stack reserves at rebuild | mine let the hold go |
| the `closed` mark is taken back when closing fails | with mine, a later close by a person was taken for ours |
| missing GitHub fields refuse | mine read a missing field as "no hold" |
| the reserving offer keeps `stack` | without it, a second rebuild of a ticket fixed inside the stack fails |

**The single path** (own probe with real scripts; exit code of `check-merge-readiness.sh`)

| Ticket | Result |
| --- | --- |
| never offered; offered `true`; `released` | 0, PASS |
| reserved; reserved and its run restarted | 5, `RESERVED` |
| reserved and not mergeable | 1 |
| reserved and stale | 5 |
| reserved and CI still running | 3 |
| reserved and the base moved | 6 |
| held by a person on its stack PR, stack closed, delivered alone | 5 |

- The precedence is unchanged: 6, then 3, then 1 over 5 over 4.
- **A ticket never offered behaves as before.** The condition starts with a search for a `stack.offer` event. No real run log, in concertino or in Helio, holds one. The gate judgement gives the same output and exit code as main's on all 126 concertino logs.

**Into the next delivery.** I took a reserved ticket through a human's stack: landed, cleaned up, reopened.
- The reservation is gone after `run.end`, and a plain `true` works. The old offer cannot be used either: `build` says "never offered in its current run". Alone, it passes.
- `run.end` does not come too early. `cleanup.sh` writes it last, and a cleanup that stopped part way wrote none.
- If someone cleans up a ticket that is still in a stack, that stack still refuses, because the offer still counts for the current run. The reservation is lost only if that ticket's run is then also started again. The single path loses `AGENT_MERGE` in the same case, with the worktree.

**Other probes.** A PR set to draft in the last moment of a rebuild, after the unstack, still stops it, and attempt 1 stays. A hold lifted with `released` after a close builds again.

**Conditions removed**, one at a time in scratch copies:

| Condition | Red |
| --- | --- |
| missing GitHub field refuses | H17 |
| after a part merge: draft or review reserves | H11 |
| after a part merge: closed or commit does not | H12 |
| a commit after a merge by hand does not count | H13 |
| the mark taken back | H10 |
| our own close marked | H2, H3, H7-H9 |
| the reserving offer keeps `stack` | H15 |
| a human's stack reserves | H14.1 |
| a stack without a review does not end the search | N2 |
| a good later review ends it | N3 |
| the delivery window for refusals | N8 |
| "without a valid report" | N5 |
| own final verdict over the delivery | N9 |
| only a delivered `run.end` ends a delivery | A3 |
| condition 5: reserved | R1, R2 |
| condition 5: unreadable | R5.2, R5.3 |

**My sweep table.** These rows changed: offer `agent_merge`, member's own final verdict, the stack's own verdicts, a person's hold on a PR. All four are now sound. The rows I called low are as they were. The two weaker points that remain (`released` is a word an agent can type; a ticket's own draft PR is not noticed when it moves into a stack) are written down. One more, which my table missed, is note 1.

**C1.** Condition 5 is a third exception for ordinary tickets. It only refuses more, and only for a ticket that has a stack offer. No assertion older than this branch was edited.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

1. (low) **A stack's refusal is not passed on when the ticket is delivered alone.** Role step 3 allows that for the last ticket left. It then passes its own final gate and merges without a word about the refusal (probed). Low, because a cold final skeptic does review that code first, and one sentence of role text is enough. `core/roles/orchestrator.md`, step 3, after "One ticket left over is delivered as a normal ticket.": "If a stack's reviewer refused it, give that report to its executor as `EVALUATION_REPORT_PATH`, and name it to its final skeptic."
2. (low) design.md, the row on condition 5, cites `rj R1-R6`. `rj` stands for `test/ci-rollup.test.js`; the cases are in `check-merge-readiness.test.sh`.
3. (low) D5, and the spec scenario "A reserved ticket is offered again", still say "the last offer of the run". It is the last offer of the delivery.
4. (information) `origin/main` has two more commits, #189 and #190, that are not in this branch. #190 changes code, so the branch must take them in before the merge.
