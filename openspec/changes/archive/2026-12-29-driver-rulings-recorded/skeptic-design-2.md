## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, workflow-state.md and the whole round-1 report (`prior-reports.sh`: `READY count=1`).
- Read lib/ui/store.js, lib/cli/answer.js, lib/ask/{register,common}.js, lib/ask/policy.json, the try_resolve / kill / deadline code of core/scripts/emit-event.sh, core/scripts/lib/gate-verdicts.cjs, the reducer default case, and the budget, split, fold-in, address-failure and escalation sections of core/roles/orchestrator.md.
- `git grep` for `extend-final-gate`, `writeAnswer(` and `self-approved`. The split's current text is pinned by test/scripts/check-gate-verdicts.test.sh:795 (D10), which the design says will change with it.
- HEAD 54d4eb280a93c98cc6abc2aa207f09e976fa0c95; only the change directory is untracked. Nothing was run against an implementation, as none exists.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "**An inline resume of a spawned run still passes the topology check.** Decision 3 and task 3.1 emit `run.topology` only "right after setup and after the address-failure re-entry restores the worktree", and `rule` passes when every such record since the last `run.start` says `spawned`. But core/roles/orchestrator.md:211-214 has any session resume from `workflow-state.md` without re-running setup, and `/concertino-deliver <T> --inline` (adapters/claude-code/command.md:37-48) runs the orchestrator that way in the main session. A run started spawned and continued inline records nothing new, so `rule` accepts it. That breaks the acceptance criterion "In an --inline run ... it is refused"."
  - "Require the record on every entry into the orchestrator role (fresh, resume from `workflow-state.md`, cold `RESUME` spawn, address-failure), before it can raise anything." — RESOLVED (design.md Decision 3, "every entry into the orchestrator role").
  - "Name the resume site in task 3.1" — RESOLVED (task 3.1 names "Workflow State").
  - "add the spawned-then-inline case to task 4.1 and the spec scenario" — RESOLVED (task 4.1; spec scenario "Spawned run continued inline").
  - "Also say what happens on the Phase 4 fold-in path, which re-creates the worktree (a new `run.start`)." — RESOLVED (Decision 3 and task 3.1 record again after the re-creation).
- skeptic-design-1.md #2: "**A ruling whose event write fails still wakes the waiter and goes unlogged.** Decision 4 writes the answer file first, then records the event, and makes `try_resolve` record nothing but still print the answer for a `source: driver` file. When the event write fails (the design's own exit 3), the waiter returns the ruling and the run goes on with no `escalation.answered` anywhere. The decision is then not logged as the driver's, and check 4 cannot count it, so a second extra round for that gate is accepted. Today the `answer` path does not have this hole, because the waiter records the event itself."
  - "Specify that a driver-marked file resolves only once the log holds the matching `answer_source=driver` event for that escalation id (otherwise keep polling), or another mechanism that guarantees the record." — RESOLVED (Decision 4, first and second bullets). The stale-file rule added with it has its own defect, change request 1 below.
  - "State it for `--await`, `--wait-only` and the kill/deadline path" — RESOLVED (Decision 4).
  - "and add a test." — RESOLVED (task 4.3a).
- skeptic-design-1.md #3: "**The driver can rule on a reviewer split, which the role treats as a blocker for the owner.** The slow-speed second-skeptic split is raised with exactly `proceed-to-delivery,extend-final-gate,halt` (core/roles/orchestrator.md:1093-1110). That section calls it a `BLOCKER` to the human and says "a human decides whether the second skeptic's concern is real". Under the exact-set match it is indistinguishable from final-gate budget exhaustion, so `rule <id> extend-final-gate` is accepted. The design source assigns blockers to the owner, and the ticket says everything outside the two delegated decisions is refused. Either give the split an option set that matches no driver rule (keeping `proceed-to-delivery`, which the gate check reads; test/scripts/check-gate-verdicts.test.sh D10 pins the current text), or record in the design why a split's loop-back counts as the delegated extra round and why that is within the ticket." — RESOLVED (Decision 1: `proceed-to-delivery,rework-after-split,halt` matches no rule; spec requirement "A reviewer split is the owner's"; tasks 3.1 and 4.1).

### Criterion drift
Unchanged: round 1 recorded `none stated`, and none is stated now.

### Verdict: REFUTE

### Change Requests
1. **The stale-file replacement can overwrite a live ruling's file, and then an owner's answer.** Decision 4, third bullet: `store.writeAnswer` replaces a driver-marked file whenever the question is open and no driver event is logged. That is also the normal state of a running `rule`, between writing the file and `emit-event.sh` appending the event (a bash and node child, so a real window). `store.writeAnswer` does not look at `rule.lock`. An owner answer from the dashboard or `concertino answer` in that window replaces the file. Then:
   - `rule` still logs `answer_source=driver answer=X` and reports success, while the file holds the owner's Y. A waiter sees a file with no driver mark, so it records a second `escalation.answered` (human, Y) and the run goes on with Y. The log says the driver closed the question with X.
   - If the event write fails instead, "`rule` ... removes the answer file it created" deletes the owner's answer.

   This contradicts the same decision's "first write wins, so a racing owner answer is never overwritten". Specify how a live `rule` is told apart from a dead one. For example, a file may be replaced only when no live process holds `rule.lock` (the lock records its pid), and the replacer takes the lock while replacing. Say what the owner's writer reports while a live ruling holds it, and make sure a lock left by a killed `rule` does not block the owner, as the bullet already promises. State that `rule` removes the file only while it still holds the lock under which it wrote it. Add the concurrent case to task 4.3a.

### Non-blocking notes
- The role also raises the design gate's three options early, when the same change request survives a round (core/roles/orchestrator.md:765). The extra-round rule matches that too, so the driver can grant a round on a standing disagreement. It is still one extra round, but the docs could say so.
- Decision 4 says the `try_resolve` rule covers the kill/deadline path. With the driver event already logged, `close_unanswered` sees "closed" and exits 1 without calling `try_resolve`, so the waiter does not print the ruling there. The orchestrator then has to read the log; the role text could say so.
