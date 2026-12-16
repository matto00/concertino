## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed: uncommitted change dir on HEAD cf5eb13cb6f48b0932241888516bf9f297f0dbcf.

### What I verified (with evidence)
- **Premise is real.** `check-pr-mergeable.sh:114-147` and `check-merge-readiness.sh` condition 1 hold the same loop. Both discard jq errors and `break` when the pending and failed name lists are empty, so an empty, unparseable or all-SKIPPED list passes. `check-merge-readiness.test.sh` 4.1 and `check-pr-mergeable.test.sh` case 1 assert that today.
- **Verdict order (D2).** Walked each state: failed, failed plus cancelled, cancelled plus running, cancelled alone, required absent while others run, required absent and settled, skipped only, empty with and without `hasChecks: false`, unknown conclusion. No path reaches PASS without a SUCCESS except the owner-ruled opt-out, and a red check beats the opt-out.
- **Termination (D4).** With nothing running, one invocation ends in exit 1 after min(register, overall). If checks ran first and the overall limit hits mid-unsettled, exit 3 is returned and the next invocation starts at zero and reaches the register limit by itself. The auditor is also capped at three invocations (`auditor.md:103-108`). With the existing test setting `CONCERTINO_CI_WAIT_TIMEOUT_SEC=0` the empty case is an immediate FAIL.
- **Exit codes** match the callers: `orchestrator.md` step 7 (0/3/1) and `auditor.md` (0/3/1/4/5).
- **Stale commit (D5).** After the gate sees local HEAD with a settled list, `pr_verify_head` checks the same local HEAD again, so the described route is closed. See note 3 for one assumption.
- **Config.** Top level fits: the human-merge path needs it and `agentMerge` is off for many projects. The root schema is `additionalProperties: false`, and the schema edit is tasked. Validating through a module beside the script avoids the known consuming-repo problem of `require(lib/config.js)`; task 4.3 tests that layout.
- **Skipped-only not passing** is right as a default. The last 25 merged helio PRs each had 31 SUCCESS and 1 SKIPPED, so the main consumer is unaffected. The existing "SKIPPED beside SUCCESS passes" tests (3.2, 3.3) stay true.
- **Spec delta.** The MODIFIED `agent-merge` requirement keeps all eight existing scenarios and adds one. `openspec validate ci-zero-checks-not-green --type change` reports valid.
- **Acceptance criteria.** 1: D2.8, D2.9, D4. 2: D2.4. 3: D2.6, D2.7. 4: tasks 1.1, 4.1. 5: D2.3 to D2.5.

### Is a wrong PASS still possible?
Yes, in one disclosed case: `requiredChecks` is unset and a check registers after everything reported so far has succeeded. It is no worse than today and is listed under Standing limits. Note 3 is a second, unproven possibility.

### Verdict: CONFIRM

### Non-blocking notes
1. **Dead end for a repo with no CI but a bot workflow (recommended fix).** `hasChecks: false` has "no effect when any check is reported". A repo whose only PR workflow is a labeler or Dependabot-metadata job reports SKIPPED on every ordinary PR, so it can never pass and has no setting to change. The current header of `check-merge-readiness.sh` describes this shape as one to avoid. It also sits badly with the owner ruling that a declared no-CI repo passes. Suggested: with `hasChecks: false`, a list holding only SKIPPED/NEUTRAL also passes with the NOTE. That cannot hide a failed, cancelled or running check. If kept as is, record it under Standing limits. Either way keep D2, D3 and the spec requirement in step.
2. **This repo's own required names are not delivered by the PR.** `concertino.config.json` is gitignored (`.gitignore:5`) and exists only in the main checkout; task 3.1 only edits `config/examples/concertino.json`. Until someone adds `ci.requiredChecks` to the live file, the ticket's direction to require `test (16)` and `test (22)` is not in force. State this as an explicit post-merge step in the PR body and the report to the owner.
3. **D5 says more than the query shows.** `GH_DEBUG=api` shows gh 2.103.3 builds `statusCheckRollup` from `commits(last: 1)`, not from `headRefOid`. They are separate fields of one response, and the rollup does not say which commit it describes. I have no evidence that they ever disagree. Either also compare that commit's oid, or record the assumption under Standing limits.
4. **PENDING with nothing running.** If the overall limit expires partway through unsettled time, there are no running names to print. Specify a message with the unsettled reason, not "still running".
5. **Undefined comparisons.** A missing `headRefOid` or an unresolvable local HEAD must count as a mismatch; two empty strings must not compare equal.
6. **NOTE goes to stderr**, as the existing NOTE lines do, so stdout stays exactly `PASS`. Have the orchestrator text relay the NOTE when presenting the PR, otherwise the disclosed limit reaches nobody.
7. **Numeric settings.** A non-numeric timeout or a zero poll interval loops forever today. The new helper should reject or default such values, since "the wait always ends" is now a requirement.
8. **Stale text to update:** `docs/config-reference.md` about line 490 ("still passes on an empty `statusCheckRollup` today"), the `check-merge-readiness.sh` header ("An empty rollup ... passes immediately"), and the `auditor.md` CI paragraph.
9. Case 1 of `check-pr-mergeable.test.sh` and 4.1 of `check-merge-readiness.test.sh` assert the bug. They should be inverted, not just given a green check as task 2.5 might be read.
