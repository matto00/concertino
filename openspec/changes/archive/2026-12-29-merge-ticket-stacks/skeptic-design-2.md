## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)

- Read ticket, proposal, design, tasks, both spec deltas, `workflow-state.md` and `skeptic-design-1.md` in full (`prior-reports.sh`: `READY count=1`).
- Read in full: `merge-pr.sh`, `check-gate-verdicts.sh` (from line 60), `lib/gate-verdicts.cjs`, `lib/ci-gate.sh`, `lib/ci-rollup.cjs`, `lib/merge-settings.cjs`, `lib/find-run.sh`, `lib/auditor-lease.sh`, `next-report-number.sh`, `prior-reports.sh`, `persist-evidence.sh`. Read in part: `check-merge-readiness.sh`, `assert-phase.sh`, `cleanup.sh`, `setup-worktree.sh`, `emit-event.sh`, `check-agent-merge-permission.sh`, `lib/pr-reconcile.sh`, the orchestrator role (Workflow State, Delivery, Phase 4), the auditor role (conditions, merging).
- `stack.*` event kinds: `emit-event.sh` has checks for `verdict`, `ticket.filed` and roles, and I saw none that refuses a new kind.
- D15 holds by reading: `persist-evidence.sh` accepts a source in the main checkout's `.concertino/runs/STACK-n/review/` and copies it below that run's `evidence/`, which `reportProblem` accepts.
- Probe repository, GET only. The job logs confirm that the payload has `stack.position` and `stack.size`, correct for every member (runs 52170643214, 52170641980, 52170641983: positions 1, 2, 3 of 3). `github.base_ref` is `main` for upper PRs, so Helio's `branches: [main]` filter does not hide them. In each cancelled/newer pair I looked at (PR 1 `CIS`, PR 6 `CI` and `CIS`), the newer run id is the one that succeeded.
- Helio: `ci.yml`, the `main` ruleset (`ci-complete` required, not strict, no bypass), repo merge settings.
- Change request 1, run by me with Helio's rendered `lib/ci-rollup.cjs` and two scratch configs, same green input:
  - `requiredChecks: [ci-complete, ci-full]` only (control): `PASS`.
  - the same plus `stackLowerChecks: [ci-complete]`: `FAIL "invalid ci block ... ci.stackLowerChecks is not a known setting (known: requiredChecks, hasChecks)"`.
  - `git worktree list` in Helio shows 7 live lane worktrees now.
- Change request 2, by reading: `merge-pr.sh` contains no `agent_merge`, `AGENT_MERGE` or `human` (grep count 0). It takes the branch from the run's last `run.start`, looks up the PR for it, and relies on `check-merge-readiness.sh`, which relies on `check-gate-verdicts.sh`.

### Stated selection criterion

"Its id has the shape of a ticket id, so the event log, evidence, lease, worktree, ports, dashboard and cleanup work without a second version." and "Chosen over "the top member carries the others": that member could be the one that must leave, and its log would mix two scopes." (D1)
"That gives one commit per ticket, no rewrite of a ticket's branch and no force-push. Merging each member into the next one's branch would also work on GitHub, but then a ticket could not leave: its code would stay in the branches above." (D2)

### Prior change requests

- skeptic-design-1.md #1: "**D9, task 1.2: linking a stack leaves cancelled or failed runs on the same commit, and the judge refuses those for good.**"
  - "Say how a superseded run is judged for a stack's PRs. ... The single-ticket path stays as it is (C1)." — RESOLVED (D9 "Superseded runs, for stacks only": by run id, per workflow, head and event; newest counts whatever its state; unreadable runs refuse; spec scenarios "A superseded run" and "The newest run is worse")
  - "Add this row to the findings table, and tests with the PR 1 and PR 12 shapes and with a cancelled run whose summary check is `failure`." — RESOLVED (table row "Do earlier runs stay on the commit?"; task 5.2)
  - "State whether GitHub's own required-check rule accepts such a commit, or list it as untested and as something the first real stack must check." — RESOLVED (listed as "**not tested**"; the first-stack steps are task 4.4; see note 1)
  - "Give the workflow rules for Helio in D9 ... and in which order Helio's CI change and the config change land" — RESOLVED (event/mode table and "Order:" in D9). The order given has a new fault: change request 1 below.
