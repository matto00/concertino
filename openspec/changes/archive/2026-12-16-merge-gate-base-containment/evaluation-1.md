## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed head: 0e3515299dae64b32e4897eb2f8803702aa7bb02, base 62eb89ca05083d0e2052ffa8a0678d15aaa7cace.

Gates I ran on that head:

- `npm test`: exit 0. Node: 4029 tests, 0 failed. Every shell suite reports 0 failed.
- `openspec validate merge-gate-base-containment --type change`: valid.
- Tracked copies in `scripts/concertino/` of the changed scripts are byte-identical to `core/scripts/`.

### Phase 1: Spec Review — FAIL

| Criterion | Result |
| --------- | ------ |
| A1 | Met. Every refusal in `merge-pr.sh` before step 7 ends the script, and tests assert zero merge calls. |
| A2 | Met. Cases A2.* and A4.*. I removed the last check, and separately moved it ahead of readiness. Both were caught. |
| A3 | The pin is there and tested (O.4). The role text records the head too late: CR 3. |
| A4 | Met. Nothing sits between the last check and `gh pr merge`. |
| B1 | Met, except when the PR is pointed at another base during the CI wait: CR 2. |
| B2, B4, B5, B6 | Met (R.2 to R.4, B4.*, M1, M2). |
| B3 | Script part met. Role text differs from D5: CR 5. |
| P1, P2, P4, P5 | Met (`emit.test.js`, suites 8 to 13, S.1 to S.18). |
| P3 | Code met. The docs omit most sources the check cannot see: CR 7. |
| R1 | The docs state the race. The RACED follow-up differs from D4: CR 6. |
| R2 | Not met. The role text gives two different limits: CR 4. |
| R3 | Met. H.* and RACE.* for squash, merge and rebase. The RACED list is right for each method. |

### Phase 2: Code Review — FAIL

The claim "a merge that happened is never reported as not merged" is false in two reproduced cases (CR 1).

The executor's mutation list is honest for what it covers. My four mutations, in a full-layout copy:

| Mutation | Result |
| -------- | ------ |
| Last containment check removed, base SHA kept so nothing else breaks | Caught, 11 cases |
| Last containment check moved before readiness | Caught, 5 cases |
| "Base moved" answer after a failed merge command removed | **Survived**, 244 of 244 pass |
| `CLOSED` after the merge command reported as merged | **Survived**, 244 of 244 pass |

Environment: `CONCERTINO_*` tunables and `CLAUDECODE` do not skip a containment, CI or head check. `CLAUDECODE` matters only for a run recorded as codex or opencode, as designed.

Condition 3b's fallback to `main`: it belongs in this change. See CR 2.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **A merged PR can be reported as BASE-MOVED.** `core/scripts/merge-pr.sh:266-296`. `STATE` keeps the value of an earlier read when later reads fail, and the base check after a failed command sees the PR's own merge commit as "the base moved". Reproduced with the suite's stub (`/home/matt/Development/concertino/.concertino/scratch/CON-236/eval1/probe/test/scripts/probe.sh`):
   - X1: the merge goes through, `gh` exits 1, the first state read says OPEN, later reads fail. Result: exit 6, and the "missing" commit listed is `squash of the PR`.
   - X3: same, but every read still says OPEN. Same result.
   - X2: `gh` exits 0, with the reads of X1. Result: "still OPEN, so it is not merged now", although the last reads failed.

   The orchestrator would then merge the base into an already merged PR. Fix:
   - Let only the last read decide: clear `STATE` and `LANDED` at the top of each loop pass, so a failed last read gives the existing "could not query ... may have merged" message.
   - Before exit 6 on this path, read the state once more after the fetch. `MERGED` goes to `report_merged`; unreadable gives the "may have merged" message. If it still says OPEN, do not return 6 when the missing commits may be this PR's own landing. The simplest safe answer there is exit 1 with "may have merged, check by hand".
   - Add tests for X1, X2 and X3, for "failed command, base really moved, PR open", and for `CLOSED` after the command. The last two are the surviving mutations.

2. **The base name is read once and can be out of date at the last check.** `merge-pr.sh:145` reads `baseRefName` before the readiness wait, which can take more than 9 minutes. Step 6 then checks that old name. Reproduced (X5): the PR is pointed at `release` during readiness, `release` is not contained, and the merge command still runs. Fix: read `baseRefName` again after step 5, before step 6, and refuse if it changed or cannot be read. Add the test.
   In the same file family, `check-merge-readiness.sh:461-466` and `:663-668` still fall back to `main` when their own query fails. Use condition 0's `PR_BASE_NAME` in both places and drop the queries. D1 says the base is never guessed, and a wrong base can make the protected-path and stale checks compare the wrong paths. Tests A2.* hook the second `baseRefName` query, so move that hook to another late call.

