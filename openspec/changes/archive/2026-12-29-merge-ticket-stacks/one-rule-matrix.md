> Written for the first version of the patch, before commit 6376a1a. Four cells are too good; design.md and docs/ticket-stacks.md ("Known limits") are right where they differ. See evaluation-9.md.

# CON-323: every "no", before and after `one-rule.patch`

Before = the scripts of 9ee7e49. After = the same with the patch.

- **K** kept: refused, or turned into a reservation
- **S** shown to the next reviewer
- **L** lost, nobody is told
- **–** cannot happen
- (p) probed on both sides in a scratch repository with the GitHub stub, (t) an existing suite case, (c) read in the code only

"K → K" means unchanged. A cell in **bold** changes with the patch. "Limit n" points to the list at the end.

"Four holds" = the PR closed, set to draft, changes requested, an extra commit (or the branch moved back). They run through the same code (`held`).

## 1. The ticket delivered on its own (`check-merge-readiness.sh`, also through `merge-pr.sh`)

| State of the stack that holds or held it | Four holds | Another base | Unstacked | Offered `false` | Stack's reviewer refused, or `halt` on that |
|---|---|---|---|---|---|
| not in the stack's record, never offered | – | – | – | – | – |
| built, `open` not finished | **L → K** (c) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| open | **L → K** (p, all four) | **L → K** (c) | **L → K** (p) | K → K (p) | **L → K** (p) |
| merge request pending | **L → K** (p, closed) | **L → K** (c) | **L → K** (c) | K → K (c) | – |
| part merged, not recorded yet | **L → K** (p, closed) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| part merged, `landed` said PARTIAL | **L → K** (p, closed) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| `close` interrupted | K → K (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| landed as a whole | – | – | – | ends with the delivery (t) | – |
| closed (abandoned) | K → K (p, all four); extra commit after a part merge L → L, limit 1 | **L → K** (p) | L → L, limit 2 (p at `close`) | K → K (p) | not refused by a script, L → L (p); the role text hands the report over |
| a human's (`--human`), open | **L → K** (p, closed) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| a human's, closed | K → K (p) | **L → K** (c) | L → L, limit 2 (c) | K → K (c) | as above |
| record broken or gone | **L → K** (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| log unreadable | **L → K** (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| log gone, record still there | **L → K** (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| set up a second time by hand | **L → K** (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| whole folder gone | L → L, limit 3 (p) | L → L | L → L | K → K (c) | L → L |
| pruned after `close` and cleanup | K → K (p) | **L → K** (c) | L → L, limit 2 | K → K (c) | not told |
| ticket's run restarted, stack open | **L → K** (p, closed) | **L → K** (c) | **L → K** (c) | K → K (t) | **L → K** (c) |
| ticket's run restarted, stack closed | K → K (p) | **L → K** (c) | L → L, limit 2 | K → K (t) | as "closed" |

The ticket's own final REFUTE: K → K (p) in every state. After a restart the single path asks for a new cold final gate, as it always did (c).

"K" while the stack is open means: refused until `stack.sh close`. It is `close` that turns a hold into a reservation. So a ticket without any hold is refused too until then, and passes afterwards (p).

## 2. `stack.sh rebuild`

| State | Four holds | Another base | Unstacked | Offered `false` | Own final REFUTE | Stack's reviewer refused |
|---|---|---|---|---|---|---|
| built, `open` not finished, number noted | K → K (p) | **L → K** (c) | – | K → K (c) | K → K (c) | K → K (c) |
| the same, number **not** noted, PR closed | **L → K** (p) | – | – | K → K (c) | K → K (c) | K → K (c) |
| open | K → K (t, all four) | **L → K** (p) | L → L, limit 2 (p) | K → K (p) | K → K (t) | K → K (t) |
| second attempt | K → K (p) | **L → K** (c) | L → L, limit 2 | K → K (c) | K → K (c) | K → K (c) |
| a human's | K → K, reserves (t) | **L → K**, reserves (p) | L → L, limit 2 | K → K (c) | K → K (c) | K → K (c) |
| number of an old stack used again | no false hold (p) | | | | | |
| ticket restarted | K → K (p) | **L → K** (c) | L → L, limit 2 | K → K (t) | **L → S**, and asked again (p) | K → K (c) |
| part merged, landed, abandoned, unreadable, lost | refuses to run (t, c) | the same | the same | the same | the same | the same |

## 3. `stack.sh close`

| State | Four holds | Another base | Unstacked | Offered `false` | A reviewer's refusal |
|---|---|---|---|---|---|
| `open` not finished, number noted | K → K (p) | **L → K** (c) | – | K → K (c) | S → S (c) |
| the same, number not noted, PR closed | **L → K** (p) | – | – | K → K (c) | S → S (c) |
| the same, extra commit, then closed by hand as the script says | **L → K** (p) | – | – | K → K (c) | S → S (c) |
| open | K → K (t, p) | **L → K** (p) | L → L, limit 2 (p) | K → K (p) | S → S in the next `stack.md` (p) |
| merge request pending | K → K (p) | **L → K** (c) | L → L | K → K (c) | – |
| part merged, recorded | closed, draft, changes K → K (p, t); extra commit L → L, limit 1 (p) | not counted: GitHub moves it itself (p) | – | K → K (c) | S → S (c) |
| part merged, not recorded | refuses, names `landed` (t) | the same | the same | the same | the same |
| merged into another branch, the other PR closed | K → K (p) | not counted (c) | L → L | K → K (c) | S → S (c) |
| interrupted, run again | K → K (p) | **L → K** (c) | L → L | K → K (c) | S → S (c) |
| run twice, or after abandoned | K → K, the reservation stays (p) | K (c) | – | K → K (c) | S → S (c) |
| landed | – | – | – | – | – |
| a human's | K → K (p) | **L → K** (c) | L → L | K → K (c) | S → S (c) |
| member cleaned up before `close` | **L → K** (p) | **L → K** (c) | L → L | L → L, limit 4 (p) | S → S (c) |
| ticket restarted | K → K (p) | **L → K** (c) | L → L | K → K (c) | S → S (c) |
| record or log unreadable, lost | refuses, loud (p) | the same | the same | the same | the same |

## 4. `stack.sh open` again

| State | Closed | Draft | Changes | Extra commit | Another base | Unstacked | Own final REFUTE | Stack's reviewer |
|---|---|---|---|---|---|---|---|---|
| number noted, not linked | K → K (p) | goes on, readiness refuses (p) | the same (c) | K → K (c) | K → K (c) | – | K → K (t) | K → K (p) |
| number not noted | **L → K** (p) | goes on, readiness refuses (c) | the same (c) | K → K (c) | K → K (c) | – | K → K (t) | K → K (c) |
| linked | K → K (c) | goes on, readiness refuses (c) | the same (c) | K → K (c) | K → K (c) | not linked again, readiness refuses (c) | K → K (t) | K → K (c) |
| closed, then reopened by the person | goes on (p) | | | | | | | |
| ticket restarted | as above | | | | | | **L → K** (p) | K → K (c) |
| any other state | refuses to run (c) | | | | | | | |

## 5. Readiness and `merge-stack.sh`

| State | Four holds | Another base | Unstacked | Offered `false` | Own final REFUTE | Stack's reviewer | `halt` with good gates |
|---|---|---|---|---|---|---|---|
| open | K → K (p, t) | K → K (p) | K → K (p) | K → K (p) | K → K (p) | K → K (p) | L → L, limit 7 (p) |
| between readiness and the request | K → K (p) | K → K (c) | K → K (c) | K → K (t) | K → K (t) | K → K (t) | L → L |
| pending, called again | K → K (p) | K → K (c) | K → K (c) | K → K (c) | K → K (c) | K → K (c) | L → L |
| second attempt | K → K (p) | K → K (c) | K → K (c) | K → K (c) | K → K (c) | K → K (c) | L → L |
| ticket restarted | K → K (p) | K → K (c) | K → K (c) | K → K (t) | **L → K** (p) | K → K (c) | L → L |
| a human's stack | no script merges it (t) | | | | | | |
| part merged, landed, abandoned, unreadable, lost | refuses, or reports the landing (t, c) | | | | | | |

During the last base fetch and the request itself nothing is asked any more. That window is documented and unchanged.

## 6. `stack.sh landed`

It records merges and frees nothing. It reads no hold and loses none; `close` asks afterwards (p). Unchanged.

## 7. `stack.sh build` of a new stack

| State of the old stack | Four holds | Another base | Unstacked | Offered `false` | A reviewer's refusal |
|---|---|---|---|---|---|
| open, pending, part merged | refused: "already in STACK-n" (p) | the same | the same | the same | the same |
| closed | K → K (p) | **L → K** (c) | L → L, limit 2 | K → K (p) | S → S (p) |
| record broken or gone, log unreadable | refused: "cannot tell" (p) | the same | the same | the same | the same |
| log gone, record still there | **L → K** (p) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| set up a second time by hand | **L → K** (c) | **L → K** (c) | **L → K** (c) | K → K (c) | **L → K** (c) |
| whole folder gone | L → L, limit 3 (c) | L → L | L → L | K → K (c) | L → L |
| landed | needs a new offer (p) | | | | |
| beside someone else's broken record | **refused → works** (p) | | | | |

## 8. `cleanup.sh --phase4`

| What | State | Before | After |
|---|---|---|---|
| the stack | open or part merged | wrote "delivered"; pruned after 30 days with every hold in it: L (p) | **K**: refuses, "run stack.sh close first" (p) |
| the stack | log unreadable | the same L (p) | **K**: refuses (p) |
| the stack | closed or landed | works (p) | works (p; suites) |
| the stack | any, with `--force-teardown` | goes on (p) | goes on; `close` still works afterwards and keeps the hold (p) |
| a member | stack still open | its hold was lost at `close` (p) | **K**: `close` reserves it (p) |
| a member that did not land | stack closed, ticket reserved | the reservation ends: L (p) | L → L, limit 4 |

## Limits that stay

1. **An extra commit after a part merge.** GitHub pushes the upper PRs again itself. The scripts do not tell the two apart. Use draft or close.
2. **Unstacking.** `rebuild` takes the stack apart itself, so an interrupted rebuild looks the same. It says "not like this", not clearly "no". While unstacked, nothing merges. Only `rebuild` or `close` undoes it.
3. **The whole folder of an open stack is gone** (deleted by hand, or marked `abandoned-stale` by hand and pruned after 30 days, probed). Nothing is left to ask. The PRs on GitHub stay as the person left them.
4. **Cleaning up a ticket that did not land** writes "delivered", and that ends its reservation. Only the role text prevents it: Phase 4 is for tickets that landed. The single path uses the same script.
5. **A PR closed, and its branch deleted, in the moment before `open` noted its number.** Nothing shows that it existed.
6. **A script killed between noting "I close this PR" and closing it.** A person's close right then counts as the script's.
7. **`halt`** is read by no script, on neither path. A refused gate stays refused.
8. **An auditor's `ESCALATE`** is checked by no script, on neither path, and the next `stack.md` does not name it.
9. **A `--human` stack that is closed** leaves no trace. Its reserved tickets stay reserved.
10. **A ticket's own earlier PR** is not looked at when the ticket is offered to a stack.
11. **`released` before `close`** is undone by that `close`, because the PR is still held. Close first.
