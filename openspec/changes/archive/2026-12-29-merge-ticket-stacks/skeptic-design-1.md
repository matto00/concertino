## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- Read ticket, proposal, design, tasks and both spec deltas; `prior-reports.sh ... skeptic-design` gives `READY count=0`.
- Read in full: `merge-pr.sh`, `check-merge-readiness.sh`, `check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/ci-gate.sh`, `lib/ci-rollup.cjs`, `lib/merge-settings.cjs`, `check-agent-merge-permission.sh`, `assert-phase.sh`, `cleanup.sh`, `lib/auditor-lease.sh`, `lib/find-run.sh`, `next-report-number.sh`. Read in part: `setup-worktree.sh` (all but its header), `persist-evidence.sh`, `emit-event.sh`, `run-gate.sh`, `squash-branch.sh`, the orchestrator role (Setup, Delivery, Phase 4) and the evaluator and auditor roles.
- GitHub, GET only: probe PRs 1-12, their runs, both probe workflows; Helio stack 459, its active ruleset (required check `ci-complete`, no bypass actors), and Helio's cancelled CI runs.
- CI dead end (change request 1). I fed the real `gh pr view --json statusCheckRollup,headRefOid` answers of probe PRs to the current judge, `ci-rollup.cjs judge`:
  - PR 1 (every check finished; `probe-stacked` CANCELLED, then a newer `probe-stacked` SUCCESS on the same head): `FAIL "CI incomplete: cancelled before a result: probe-stacked"`.
  - PR 12, a top PR, as it is now: FAIL, `probe` and `probe-stacked` cancelled. PR 6, a top PR: PENDING now; with its queued entries set to SUCCESS (simulated), the same FAIL. In both, `probe` is from the workflow with the default triggers.
  - PR 2 (no cancelled entry): PASS. This is the control.
  - Helio's `ci.yml` has the same `concurrency` (group per PR number, `cancel-in-progress` for pull requests), and its `ci-complete` job has `if: always()`. In all 8 cancelled Helio PR runs I listed (for example 52063848233 and 52047680891), `ci-complete` ended as `failure`.
- What holds up, judged from the design against the scripts: the `sha` pin plus the comparison of record, GitHub and audited heads; `^STACK-[0-9]+$` together with the `stack` field; the protected-path check per commit; the refusal of shared commits; a single-parent commit per ticket; `merge-pr.sh` refusing a stack run because its branch has no PR; the landing check by tree.

### Stated selection criterion

"Its id has the shape of a ticket id, so the event log, evidence, lease, worktree, ports, dashboard and cleanup work without a second version." and "Chosen over "the top member carries the others": that member could be the one that must leave, and its log would mix two scopes." (D1)
"That gives one commit per ticket, no rewrite of a ticket's branch and no force-push. Merging each member into the next one's branch would also work on GitHub, but then a ticket could not leave" (D2)

### Verdict: REFUTE

The core (a run of its own, commits built from the members, pinned merge, check of what landed) is sound, and I found no way for an agent to land part of a stack. But the design cannot pass its own readiness check on Helio, it contradicts itself on the fix path, and a reservation or a fix made after the build goes unnoticed.

### Change Requests

1. **D9, task 1.2: linking a stack leaves cancelled or failed runs on the same commit, and the judge refuses those for good.** Linking starts new runs on an unchanged head. With `cancel-in-progress` the older run is cancelled, its entries stay in `statusCheckRollup`, and `ci-rollup.cjs` fails on any `cancelled` or `failed` entry, even with a newer SUCCESS of the same name. On Helio it is worse: the cancelled run's `ci-complete` reports `failure`. The probe shows this on top PRs with the default triggers, so not listing `stacked` does not avoid it. Required:
   - Say how a superseded run is judged for a stack's PRs. For example: per workflow and check name only the newest workflow run counts, ordered by run id and not by job start time, because the cancelled run's `always()` job can start after the new run's job. The newest run counts whatever its state, so an older full SUCCESS never covers a newer light, running or failed one. The single-ticket path stays as it is (C1).
   - Add this row to the findings table, and tests with the PR 1 and PR 12 shapes and with a cancelled run whose summary check is `failure`.
   - State whether GitHub's own required-check rule accepts such a commit, or list it as untested and as something the first real stack must check.
   - Give the workflow rules for Helio in D9, not only as a promise in task 4.4 (AC9): how the bottom PR gets its light result, given that its first run is full and is cancelled by the `stacked` run; and in which order Helio's CI change and the config change land, since `ci-full` in `ci.requiredChecks` also applies to every ordinary PR at once.