3. **The auditor records the audited head after the audit.** `core/roles/auditor.md`, "Merging", step 1 says to run `git rev-parse HEAD` just before the merge. A commit that lands after the trace then becomes "the audited head", and step 5 of the script compares HEAD with itself. D8 says the criteria are traced at a head the auditor records. Fix: record the SHA before the criteria trace (section 4), diff against that SHA, and pass that same SHA to `merge-pr.sh`. State that it is never re-read later. Add a render assertion.

4. **Two different limits.** `core/roles/orchestrator.md:2003-2006` says the third `BASE-MOVED` goes to the human. Step 8 (below 3: update), the table at line 2044, the spec and D5 all say the fourth. Change the paragraph to: 3 updates per run, the fourth `BASE-MOVED` goes to the human. Also say in step 8 that the escalation names the number of rounds and the missing commits, as D5 requires. Add a render assertion for the wording.

5. **Step 7 does not follow D5, and says something false.** D5: on agent-merge runs, step 7 is called once with `--update-base`, and on PENDING again without it. The role text never does this and says to use the flag "only on that path" (step 8). A base that moved during execution then costs a whole auditor run and one of the 3 rounds. Fix step 7 to match D5.
   The sentence "A `BEHIND` reason here is not repaired by this call: the script only reads" is false. Without the flag, `check-pr-mergeable.sh:98` still merges the base and pushes when GitHub says `BEHIND`. The same false claim is in `core/scripts/README.md`, in the `--update-base` bullet ("Without the flag the script only reads") and the table row ("reads only unless `--update-base` is given"). Correct all three, then refresh `scripts/concertino/README.md`.

6. **Outcome mapping gaps in the role text.**
   - `auditor.md`, readiness section and exit table: only `could not query ... via gh` is BLOCKER. D1 and D8 also make `could not fetch` BLOCKER. Neither role file mentions it. Add it in both places.
   - `auditor.md`: a missing permission grant matches two rules, exit 1 "real condition" (ESCALATE) and the last paragraph (BLOCKER). Put it in the table once.
   - `orchestrator.md`, RACED: the text says "look once". D4 says a bounded look, at most 3 rounds of about 9 minutes, reporting "no CI on that commit" or "still running" as such. `gh pr checks` does not show a base commit's CI, so remove it. Cover `RACE-CHECK unknown` separately: the text now says base commits landed, which is not known in that case.
   - `orchestrator.md`, `ESCALATE` / `BLOCKER`: "The PR remains open" is false when the script says it may have merged. Say: if the report says so, check the PR's state first.

7. **`docs/config-reference.md`, agent-merge section, is missing content that D6 and task 3.3 require.**
   - Sources the check cannot see: list `--disallowedTools` and `--settings` flags, session approvals, hooks and the `autoMode` rules. Today it says "anything a harness adds at run time".
   - Per-run use: say that a repo with `enabled: false` that uses `--agent-merge` adds `Bash(scripts/concertino/merge-pr.sh:*)` once to `.claude/settings.local.json`.
   - Lanes running during a sync: say to finish or restart them, because such a lane can have new role text and no `merge-pr.sh`. The current sentence ("The permission grant is a per-run use of the repo's own script, so lanes ... keep the render") is unclear and gives no instruction.

8. **Comments this change made false.** `check-merge-readiness.sh:50-52` ("this script's own reconciliation push") and `:453-460` ("condition 0's own BEHIND-path fetch"); `lib/pr-reconcile.sh:1-18` and `:57-68`, which still name `check-merge-readiness.sh` as a caller of the BEHIND reconcile and describe its push. Correct them and refresh the tracked copies.

### Non-blocking Suggestions

- `merge-pr.sh:146-147`: `.isCrossRepository // false` and `.isDraft // false` treat a missing field as "not a fork" and "not a draft" (X4 merges). Without the default, a missing value refuses.
- `auditor.md`: "The count restarts on nothing: you are never resumed" is hard to read. Suggested: "The count never restarts."
- `auditor.md`: a third run that ends in a timeout says "merge did not complete". It may have merged, so the report should say that is unknown.
- `evidence/full-suite.txt` adds 27,554 lines to the repo. The suite totals and exit code would be enough.
