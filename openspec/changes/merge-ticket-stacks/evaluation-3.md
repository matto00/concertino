## Evaluation Report — EVAL_CYCLES=1 (evaluation-3.md)

Reviewed head: `7ecf4655f306a4f6487db982569c552a50d8cc64`, base `c987db720e17825956dbaf10256d89f12e70d63e`. Scope: the diff since `8d104a9`, which answers skeptic-final-1.md and security findings 8 and 9.

### Phase 1: Spec Review — PASS

- **CR1 of the final review** (a merge during `rebuild` or `close` was lost): fixed. AC7 is met.
- **CR2** (a member's own final REFUTE was dropped): fixed in `offer`, in `build` and in `stack.md`; the skeptic's role text asks for an answer.
- **Findings 8 and 9**: fixed. The final review's notes are answered too: offers are read again, a landed ticket needs a new offer, and the messages, docs and D9 are corrected.
- All six new spec scenarios have a test (sr F, Q, K, R). The table rows and tasks 7.5-8.4 match the diff.

### Phase 2: Code Review — PASS

**Gates**
- `npm test`: not run again, per the owner's instruction. I read `npm-test-46e17a3.log`: node 4906 pass, 0 fail, 0 skipped; no suite reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `46e17a3`.
- Own run: `stack-review` 337/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**Guards removed** in scratch copies of `core/scripts`. Several were removed in one run where their tests do not overlap.

| Guard removed | Red |
| --- | --- |
| merge stop in `rebuild` and `close`, everywhere | F1-F5 |
| per-PR stop and last stop together | F4, F5 |
| own REFUTE on the same code | Q1, Q4 |
| refusal whose commit cannot be read | Q2 |
| CONFIRM without a valid report | R1, R2 (missing, empty, outside) |
| its label in `stack.md` | R3 (all three) |
| offers read again before the request | K1, K2 |
| base check after that | B1 |
| landed ticket needs a new offer | K3 |
| fork dropped by its repository | K14 |
| PR at another commit | K15 |
| field check of the PR list | K17 |

- Two stops stay green when removed alone: the one before the unstack, and the per-PR one. A later stop catches the same merge, so nothing is lost.
- In `merge-stack.sh` the offers check makes local reads only, and `require_base` is still the last step before the request.

**State after each new stop** (own probes with the stub):

| Stop | Afterwards |
| --- | --- |
| merged after the unstack, during `rebuild` | attempt 1 and its worktree stand; `landed` and `close` work; the other member builds into a new stack |
| all merged during `close` | `landed` records both; `close` works; member cleanup removes the branch |
| merged at another head | `rebuild` refuses; `landed` names it and exits 1; `close` works |
| two candidate PRs | nothing changes; after one is closed by hand, `rebuild` works |
| unusable PR list | nothing changes; the next `rebuild` works |
| merged PR missing from the record | `landed` finds and records it without help from `close` |

**Ordinary tickets.** The only change that reaches them is that a failed gate line now carries the reviewed commit, which the caller does not print or use without an offer mode. I ran main's `check-gate-verdicts.sh` and this one on every real run log in the main checkout, at two heads: 246 comparisons, no difference in output or exit code. None of these passes at those heads (170 exit 1, 76 exit 4); the passing cases are covered by the existing suite in the full log.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

- sr F7.1 does not test `landed`'s own search for a PR that is missing from the record: the `close` before it has already written the number. Removing `resolve_prs` from `cmd_landed` leaves the suite green. Call `landed` first in a world of its own. The code works (my probe above).
- `stack.sh open`, when an unrecorded PR was merged meanwhile, says only "has a pull request that does not match the record". Naming `stack.sh landed` there would save a search.
- design.md's row on forks says the PR's "repository, base and head are checked". `open` checks all three; `rebuild`, `close` and `landed` check the repository and the head, not the base.
