## Evaluation Report — EVAL_CYCLES=1 (evaluation-4.md)

Reviewed head: `2992f69ea8b7982ac0fe2bc18941bfad72c694e2`, base `c987db720e17825956dbaf10256d89f12e70d63e`. Scope: the diff since `46e17a3`, which answers skeptic-final-2.md and the two problems found on the way.

### Phase 1: Spec Review — PASS

- **CR1** (a PR counted as landed without being on the base): fixed. Only a merge commit held by the freshly fetched base counts.
- **CR2** (a member's own REFUTE after `build` was ignored): fixed in `open`, readiness and the last read.
- **The two extra problems**: fixed. The stack's and members' gates are read again before the request, and `open` checks every member's offer.
- **Gap, for before the archive:** design.md and the docs describe all this, but the spec delta and `tasks.md` were not touched in this round. See suggestion 1. I do not fail on it: no spec line contradicts the code, the behaviour is described in design.md and tested, and the text is under `openspec/`, so adding it makes no review stale.

**The table "What is asked when".** I checked its cells against the code and found no wrong one. The two-builds gap is marked there and in the docs. The docs match what the commands do in my probes.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from the logs: node 4906 pass, 0 fail, 0 skipped, exit 0. Shell part: all 70 suites of `package.json` are in it, and only `emit-event`, `escalation-raise-wait` and `escalation-kill-window` failed. Their foreground logs pass (326, 31, 182). Their test files and `emit-event.sh` are unchanged on this branch.
- **The SIGINT explanation is right.** I ran `escalation-raise-wait` both ways on this commit. Foreground: 31/0. As a `&` job of a non-interactive shell: 30/1, with the same failing case as in the log. A child of such a job shows SIGINT as ignored in `/proc/self/status`; a foreground child does not.
- Own runs in the foreground: `merge-stack` 216/0, `stack-review` 494/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**Guards removed** in scratch copies, one at a time, against the new sections of `stack-review.test.sh`:

| Guard removed | Red |
| --- | --- |
| the base check (always "landed") | X13, Z1, Z2, Z3.2, Z5, Z8, Z15 and more (51 checks) |
| "cannot tell" read as "went elsewhere" | Z14 |
| branch name alone taken as proof | Z14 |
| proof by the commit below | Z15.1, Z15.2 |
| `already_merged` ignores a merge elsewhere | Z1.2, Z1.3 |
| `landed` exits 0 with one | Z2 |
| `close` stops on one | Z3, Z7, Z8, Z15.2 |
| late refusal | W1, W3, W4, W6, W7, W11, W13 |
| its time | W12 |
| its built commit | W13 |
| the owner's answer | W2 |
| CONFIRM without a report | W4 |
| second gate check in `merge-stack.sh` | W8, W9 |
| offers check in `open` | W1, W3, W4, W13, Y1, Y2, Y3 |
| its human flag | Y5 |
| "landed since the offer" | Y3 |

Four stayed green:
- Proof by the branch below: the proof by the commit below catches the tested cases.
- The fetch failure in `stack_read_landing`: with a stale base the commit is not found, which refuses too.
- `rebuild`'s own check for a merge elsewhere: `keep_merged` refuses any merged PR a moment later.
- A missing time in `lateRefusal`: no test has one. I called the function directly. A verdict or build without a usable time, or in the same millisecond, stops the stack, as the comment says.

**Order in `merge-stack.sh`.** Offers, then gates, then `require_base`, then the request. The first two make no network call, so the base fetch is still the last step.

**The ways out**, probed from each stop to the end:

| Stop | Outcome |
| --- | --- |
| late REFUTE | fix, offer, rebuild; `stack.md` shows it; `open` waits for new reviews; then it merges |
| landed elsewhere since the offer | `rebuild` refuses; `close` works; the other ticket builds into a new stack |
| reserved after `open` | `close`, then `build --human` works |
| upper PR merged into the branch below | recorded as not landed; `close` frees it; it builds again and passes the normal delivery check (Z1-Z7) |
| base not fetched, or lagging | nothing recorded; `landed` works later (Z9-Z14) |

**A landed upper PR that still names the branch below** is recorded as landed: the base is asked first (S1, L1, Z14.2).

**Is the "away" proof ever wrong the other way?** I found no case. The one candidate is a whole stack merged by hand as one merge commit while the base lags, since that commit does hold the stack's own commits. There the bottom PR answers "cannot tell" first, so `landed` and `close` refuse, and `landed` records both once the base shows it (probed).

**X13.** The change is right. "No merge commit" used to print `MERGED` for the whole stack without knowing where it went, which is exactly CR1. It is now exit 1, says "may have merged" and names `stack.sh landed`; nothing is lost. It is stricter than `merge-pr.sh`, which still prints `MERGED commit=unknown`. A single PR has no branch below it to go to, so the difference is justified.

**C1 holds.** X13 was written on this branch, so no assertion that existed before CON-323 was edited. This round touches no script of the single path; `gate-verdicts.cjs` only gains a function that nothing on that path calls.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None. No change to the merge scripts is needed.

### Non-blocking Suggestions

1. **Before the archive:** add to `specs/ticket-stack-merge/spec.md`: a merged PR counts as landed only when the fetched base holds its commit; a PR merged into the branch below is named, not recorded, and freed by `close`; a base that cannot be fetched or lags records nothing; a member's own refusal after the build stops `open`, readiness and the merge; a gate refused after readiness stops the merge; `open` refuses a member that was reserved, offered again or landed. Add the matching tasks. Otherwise the canonical spec will not hold the rules of this round.
2. A dead end that takes three hand-made steps: someone points the bottom PR at another branch, merges it there, and deletes that branch. `landed`, `close` and `rebuild` then all say "run stack.sh landed again later", for ever (probed). While that branch exists, `close` works. One sentence in the docs would do: restore the branch, then `close`.
3. A test for a verdict without a time in `lateRefusal`.