2. **D5 against D12: the fix path contradicts itself.** D12 row 1 says that after a fix in one member, "every member's design gate and evaluator" are not done again. But `rebuild` takes a member's head from its latest offer, and an offer runs the delivery assertion, which fails with `STALE evaluator` once the member's code changed. The spec says the same ("hold for the current head"). Decide one: the changed member's evaluator runs again before the new offer (then correct D12), or a re-offer inside a stack does not need it (then say what is checked instead, and change the spec and D7). Say also that `rebuild` reads the latest offers.

3. **D6, D8: a reservation or a new offer made after the build is not seen.** The spec says "The build and the readiness check SHALL refuse the whole stack when one member may not be merged by an agent", but D8 step 7 checks only protected paths again. If the owner reserves a ticket after the build, an agent still lands it (AC6). Likewise, if a member was offered again with a fix and nobody ran `rebuild`, the version known to be faulty lands. Required: readiness, and so `merge-stack.sh`, reads each member's latest offer again and refuses when it says `agent_merge=false` or its head is not the recorded member head. Add a scenario for each.

4. **The human-merge path has two dead ends.** D8 and D13 promise that with `agentMerge.stacks` off "everything up to readiness works and a human merges the stack".
   - The readiness check takes the auditor lease. Only an auditor's verdict releases it, and it never expires. If no auditor runs, `cleanup.sh --phase4` refuses the stack's worktree, and the roles forbid clearing that with `--force-teardown`. Say who releases it (for example: take the lease only for an agent merge, or have `landed` and `close` release it).
   - The build refuses any member with `agent_merge=false`. In a repo with `agentMerge.enabled: false`, and for any run with that override, no stack can be built at all, so there is nothing for a human to merge. Either allow a stack marked as human-only, which readiness reports and `merge-stack.sh` refuses, or say plainly that stacks need agent merging turned on, and correct D8, D13 and the proposal.

5. **The reviews of a stack have no place to work.** The evaluator, skeptic and auditor need a change directory: `next-report-number.sh` fails if it is missing, and the roles make that a `BLOCKER`. A stack run has none, its members' directories are already archived, and nothing can be committed because HEAD must be the recorded top (D8 step 1). Specify: the directory, who creates it and how it stays out of the diff and out of `git status`; that it survives `rebuild`, so numbering and `prior-reports.sh` still work; what each reviewer gets per ticket (commit range, archived change directory); and whether `assert-phase.sh setup` is called for a stack run, since it demands `premise-validation.md`. Add a task and a test.

6. **A stack that a human merged in part has no way out.** D9 accepts that a human can merge the lower part on the web page. After that `close` is defined only for "a stack that has not landed", `landed` only for a whole one, and `rebuild` refuses the landed member because it "changes nothing". Say which command handles it and what results: the landed members get `stack.landed` and can be cleaned up, the others are free for a new stack. Add a scenario.

### Non-blocking notes

- Total wait: `ci_gate_wait` waits up to 540 s per call, and D8 calls it once per PR. A lower PR that finishes late followed by a slow top exceeds the 600 s tool limit. Use one deadline for the whole check.
- If a repo's CI gives light results while `ci.stackLowerChecks` is unset, nothing can tell a light top from a full one. `docs/ticket-stacks.md` should say that the setting must come with the CI change.
- `stack.sh open` should run the gate check (D7) itself, so that D4's order is enforced and not only written in the role text.
- The protected-path code finds `lib/config.js` two levels above its own directory. Moved into `lib/` it is one level deeper, so pass the root in. Task 1.1 needs a test with a non-empty `protectedPaths`.
- `stack.offer` stores a path to the body file. Copy the body into the run record at the offer, so a later edit or cleanup cannot change it.
- "GitHub refuses unless every PR is green" comes from the docs only. The first real stack on Helio is the first test of it; the hand-over steps should say so.
- `cleanup.sh` for the stack's own branch: say that `stack.landed` in the stack's log is the accepted proof when the base has moved on since the merge.
