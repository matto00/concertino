## Evaluation Report — EVAL_CYCLES=2 (evaluation-9.md)

Reviewed head: `14a90bca2e8791b23a51e7611a0dd736aefd5b76`, base `ca96e61cb2712f535452b5f33be8de5ba5c6bcb3`. Scope: the diff since `567b7cb`: 9ee7e49 and 6376a1a (merge scripts), the CON-324 merge, 18ab43f and 9f00584 (tests, texts).

I advised on the patch behind 6376a1a and wrote one condition of it. The verdict below rests on fresh runs, and on probes of these exact scripts that I made while advising. Those are marked (earlier).

### Phase 1: Spec Review — PASS

- **skeptic-final-5.md, CR1** (a PR closed by a person did not count after a part merge): fixed as written, with H11, H19, H20 and H21.
- **The rule** (a ticket belongs to its stack until the stack is closed or has landed as a whole) stands the same in the role text, the docs, D16 and the spec delta, and the scripts follow it. The absolute sentence in the spec ("no agent path outside the stack SHALL merge") is true for the paths there are. The known exceptions are in "Known limits".
- `specs/cleanup-branch-deletion/spec.md` matches what `cleanup.sh` does.

**"Known limits" and design.md Risks.** I compared each entry with my probes. They are true, plain and carry no rating. The four security claims are all there, with what can go wrong and what to do. The two long entries say the important thing first: the stopped `open` "can end in an immediate merge". The lists leave out one harmless case, see note 4.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from `npm-test-9f00584.log`: node 4961 pass, 0 fail, 0 skipped; all 71 shell suites are in it and none reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `9f00584`.
- Own runs in the foreground: `stack-rule` 100/0, `stack-review` 756/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.
- 6376a1a holds exactly the changes of `one-rule-v2.patch`, core and rendered. 9ee7e49 holds exactly the change of skeptic-final-5.md.

**The new suite.** 14 conditions removed in scratch copies, one at a time:

| Condition | Red |
| --- | --- |
| a stack that holds the ticket stops its own delivery | a3-a14 (22 checks) |
| a partly merged stack still holds | a11 |
| a record left without its log is looked for | a22 |
| someone else's broken record blocks nobody | a16 |
| cleanup refuses a partly merged stack | b2 |
| cleanup refuses an unreadable log | b3 |
| the refusal is newer than the build | c1, c5, c6 |
| the owner's answer clears it | c7 |
| `open` sees a PR closed at the built commit | d1-d3 |
| a PR closed after a push is found | d4 |
| a member cleaned up before is reserved | f2 |
| a failed lookup of the stacks refuses | **none** |
| the stack's final review must come after the rebuild | **none** |
| another base does not count after an unrecorded merge by hand | **none** |

The last three have no test. The code is right: the second I probed (earlier) and `open` refused until a new review; the first and third I read. See note 1.

**The rule on every path**

| Path | Result |
| --- | --- |
| the ticket alone, `check-merge-readiness.sh` and so `merge-pr.sh` | refused while a stack holds it; a ticket never offered is unchanged (a1, a2; no real run log holds an offer) |
| another stack | `build` refuses; two builds at once stay a documented gap |
| its own stack | `rebuild` and readiness see the hold, `close` reserves |
| `cleanup.sh` for the stack | refused until closed or landed |
| `cleanup.sh` for an ordinary ticket or a landed member | unchanged (b6, b7) |

**The four security claims, judged as a gate.** They are real. I still rate them low:
- Three need a lost or damaged log, a second setup by hand, or a mistyped id.
- The fourth needs no tampering. It takes a stopped `open`, a person who closes that PR *and* deletes its branch, and then `close` or `rebuild` before `open`. `open` had failed loudly, and role step 4 now says to run it again first, which catches the hold. The single path loses the "no" in the same accident (probed earlier).

A gate that leaves this open is not weaker than the one in use today, and says so. I would not hold the merge for it.

**The CON-324 merge.** No hand edits. Its new texts read a ticket by `$TICKET_ID`:
- In the evaluator, skeptic and auditor the stack sections forbid that read, and each member has its own `ticket.md`.
- For the orchestrator, "Stack delivery" says it for reading, commenting and changing, and names the member to use for the check on resume.
- One text is not covered: filing a follow-up, note 2.

**The design tables** match the code. The new rows "Delivered on its own" and "cleaned up while not closed" are right.

**one-rule-matrix.md** describes the first patch. Against the final code four cells are too good: a log that is lost before any PR number was noted, `cleanup.sh` with state `none` and with a lower-case id, and limit 5, whose time lasts until `open` is run again. The docs and design.md have all of them right. The matrix is not in the repository.

**C1.** The new refusals reach only a ticket with a stack offer, or a `STACK-<n>` run. Of the older assertions, only the texts that CON-324 itself changed on main are different.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None. No change to a merge script is needed.

### Non-blocking Suggestions

1. (low) Tests for the three conditions without one. For the second: in section c, after `stack rebuild`, call `stack open` before `reviews` and expect the refusal.
2. (low) `core/roles/orchestrator.md`, "Stack delivery": the text for a standalone follow-up takes the team, the origin and the related ticket from `$TICKET_ID`. For a stack that gives the team `STACK` and an origin that is no ticket, so the call fails or the origin is lost. One sentence: "A follow-up is filed with the member it came from as its origin."
3. (low) Same section: "Never mark an open stack's run `abandoned-stale`: only that ends it." It can be read as if the mark ended it. Better: "only `close` or a whole landing ends it."
4. (low) "Known limits" could add: if a person merges a stacked ticket on its own and closes its stack PR as no longer needed, `close` reserves the ticket's next delivery. `released` lifts it.
5. (low) D12 and the spec scenario "GitHub does not say whether a person holds a PR" name three fields. `baseRefName` is the fourth (e4).
6. (information) `origin/main` has one more commit, CON-335 (#192). It changes `lib/gate-verdicts.cjs`: an answer recorded by the form hook does not clear a gate. It merges without conflict, and the stack's checks use the same function, so they follow it. That merge needs its own test run.
