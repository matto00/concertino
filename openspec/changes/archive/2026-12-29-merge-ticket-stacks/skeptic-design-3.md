## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)

- Read in full: ticket, proposal, design, tasks, both spec deltas, `workflow-state.md`, and both earlier reports (`prior-reports.sh`: `READY count=2`).
- Read in full or without comments: `merge-pr.sh`, `check-merge-readiness.sh`, `check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/ci-gate.sh`, `lib/ci-rollup.cjs`, `lib/merge-settings.cjs`, `check-agent-merge-permission.sh`, `assert-phase.sh`, `cleanup.sh`, `setup-worktree.sh`, most of `check-pr-mergeable.sh`, `lib/pr-reconcile.sh` and `lib/cli/claude-settings.js`, the `agentMerge` parts of `lib/config.js` and the schema, and Delivery and Phase 4 of the orchestrator role.
- **Older lanes and the new config keys (D9).** Run with Helio's rendered `ci-rollup.cjs` and `merge-settings.cjs` on three scratch configs:
  - `ci.requiredChecks: [ci-complete, ci-full]` alone: PASS on a full result.
  - the same plus `agentMerge.stacks` and `agentMerge.stackLowerChecks`: PASS, and `method` and `enabled` still read correctly.
  - control, the key inside `ci` as in round 2: FAIL `invalid ci block`.
  - So moving the key to `agentMerge` works as claimed. Today's `check-merge-readiness.sh` reads only `protectedPaths` from that block.
- **A light result cannot land alone (D9).** The same unchanged judge, given `ci-complete` SUCCESS and `ci-full` SKIPPED: FAIL `required CI check did not succeed: ci-full (SKIPPED)`. The single-ticket path refuses it with no code change.
- **The single-ticket path on a stack run (D1, task 1.7).** `merge-pr.sh` and `check-merge-readiness.sh` both take the ticket id as an argument, so refusing by id before any `gh` call is possible and does not depend on a PR being absent. The scenario and the task now use an open, green PR on `work`.
- **Probe repository (GET only).** PR 1's head has three runs. `CI` (default triggers) ran once, `opened`, `stack=null`, at 20:58:46, before the stack was made (20:59:32). `CIS` (lists `stacked`) was cancelled, then succeeded with a higher run id. This confirms the superseded-run rule (same workflow, head and event; highest id) and that `detailsUrl` carries the run id needed to map an entry to its run. The upper PRs of the first stack got one run per workflow; those of stacks B and D, linked at once, got two.
- **Helio.** `ci-complete` is the only job in `ci.yml` with a job-level `if`, so `ci-full` ("every test job succeeded, not skipped") can be met by ordinary PRs. Only `pre-commit` exists in `.husky`, so pushing `stack/...` branches runs no hook. `pull_request` is filtered to base `main`, so an upper PR starts no run until it is linked, which fits D9's wait mode.
- **Concertino.** `ci.requiredChecks` is `test (16)`, `test (22)`; `pr-ci.yml` uses the default `pull_request` triggers. See note 1.
- **Not checked again by me:** the endpoint's answers to a wrong `sha`, to a moved lower head and to a member of a stack (`merge-async`, `gh pr merge`). These would need write calls; I took them from the design's table.

Answer to the gate's question: I found no way, by this design, for an agent to land something unreviewed, untested, reserved or partial, apart from the base race that the design states and `merge-pr.sh` already has.

### Stated selection criterion

"Its id has the shape of a ticket id, so the event log, evidence, lease, worktree, ports, dashboard and cleanup work without a second version." and "Chosen over "the top member carries the others": that member could be the one that must leave, and its log would mix two scopes." (D1)
"That gives one commit per ticket, no rewrite of a ticket's branch and no force-push. Merging each member into the next one's branch would also work on GitHub, but then a ticket could not leave: its code would stay in the branches above." (D2)

### Prior change requests

- skeptic-design-1.md #1: "**D9, task 1.2: linking a stack leaves cancelled or failed runs on the same commit, and the judge refuses those for good.**"
  - "Say how a superseded run is judged for a stack's PRs. For example: per workflow and check name only the newest workflow run counts, ordered by run id and not by job start time, because the cancelled run's `always()` job can start after the new run's job. The newest run counts whatever its state, so an older full SUCCESS never covers a newer light, running or failed one. The single-ticket path stays as it is (C1)." — RESOLVED (D9 "Superseded runs, for stacks only"; scenarios "A superseded run", "The newest run is worse"; the rule fits the PR 1 runs I read)
  - "Add this row to the findings table, and tests with the PR 1 and PR 12 shapes and with a cancelled run whose summary check is `failure`." — RESOLVED (table row "Do earlier runs stay on the commit?"; task 5.2)
  - "State whether GitHub's own required-check rule accepts such a commit, or list it as untested and as something the first real stack must check." — RESOLVED (table: "**not tested**"; D9: "The first real stack must look at this", with a remedy)
  - "Give the workflow rules for Helio in D9, not only as a promise in task 4.4 (AC9): how the bottom PR gets its light result, given that its first run is full and is cancelled by the `stacked` run; and in which order Helio's CI change and the config change land, since `ci-full` in `ci.requiredChecks` also applies to every ordinary PR at once." — RESOLVED (D9 event/mode table and "Order:")
- skeptic-design-1.md #2: "**D5 against D12: the fix path contradicts itself.**"
  - "Decide one: the changed member's evaluator runs again before the new offer (then correct D12), or a re-offer inside a stack does not need it (then say what is checked instead, and change the spec and D7)." — RESOLVED (D5 "A fix while in a stack", D7, D12 table, scenario "A fix while the ticket is in a stack")
  - "Say also that `rebuild` reads the latest offers." — RESOLVED (D3)
