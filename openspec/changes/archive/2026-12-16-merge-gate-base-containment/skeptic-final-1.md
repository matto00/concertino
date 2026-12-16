## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: 349fb14641bebe65fb1853c54870bda0f6698a34. Base: 62eb89ca05083d0e2052ffa8a0678d15aaa7cace (origin/main, read live).

I found no way to make an agent merge an untested head. The merge script itself is sound. I refute on two false stops and one test gap, all small.

### What I verified (with evidence)

- **Suite.** `nice -n 19 npm test`, once: exit 0. Node 4029 pass, 0 fail; 54 shell summaries with 0 failed.
- **Real gh.** `gh` 2.103.3 accepts every `--json` field used (read against merged PR 153), and `gh pr merge` has `--match-head-commit`, `--squash`, `--merge`, `--rebase`.
- **Real run logs.** In helio, concertino and rama every `run.start` has an absolute worktree, a branch and a harness. Some tickets have several; the last one is used.
- **Own probe** (`.concertino/scratch/CON-236/skeptic1/probe.sh`): consumers synced from helio's and rama's real configs and settings, gitignored `scripts/concertino/`, no `lib/config.js`, worktree at `.concertino/worktrees/bug/some-desc/T-1`, two `run.start` events and a torn line, a `gh` stub that rejects unknown JSON fields. Run for squash, rebase (spec provider `none`) and merge:
  - base moved: exit 6, no merge call; `--update-base` merges and pushes; the old verdicts stay valid
  - old audited head: exit 1, no merge call
  - another commit landing inside the merge call: MERGED plus RACED, listing only the other commit
  - second call: same report, still one merge call in total
- **Sync** with helio's and rama's configs and settings: agent-merge on adds exactly one allow rule and a second sync changes nothing; off removes exactly that one. (The guard hook that also appears is from CON-261, not from this change.)
- **Deny/ask scan** on the real helio, concertino, rama and user settings: no finding, so no false stop. 28 patterns tried; no pattern that Claude Code would apply to the merge was missed. The agent guard lets the merge command through.

| Criterion | Result |
| --------- | ------ |
| A1-A4 | Met: `merge-pr.sh` steps 1-7, probe and `merge-pr.test.sh` |
| B1, B2, B4, B5, B6 | Met: readiness condition 0, CI gate, condition 3b |
| B3 | Scripts met for an open PR. Role text contradicts it (CR 1); false for a merged PR (CR 2) |
| P1-P5 | Met. The docs list the files read and the sources not seen |
| R1, R2, R3 | Met. The docs state the remaining race; limit 3 is the same everywhere |

### Verdict: REFUTE

### Change Requests

1. **The auditor role still says a branch behind its base is a matter for a human.** `core/roles/auditor.md:45-47`, in the binding "Evidence discipline" section: "A merge condition that fails today (CI still running, branch behind base, review required) is ... a fact for a human to act on." `core/roles/auditor.md:443-445`, Guardrails: "(CI red, branch behind, review required, ...) is `ESCALATE`". Both contradict exit 6 = `BASE-MOVED`, "not an `ESCALATE`". An auditor that follows them parks the lane, which is what B3 removes. (The first also calls running CI a matter for a human, against exit 3.) Remove "branch behind" from both, and "CI still running" from the first; say that PENDING, STALE and BASE-MOVED have their own handling. Add a render assertion that neither phrase is left.

2. **A PR that is already merged or closed is reported as BASE-MOVED, and the repair then pushes to its branch.** `pr_base_name` (`core/scripts/lib/pr-reconcile.sh`) reads only `baseRefName`. After a squash, rebase or merge of the PR, the base has the PR's own landing commit, so condition 0 of `check-merge-readiness.sh` exits 6 and lists that commit as missing. The orchestrator then runs `check-pr-mergeable.sh --update-base`, and `pr_update_base_once` merges the base in and pushes to the merged PR's branch. Only then does it fail, with "local HEAD does not match the pull request's head", which hides the real reason. Reproduced for all three methods with `probe.sh` ("readiness on merged PR", "update-base on merged PR": the remote branch moved).
   This happens when the owner merges by hand during the auditor's wait, and when an auditor dies after the merge and a fresh one starts with the readiness script, so it never reaches `merge-pr.sh`'s "already merged" path.
   Fix: read `state` with `baseRefName`. If it is not `OPEN`, fail with exit 1 and a reason that says the pull request is already merged (or closed), before any fetch, merge or push, in both the readiness check and `--update-base`. Say in both role files what follows: a PR found already merged is told to the human as merged (the existing sentence in the `ESCALATE`/`BLOCKER` branch can cover it). Add tests for MERGED and CLOSED in both scripts, asserting that the branch is not pushed.

3. **Two mutants survive, one of them fail-open.** In a full-layout copy where the unmodified suite passes 286/286, `merge-pr.test.sh` also passes 286/286 with each of these:
   - `pr_base_contained` returns 0 when `git merge-base --is-ancestor` exits other than 0 or 1 ("An error is never a pass" is not tested). Use the git wrapper to exit 128 on that call and expect exit 1 and no merge call.
   - `merge-pr.sh:87` uses the first `run.start` instead of the last. Real logs have several. Add a case with an older `run.start` for another worktree and branch.

### Non-blocking notes

- A first run left in the background by a tool timeout can merge while the second run is past its state check. The second then reports BASE-MOVED or a mergeability FAIL for a merged PR. Reading the state again before exit 6 in step 6 would close most of it. The window is small.
- If the push in `--update-base` fails after the local merge, the next call sees the base contained and does not push again. It fails closed with a head mismatch.
- `.claude/settings.json` is tracked in concertino and helio, so the first sync leaves a one-line diff to commit there. The comment in `check-agent-merge-permission.sh` that the file is gitignored is not true for those repos.

### Follow-ups

None to file. The items above belong in this change.
