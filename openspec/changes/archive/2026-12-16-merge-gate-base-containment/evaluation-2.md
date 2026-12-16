## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed head: f6f8505daa6600ba093f33cdc47a107e5a040519 (diff from cycle 1: 0e35152..HEAD).

### What I ran
- `nice -n 19 npm test`, once: exit 0. 4029 node tests pass, every shell suite has 0 failed (start-servers 38/0, merge-pr 279/0).
- `openspec validate merge-gate-base-containment --type change`: valid. The six changed tracked copies I compared are identical to `core/scripts`.
- Cycle 1 probes: X1, X2, X3 (squash, merge, rebase with two commits) exit 1, never 6. X2 and X1 say "may have merged". X4 and X5 refuse with no merge call. X6 exits 6. All correct.
- Mutations: E1, E3, E4 killed (E3 and E4 survived in cycle 1). **E2 survives now; cycle 1 killed it.** See change request 1.

### Cycle 1 change requests
1 fixed. 2 fixed in code, but the test move opened a gap (request 1 below) and the new error text has the wrong wording (request 2). 3, 4, 5 and 8 fixed. 6 fixed except for that wording. 7 fixed except for one false sentence (request 3).

### Phase 1: Spec Review — FAIL
Issues: requests 2 and 3.

### Phase 2: Code Review — FAIL
Issues: requests 1 and 4.

### Phase 3: UI Review — N/A

### The four questions
- (a) The own-landing tree rule is sound. It can only turn a 6 into a 1 with "check by hand", so a false match costs a human look and never a merge. It also works when another commit lands after ours. One hole is left, see the first suggestion.
- (b) The role text gives one limit (3 updates, the fourth goes to a human) everywhere, and each exit code has one row. The remaining mismatch is request 2.
- (c) The `main` fallback in `pr_reconcile_behind_once` (lib/pr-reconcile.sh:32) is out of scope. It is old code, it needs GitHub to answer BEHIND with no base name, and it decides no merge: the readiness check and merge-pr.sh never use it.
- (d) The start-servers failure is not from this change. The diff from the base touches neither the script nor its test, and neither uses a changed file. The case failed with exit 1 instead of 0 on the "reuse a healthy listener" path. That path uses a random port, a 5 s start wait and a 5 s health limit, so load or a port clash would explain it. The kept log has no stderr, so the exact cause is not proven.

### Overall: FAIL

### Change Requests
1. `test/scripts/merge-pr.test.sh:252-274` (A2, and its control A2.7): the hook that moves the base now fires on `pr view 7 --json baseRefName`. That call is the first line of the last-check block itself. If the whole block is moved to BEFORE the readiness wait, the hook moves with it and all 279 cases still pass. So nothing tests that the fetch and containment check come after the wait, which is the point of the ticket. The code is right today. Fire the hook on readiness's last query instead: `pr view $BRANCH --json mergeable,mergeStateStatus,reviewDecision,headRefOid`, occurrence 1. I checked it: the real script gives exit 6 and 0 merge calls; the mutant gives exit 0 and 1 merge call. Add this mutation ("last check moved before readiness") to `evidence/mutations.py`.
2. `core/scripts/merge-pr.sh:251`: a failed `gh` read prints `could not read the pull request's base branch again ...`. D1 says a `gh` error begins `could not query ... via gh`, and the auditor's table maps by that start, so this outage becomes ESCALATE instead of BLOCKER (the spec scenario "An environmental failure blocks verification" wants BLOCKER). Use `could not query the pull request's base branch via gh again before the last check: ...`, assert the start of the text in X5.2, and refresh the tracked copy.
3. `docs/config-reference.md`, the "already running while `concertino sync` runs" passage (about line 445): it says nothing is merged with "old role text and the new script". That is false. The old auditor text runs `gh pr merge` itself, and that permission is still granted, so it can merge without the last check and without the pinned head. Only the first case (new text, no script) is safe. Say so: "With new role text and no script, nothing is merged. With old role text, the auditor still merges the old way, without the last check." Keep the advice to finish or restart such lanes.
4. `openspec/changes/merge-gate-base-containment/evidence/full-suite.txt`: the counts are matched to the wrong suites, shifted by one row for most of the list. It gives merge-pr.test.sh 144 (real: 279), start-servers.test.sh 136 (real: 38, as its own note says) and check-pr-mergeable.test.sh 32 (real: 144). Correct the pairing, or keep only the exit code, the node totals and the number of suites.

### Non-blocking Suggestions
- One narrow case still returns 6 for a merged PR: another commit lands just before ours, `gh pr merge` exits 1 after merging, and all five state reads still say OPEN. Then no commit has the audited tree. A re-run reports MERGED and RACED correctly. On this path, add one line to the output: "gh pr merge was run and failed; check that none of these commits is this pull request's own". It keeps the spec's "never reported as not merged" honest.
- `--max-count=50` can become 1 with no test failing. Add a case where our commit lands and another lands after it.
- A missing `isCrossRepository` or `isDraft` refuses, but says "comes from another repository" or "is a draft". Say that the field is missing.
- `core/roles/orchestrator.md`, ESCALATE/BLOCKER branch: it says to check the PR's state first, but not what to do if it IS merged. Add: "tell the human it merged and ask for the go-ahead for Phase 4".