- skeptic-design-1.md #3: "**D6, D8: a reservation or a new offer made after the build is not seen.**" ... "readiness, and so `merge-stack.sh`, reads each member's latest offer again and refuses when it says `agent_merge=false` or its head is not the recorded member head. Add a scenario for each." — RESOLVED (D6, D8 step 7; scenarios "Reserved after the build", "A fix that was not built in")
- skeptic-design-1.md #4: "**The human-merge path has two dead ends.**"
  - "The readiness check takes the auditor lease. ... Say who releases it" — RESOLVED (D8: lease only with `--audit`, released by the auditor's verdict)
  - "The build refuses any member with `agent_merge=false`. ... Either allow a stack marked as human-only, which readiness reports and `merge-stack.sh` refuses, or say plainly that stacks need agent merging turned on" — RESOLVED (D6 `--human`, kept in `run.start` and every record; scenario "A human's stack")
- skeptic-design-1.md #5: "**The reviews of a stack have no place to work.** ... Specify: the directory, who creates it and how it stays out of the diff and out of `git status`; that it survives `rebuild`, so numbering and `prior-reports.sh` still work; what each reviewer gets per ticket (commit range, archived change directory); and whether `assert-phase.sh setup` is called for a stack run, since it demands `premise-validation.md`. Add a task and a test." — RESOLVED (D15 answers each point; task 2.1; scenario "Numbering after a rebuild")
- skeptic-design-1.md #6: "**A stack that a human merged in part has no way out.** ... Say which command handles it and what results: the landed members get `stack.landed` and can be cleaned up, the others are free for a new stack. Add a scenario." — RESOLVED (D12 "Merged in part by a human", D11; scenario of the same name)
- skeptic-design-2.md #1: "**D9 "Order": adding `ci.stackLowerChecks` to the config breaks every lane that is already running.**"
  - "The full order: CI change on main; `concertino sync` in the main checkout with the new version; no lane left that was set up before that sync (say how to check); only then `ci.stackLowerChecks`." — RESOLVED (the key is now `agentMerge.stackLowerChecks`, which older scripts ignore, shown by my run above, so no lane has to drain; the rest of the order is in D9)
  - "What to do if it was set too early: remove the key again." — RESOLVED (D9 "To back out, remove the keys")
  - "Say the same for any other new key that older rendered scripts read and refuse, or state that there is none (`agentMerge.stacks`)." — RESOLVED (D9 "both new keys are safe while older lanes run"; my run; scenario "Older lanes and the new keys")
- skeptic-design-2.md #2: "**D1, D6: "no script merges" a human's stack is not true for `merge-pr.sh`.**"
  - "The single-ticket merge path refuses a stack run explicitly, before any merge request, whether or not a PR exists." — RESOLVED (D1; task 1.7)
  - "A spec scenario and a test in which the stack's `work` branch *does* have an open, green PR at the reviewed head, for a `human` stack and for one with `agentMerge.stacks` off: refused, no merge request sent (C3)." — RESOLVED (scenario "The single-ticket path is used on a stack"; task 1.7)

### Criterion drift

Unchanged. D1 and D2 give the same reasons as rounds 1 and 2.

### Verdict: CONFIRM

Every earlier request is answered in the artifacts, and the new answers hold against the real scripts. Note 1 is a real fault in one sentence of D4. It is a note because it fails on the safe side (nothing lands), no spec requirement depends on that sentence, and the design leaves the deadline's outcome open. The executor must settle it, and the final gate should check it.

### Non-blocking notes

1. **Settle this during implementation: D4's wait can never end in a repo with default triggers, and concertino is one.** `stack.sh open` "waits, within the deadline, until every PR has a run that knows the stack". By the design's own table (and probe PR 1, workflow `CI`), the bottom PR gets no new run unless the workflow lists `stacked`. In concertino the bottom PR therefore never has such a run, and `open` would time out for every stack, although its first, full result is valid. Suggested:
   - Demand a stack-aware run of the bottom PR only when `agentMerge.stackLowerChecks` is set.
   - At the deadline, `open` ends with a NOTE and success, since the PRs are recorded and linked and readiness judges CI anyway.
   - Add a test in task 2.2 or 5.1 whose bottom PR has only its `opened` run. The PR 1 shape does not find this, because it also has a `stacked` run.
2. `check-pr-mergeable.sh` is not in task 1.7. If a pull request is ever opened on `work`, it could answer `PASS` and a human would be shown it as ready; `--update-base` would also push a merge commit there. The same refusal by id fits (C1 allows it: not an ordinary run).
3. In wait mode `ci-complete` is skipped, and GitHub counts a skipped required job as satisfied. Between `open` and linking, and after an interrupted `open`, a human could merge the bottom PR with no test at all. Agents cannot. Name this in `docs/ticket-stacks.md` beside the other stated remainder.
4. `setup-worktree.sh` writes `run.start` with `|| true`. `build` should confirm that the event with the `stack` field is in the log before it prints `READY`; without it the run is judged as an ordinary one and refuses in a confusing way.
5. The orchestrator's Delivery steps 0 and 0a assume a final gate has run. The `STACK_HOLD` text (task 4.1) must say which of those steps apply to an offer and that 0a is replaced by `assert-phase.sh stack-offer`.
6. Task 1.7 is listed before 1.6; harmless, but the numbers are out of order.