- skeptic-design-1.md #2: "**D5 against D12: the fix path contradicts itself.** ... Decide one ... Say also that `rebuild` reads the latest offers." — RESOLVED (D5 "A fix while in a stack", D7, D12 table, D3 "`rebuild` reads the members' latest offers", spec scenario "A fix while the ticket is in a stack"). Checked: the stack's own evaluator and skeptic go STALE on the changed files, and a new `build` wants a current evaluator PASS.
- skeptic-design-1.md #3: "**D6, D8: a reservation or a new offer made after the build is not seen.** ... Add a scenario for each." — RESOLVED (D6, D8 step 7; scenarios "Reserved after the build" and "A fix that was not built in")
- skeptic-design-1.md #4: "**The human-merge path has two dead ends.**"
  - "The readiness check takes the auditor lease. ... Say who releases it" — RESOLVED (D8: only with `--audit`)
  - "The build refuses any member with `agent_merge=false`. ..." — RESOLVED (D6 `--human`, scenario "A human's stack"). What enforces it is incomplete: change request 2 below.
- skeptic-design-1.md #5: "**The reviews of a stack have no place to work.** ... Add a task and a test." — RESOLVED (D15, task 2.1, spec requirement "The reviews of a stack have a place outside every branch")
- skeptic-design-1.md #6: "**A stack that a human merged in part has no way out.** ... Add a scenario." — RESOLVED (D12 "Merged in part by a human", scenario of the same name)

### Criterion drift

Unchanged. D1 and D2 give the same reasons as round 1.

### Verdict: REFUTE

All of round 1 is answered and the core holds. I found no way through `merge-stack.sh` to land something unreviewed, untested, reserved or partial. Two things remain. Both are small, and the tests as listed would not find either.

### Change Requests

1. **D9 "Order": adding `ci.stackLowerChecks` to the config breaks every lane that is already running.** The CI judge reads the *main checkout's* config, but each lane runs the scripts copied at its setup. Those older scripts refuse an unknown `ci` key, so `check-pr-mergeable.sh` and `check-merge-readiness.sh` fail in every older lane, for ordinary single tickets too (shown above). Setting the lane up again is no way out: it writes a new `run.start`, and all its gate verdicts stop counting. D9's order mentions only the CI change and then the config. Required, in D9 and in `docs/ticket-stacks.md` (task 4.4):
   - The full order: CI change on main; `concertino sync` in the main checkout with the new version; no lane left that was set up before that sync (say how to check); only then `ci.stackLowerChecks`.
   - What to do if it was set too early: remove the key again.
   - Say the same for any other new key that older rendered scripts read and refuse, or state that there is none (`agentMerge.stacks`).

2. **D1, D6: "no script merges" a human's stack is not true for `merge-pr.sh`.** D1 says it refuses a stack run "by itself, because the run's branch has no PR". That is an absence, not a refusal. The normal Delivery habit (push the run's branch, `gh pr create`) on `stack/STACK-<n>/work` gives it a PR. After D7 the gate check passes a stack run, so readiness can pass, and `merge-pr.sh` lands all tickets as one commit. It knows neither `human=true`, nor a member's `agent_merge=false`, nor `agentMerge.stacks: false`. It needs only the ordinary permission, which Helio and concertino have on today. The planned test ("no PR, so refused") would pass with this open. Before this change a `STACK-<n>` run would have failed for its missing design verdict, so the hole is opened here. Required:
   - The single-ticket merge path refuses a stack run explicitly, before any merge request, whether or not a PR exists. For example `check-merge-readiness.sh` or `merge-pr.sh` refuses an id matching `^STACK-[0-9]+$`. This is not an ordinary run, so C1 allows it; adjust C1's or D1's wording if needed.
   - A spec scenario and a test in which the stack's `work` branch *does* have an open, green PR at the reviewed head, for a `human` stack and for one with `agentMerge.stacks` off: refused, no merge request sent (C3).

### Non-blocking notes

1. D9 says the `stacked` run "seldom has anything to cancel". For upper PRs the probe shows otherwise when linking follows creation at once: PR 6 got two runs per workflow in the same second, and the surviving one is the `opened` event, already carrying the stack. On Helio the top would then normally hold a cancelled run with `ci-complete` = `failure`, exactly the case GitHub's own rule is untested for. In the probe's first stack, linked about 48 s after PR 1 was opened, PRs 2 and 3 got one run each. So a short wait between creating and linking may avoid it. Worth trying in the probe, and worth a sentence on what to do if GitHub refuses.
2. Just after `open`, the bottom PR has only the wait-mode run, whose `ci-complete` is SKIPPED. `judge` fails a skipped required check at once and does not wait. Let `open` wait until the `stacked` runs are registered, or treat it as "not yet" for stacks.
3. `merge-stack.sh` called again after an exit 3: read the merged state before the base check, and once more when the base check gives 6. Otherwise the stack's own landing reads as BASE-MOVED. `merge-pr.sh` already handles this case.
4. Say in the role text how many BASE-MOVED rebuilds a stack gets before it escalates (single runs: 3), and that members wait without being taken for stalled lanes.
5. Say where `human=true` is stored, and that `rebuild` keeps it.
