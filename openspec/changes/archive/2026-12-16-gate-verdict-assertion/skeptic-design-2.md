## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at c9736a68ab507d23d6bf2b8c45602d949cee06fa plus the uncommitted change directory.

### Round 1 change requests

1. **Resolved.** D7 replaces "no evaluator re-check needed" (`core/roles/orchestrator.md:892`) with the order executor, evaluator PASS, fresh skeptic, which agrees with the guardrail at the end of that file. It adds a check before the squash and the archive. After the archive, the reviewer gets the archived directory, and its report is committed and pushed before the refused call is repeated. That works with the real scripts: `next-report-number.sh` only needs an existing directory, `persist-evidence.sh` files the report under its archived path, the clean-tree check passes after the commit, and the commit lies under the ignored prefix, so the new verdict stays valid. D8 and the spec carry the case.
2. **Resolved.** D1 and the spec find the run by its branch alone. The worktree, compared as a resolved path, only chooses between several matches. The skip applies only when no run names the branch. D8 has both tests asked for.

### What I verified (with evidence)

- `openspec validate gate-verdict-assertion --type change`: valid. I compared the `agent-merge` delta with the current requirement: only condition 3 and its two scenarios changed, no scenario is lost.
- Prefix source: `merge-settings.cjs archive-prefix` reads only `specProvider`. It works with agent merge off, so human-merge repos are not locked out by it.
- Design override reaches the log without a dashboard: answers given in chat are recorded as `escalation.answered` through `concertino answer` (310 of 322 recorded answers in helio). Runs with no attached dashboard can therefore use `proceed-to-execution`.
- Recorded runs with a PR, read only: no run has its design verdict only before its last `run.start`. Six end their design gate in REFUTE (HEL-1743, 1783, 1864, 1963, 2029, CON-192). Four of those have the exact token and would pass that leg. HEL-1783 and CON-192 used other words; naming the tokens in the role text addresses that.
- Skipped-gate paths: only `run.start`, a missing design verdict, a design CONFIRM used as final, an answer for a gate that never ran, verdicts of an earlier run, and a missing log are each refused by D1 to D4 at `assert-phase.sh delivery` and at readiness.
- Fold-in during delivery, a base update before the re-review, two `slow` skeptics and address-failure each have a way through.

### Verdict: CONFIRM

### Non-blocking notes

- The evaluator gate has no override. When the execution budget ends in FAIL and the owner says to go on, a human-merge run can no longer open its PR through the scripts. This is stated in the spec, but it is new on that path. Say it in the orchestrator's "FAIL, cycle = max" text and in the README, so the owner is told what is possible.
- The design gate can also escalate before its budget is spent (the same item survives a round). D4 speaks only of a spent budget. Use the same three options for both.
- The pre-squash call takes five arguments. Write the exact command in the role text, with where the prefix comes from and a base fetched just before.
- `check-pr-mergeable.sh`: run the gate check straight after step 0, before the wait for CI, so a refusal is not hidden behind PENDING. Add exit 4 to the script's header and to step 7 of the role text.
- `assert-phase.sh` uses `git_child` because an inherited `GIT_DIR` can point git at another repo. The new script should do the same.
- `core/workflow-state.template.md`, the circuit-breaker table and `orchestrator.md` line ~797 (lost ports) also describe this behaviour; include them in task 3.1.
