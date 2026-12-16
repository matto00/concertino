## Evaluation Report — extra round (evaluation-5.md)

Reviewed head: 45b7040111fc6cc2b02e0223a299b1098af42d2a (diff c0bf495..HEAD).

### What I ran
- `nice -n 19 npm test`, once, on this exact head: exit 0. 4029 node tests pass; 54 shell summary lines, all 0 failed.
- `openspec validate merge-gate-base-containment --type change`: valid. Every tracked script copy is identical to `core/scripts`.
- My probes: Z1 (last check), Z2 (during the merge command), Z3 (before the run) and Z4 (only the read after the fetch shows it). Each is exit 1, "already merged at X, not at the audited head", with no MERGED or RACED line.
- Five mutations of merge-pr.sh, all killed by behaviour cases and not only by the line count in Z7: the comparison removed (18 cases fail), and each of the four call sites made to skip the comparison (2, 6, 7 and 3 cases fail).

### Every path in merge-pr.sh that prints MERGED or exits 0
There is one `echo "MERGED pr="` (line 173, in `report_merged`) and one `exit 0` (line 228, in `finish_merged`). `report_merged` has no other caller. `finish_merged` requires the `headRefOid` in the same answer that said MERGED to be present and equal to AUDITED_HEAD.

| Caller | Read that is checked |
| --- | --- |
| line 234, second call | the first PR read |
| line 277, last check | the state read before exit 6 |
| line 309, after the merge command | the last read of the loop |
| line 329, failed command | the read after the fetch |

- **Exit 0 without a MERGED line:** no. `finish_merged` runs in the script's own shell, the line is printed before any race check, `exit "$READY_RC"` runs only for a non-zero code, and every branch of the final `case` ends the script.
- **A PR merged at the audited head refused wrongly:** never permanently. Squash and merge, seen late or on a second call, report MERGED. If a human merges it during the CI wait, the run exits 1 with "mergeability not yet determined: UNKNOWN"; a re-run reports MERGED. See suggestion 2.

### Role text
CLOSED and merged-at-another-head are handled in both places. CLOSED: ask the human, no Phase 4, no cleanup. Another head: ESCALATE by the auditor; the orchestrator tells the human it is not a clean merge. Asserted in all three harness renders (d.43-d.47).

### Fresh look at the three scripts
I found no other place where a wrong value can lead to a merge or to a reported merge. CI is judged on the local head, the PR head is compared with the local head, the local head with the audited head, and the merge command is pinned to it. Errors in fetch, ancestry, state and base name all refuse. What is left is in the suggestions.

### Phase 1: Spec Review — PASS
Issues: none.

### Phase 2: Code Review — PASS
Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
1. `merge-pr.sh:143`: `PR_HEAD` is set and no longer used. Delete the line.
2. A merge by a human during the CI wait is reported as "mergeability ... UNKNOWN". The same read could ask for `state` and say "already MERGED".
3. `merge-pr.sh:275-280`: if the state read there says CLOSED or fails, the answer is still BASE-MOVED. That is true of the base, and `--update-base` then refuses a closed PR, so the only cost is one round.
