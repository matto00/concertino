## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed head: 44931b2914c9a14282b65b69f28b26dfae3a60d2 (fix commit d7aed43). Base: 62eb89ca05083d0e2052ffa8a0678d15aaa7cace (origin/main, read live, contained in the head).

I found no way to make an agent merge an untested or unaudited head, and no false stop on a healthy PR. Round 1's three change requests are fixed.

### What I verified (with evidence)

- **Suite.** `nice -n 19 npm test`, once: exit 0. Node 4029 pass, 0 fail; 54 shell summaries with 0 failed. Log: `.concertino/scratch/CON-236/skeptic2/full.log`. `openspec validate`: valid. `core/scripts` and `scripts/concertino` are identical apart from generated files.
- **Round 1 CR 1 (role text).** Both sentences are gone from `auditor.md`, and render tests d.36-d.42 cover them. Exits 3, 4, 5 and 6 get the same meaning in the auditor's readiness list, its merge table, its guardrails and the orchestrator's verdict table, step 8 and breaker table.
- **Round 1 CR 2 (merged or closed PR).** I re-ran round 1's probe with the new scripts for squash, rebase and merge. Readiness and `--update-base` on a merged PR now exit 1 with "already MERGED", and the remote branch does not move. Real `gh` returns both fields (`pr view 153 --json baseRefName,state`).
- **Round 1 CR 3 (surviving mutants).** Both are now killed (Y1, Y2).
- **Rest of the probe, all three methods.** Moved base: exit 6, no merge call. After the update, old verdicts stay valid. Old audited head: exit 1. Commit landing inside the merge: MERGED plus RACED with only the other commit. Second call: no second merge command.
- **My own mutations**, in a full-layout copy where the control passes (163, 295, 230). Nine mutants, nine killed: merge-commit guard off, repair push removed, CLOSED allowed, missing state allowed, git error read as contained, first `run.start`, no state read before exit 6, last containment check skipped, no `--match-head-commit`.
- **The new push in `pr_update_base_once`.** It runs only when HEAD is a merge commit, contains the base, and is a fast-forward of origin's branch. It is never forced. A plain unpushed commit at HEAD is not pushed (U.45). It merges nothing to the base; the pushed head still has to pass CI, the head match, the stale-review check and the audit, so a push after a stale verdict cannot turn into a merge.

| Criterion | Result |
| --------- | ------ |
| A1-A4 | Met: `merge-pr.sh` steps 1-7, tests A2.x, A4.x, H.x |
| B1, B2, B4-B6 | Met: readiness condition 0, CI gate, condition 3b |
| B3 | Met: exit 6 and `BASE-MOVED`, also in the role text |
| P1-P5 | Met: one new rule, removed alone; deny/ask scan; two checked arguments only |
| R1-R3 | Met: remaining race documented and reported; limit 3 with options; all three methods merge |

### Verdict: CONFIRM

### Non-blocking notes

1. **The new state read before exit 6 does not compare the head** (`merge-pr.sh`, the `LAST_STATE` block). It asks for `headRefOid` and ignores it. I reproduced it: if a human pushes a new commit and merges it between readiness's last query and the last fetch, the script prints `MERGED ... head=<audited head>` and exits 0, although the PR merged at another head. The spec scenario "Merged at another head" says it fails, and step 3 does fail for the same state. I do not block on it: the agent runs no merge command, the window is a few seconds and needs both a push and a merge by hand, and the output still shows a `RACED` line saying the landed tree differs. The fix is the same comparison as step 3. The two state reads after `gh pr merge` have the same omission.
2. The comment and the spec say the repair push leaves "other unpushed work" alone. That holds only when the unpushed commit is HEAD. Unpushed commits below the merge commit go along with it, as they always have on the ordinary update path. They are judged as part of the new head, so this is wording only.
3. `auditor.md` says that running CI is "never a matter for a human", but a third `PENDING` is an `ESCALATE` further down. The later text is specific enough to follow; "not at first" would be exact.

### Follow-ups

- BUG: none. MEDIUM OR ABOVE: none.
- LOW: note 1, if it is not folded into this change.

Disclosure: for the probe I copied round 1's fixture directories with `cp -r`. They contain a generated `.concertino.env`. I did not open or print it; the scripts under test may source their own fixture copy.
