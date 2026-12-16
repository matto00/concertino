## Evaluation Report — re-review after the final skeptic (evaluation-4.md)

Reviewed head: 4226b437da58da920a2233db50745e4181057e5e (source diff ac5b749..HEAD, commit d7aed43).

### What I ran
- Affected suites, all exit 0 with 0 failed: merge-pr 295, check-merge-readiness 230, check-pr-mergeable 163, auditor-render 130, check-agent-merge-permission 80, agent-merge-permission-render 34, rendered-scripts-drift 19, rendered-copy 37.
- `openspec validate merge-gate-base-containment --type change`: valid. Every tracked script copy is identical to `core/scripts`.
- The full `npm test` was not repeated: the changed files are covered by the suites above.
- New probes Z1-Z3: while the run is going, someone pushes an unaudited commit to the PR branch and merges the PR.

### What is right in the diff
- Reading the PR state together with the base name, and refusing anything but OPEN before a fetch, stops a push to a merged PR's branch.
- The retry of an unpushed base merge is a fast-forward only and is never forced.
- The role text no longer sends a lagging base to a human.
- The new tests cover the ancestry error, the last `run.start`, and the merged, closed and missing states.

### Phase 1: Spec Review — FAIL
Issues: change request 1. Design D3 step 3 says "`MERGED` at another head ... FAIL".

### Phase 2: Code Review — FAIL
Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. `core/scripts/merge-pr.sh:266-269`, `:303` and `:324`: a PR that was merged at a head nobody audited is reported as a clean merge of the audited head. All three places read `headRefOid` but never compare it with `AUDITED_HEAD`. Only the check at line 219 does.
   - Z1 (the block added in d7aed43): the unaudited commit is pushed and merged after readiness, before the last fetch. Result: exit 0, `MERGED ... head=<audited SHA>`, no merge call from this run.
   - Z2 (older path, line 303): the same thing during our merge command. GitHub refuses ours because the head moved, the state reads MERGED, and the result is the same. I missed this one in cycles 1 to 3.
   - Z3 (control, before the run starts): exit 1, "already merged at X, not at the audited head". This is the right answer.
   - In Z1 and Z2 the output also says `RACED base moved ... (no other commit was found ...)`, which names the wrong cause. The auditor maps exit 0 to MERGE and the orchestrator goes to Phase 4, so unaudited code on the base branch is recorded as audited.
   - Fix: at all three places, if `headRefOid` is not `AUDITED_HEAD`, end with exit 1 and line 224's wording, `the pull request is already merged at <head or "an unknown head">, not at the audited head <sha>`. One small helper used by all four places is enough. Never print a `MERGED` line in that case.
   - Tests: Z1 (hook on `pr view 7 --json baseRefName`) and Z2 (hook on the merge command), each expecting exit 1, "not at the audited head" and no `MERGED` line. For line 324, use scripted state reads that say OPEN until the read after the fetch. Add a mutation that removes the comparison. Refresh the tracked copy.

### Non-blocking Suggestions
- `core/roles/orchestrator.md:1310-1313`: for a PR that is CLOSED and not merged, "ask for the go-ahead for Phase 4" leads towards cleaning up unmerged work. For CLOSED, ask the human what to do instead.

### Critical Path
Request 1 is the only blocker. It is a small comparison in one script plus tests. Recommendation: allow one more fix round. Do not merge this head by agent or by hand until it is in, because the script exists to guarantee that what merged is what was audited.
