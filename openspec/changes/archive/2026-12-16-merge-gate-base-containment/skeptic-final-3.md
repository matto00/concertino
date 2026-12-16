## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed head: 7dbf80c34def7d33a7cb1499161e7fbade53c378 (source identical to 45b7040; only reports follow it). Base: 62eb89ca05083d0e2052ffa8a0678d15aaa7cace (origin/main, read live, contained in the head).

I found no path that reports a merge of a head nobody audited, no path that merges without the base, and no lasting false stop on a healthy PR.

### What I verified (with evidence)

- **Suite.** `nice -n 19 npm test`, once, on this head: exit 0. Node: 4029 pass, 0 fail. Shell: 54 summary lines with 0 failed, none with failures. `openspec validate`: valid. `core/scripts` and `scripts/concertino` differ only in three generated files.
- **My own probe** (`.concertino/scratch/CON-236/skeptic3/probe.py`), written without the repo's test stub. The stubbed `gh` returns only the fields asked for, does real merges into a scratch origin, and a `git` wrapper records every command. 342 checks over squash, merge and rebase, 0 failed. (Its first run had 4 failures for rebase. They came from my stub, whose rebase kept the commit ids; GitHub always rewrites them. With that corrected, 0.)

| Case | Result |
| ---- | ------ |
| Merged at another head, or no head in the answer, on each of the four paths; base moved or not; `gh pr merge` exiting 0 or 1 | exit 1, "not at the audited head", no `MERGED`, `RACED` or `RACE-CHECK` line |
| Merged at the audited head by someone else, on each of the four paths | exit 0, one `MERGED` line |
| Re-run after a clean merge, after `gh` failed following the merge, after GitHub kept answering OPEN, after a merge during the CI wait | exit 0, `MERGED`, no merge command |
| Base moved at the start, or after readiness and before the last fetch | exit 6, names the commit, no merge command |
| Base moved inside the merge command | `MERGED` and `RACED`, listing only the other commit |
| Merge refused: base moved / not moved; queue; PR closed at three points; new commit after the audit | 6 / 1; 1; 1; 1 |

- **Nothing between the last check and the merge.** In the command trace, `git merge-base --is-ancestor` is directly followed by `gh pr merge 7 --<method> --match-head-commit <audited head>`, for all three methods.
- **Structure.** One `echo "MERGED pr="` (line 173) and one `exit 0` (line 228). `report_merged` is called only by `finish_merged`, which first compares `headRefOid` from the same answer.
- **Real data.** `gh pr view 153` returns every field the script reads, and `headRefOid` is still there after the merge. `run.start` records from concertino and helio carry the worktree, branch and harness that the script needs.
- **Mutations against `merge-pr.test.sh`** (control 320 pass):

| Mutant | Cases failing |
| ------ | ------------- |
| head comparison does not stop the script | 18 |
| missing head accepted | 7 |
| fourth path bypasses `finish_merged`, written to evade the "one `exit 0`" count | 3 |
| last containment result ignored | 14 |
| pin to `$PR_HEAD` instead of the audited head | 0, see note 1 |
| a harmless command added between steps 6 and 7 | 0, see note 2 |

- **Role text.** Exits 0, 1, 3, 4, 5 and 6 mean the same in the auditor's readiness list, its merge table and the orchestrator's verdict table, step 8 and breaker table. Merged at another head: the auditor gives `ESCALATE`, and the orchestrator tells the human it is not a clean merge. CLOSED: ask the human, no Phase 4, no cleanup, in both step 7 and step 8.

| Criterion | Result |
| --------- | ------ |
| A1-A4 | Met: `merge-pr.sh` steps 1-7; probe and tests A2, A4 |
| B1, B2, B5, B6 | Met: readiness condition 0 (fetch and ancestry), CI judged on the verified head |
| B3 | Met: exit 6 and `BASE-MOVED`; `--update-base`, CI, then a fresh auditor |
| B4 | Met: condition 3b compares only the branch's own paths; CI runs on the new head |
| P1-P5 | Met: one new rule, removed alone when off; deny and ask scan, with blind spots documented; exactly two checked arguments |
| R1-R3 | Met: the remaining race is documented and reported; 3 updates, then an escalation; all three methods merge |

### Verdict: CONFIRM

### Non-blocking notes

1. `merge-pr.sh:143`: `PR_HEAD` is set and never used. Delete it. The surviving pin mutant uses this variable. It is not a hole: when `PR_HEAD` differs from the audited head, GitHub refuses or an earlier step does.
2. "Nothing runs between 6 and 7" is true but no test holds it. A test could compare the line before `gh pr merge` in a recorded trace, as my probe does.
3. A merge by a human during the CI wait is first reported as "mergeability not yet determined: UNKNOWN". A re-run reports it correctly.
4. Render test d.44 looks for `it is not a`, which is too general to prove the sentence is there. d.45 covers the same sentence.

### Follow-ups

- BUG: none. MEDIUM OR ABOVE: none.
- LOW: notes 1 to 4, together as one small tidy, or not at all.
