## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, and docs/superpowers/specs/2026-12-28-verified-answers-design.md. `prior-reports.sh` answered `READY count=0`.
- Searched tracked files for readers of `escalation.answered` (`git grep`, excluding openspec, docs, test and rendered harness folders). Read gate-verdicts.cjs, the resolve, kill and deadline paths of core/scripts/emit-event.sh, lib/ui/escalations.js, lib/cli/answer.js, the writer in lib/ui/store.js, lib/ask/{register,record,common}.js. I found no decision-making reader missing from the Decision 5 table.
- Read the topology, resume, budget and escalation sections of core/roles/orchestrator.md and adapters/claude-code/command.md.
- Nothing was run against an implementation; there is none yet (HEAD 54d4eb280a93c98cc6abc2aa207f09e976fa0c95, only the change dir is untracked).

### Stated selection criterion
none stated

### Verdict: REFUTE

### Change Requests
1. **An inline resume of a spawned run still passes the topology check.** Decision 3 and task 3.1 emit `run.topology` only "right after setup and after the address-failure re-entry restores the worktree", and `rule` passes when every such record since the last `run.start` says `spawned`. But core/roles/orchestrator.md:211-214 has any session resume from `workflow-state.md` without re-running setup, and `/concertino-deliver <T> --inline` (adapters/claude-code/command.md:37-48) runs the orchestrator that way in the main session. A run started spawned and continued inline records nothing new, so `rule` accepts it. That breaks the acceptance criterion "In an --inline run ... it is refused". Require the record on every entry into the orchestrator role (fresh, resume from `workflow-state.md`, cold `RESUME` spawn, address-failure), before it can raise anything. Name the resume site in task 3.1, and add the spawned-then-inline case to task 4.1 and the spec scenario. Also say what happens on the Phase 4 fold-in path, which re-creates the worktree (a new `run.start`).

2. **A ruling whose event write fails still wakes the waiter and goes unlogged.** Decision 4 writes the answer file first, then records the event, and makes `try_resolve` record nothing but still print the answer for a `source: driver` file. When the event write fails (the design's own exit 3), the waiter returns the ruling and the run goes on with no `escalation.answered` anywhere. The decision is then not logged as the driver's, and check 4 cannot count it, so a second extra round for that gate is accepted. Today the `answer` path does not have this hole, because the waiter records the event itself. Specify that a driver-marked file resolves only once the log holds the matching `answer_source=driver` event for that escalation id (otherwise keep polling), or another mechanism that guarantees the record. State it for `--await`, `--wait-only` and the kill/deadline path, and add a test.

3. **The driver can rule on a reviewer split, which the role treats as a blocker for the owner.** The slow-speed second-skeptic split is raised with exactly `proceed-to-delivery,extend-final-gate,halt` (core/roles/orchestrator.md:1093-1110). That section calls it a `BLOCKER` to the human and says "a human decides whether the second skeptic's concern is real". Under the exact-set match it is indistinguishable from final-gate budget exhaustion, so `rule <id> extend-final-gate` is accepted. The design source assigns blockers to the owner, and the ticket says everything outside the two delegated decisions is refused. Either give the split an option set that matches no driver rule (keeping `proceed-to-delivery`, which the gate check reads; test/scripts/check-gate-verdicts.test.sh D10 pins the current text), or record in the design why a split's loop-back counts as the delegated extra round and why that is within the ticket.

### Non-blocking notes
- Decision 1 "A rule that names a gate-passing option is rejected in code": say it means the `rule` list. The `options` sets of the extra-round rules contain `proceed-to-execution` and `proceed-to-delivery`.
- Check 6 does not say what text or marker shows that a rendered script "knows driver rulings". Name it; the existing `form-hook` marker does not distinguish.
- The orchestrator's resume message and core/roles/orchestrator.md:1057 ("written only by emit-event.sh's own resolution path from an answer file a human wrote") will be wrong once `rule` exists. Cover both in task 3.1.
- Check 4: say whether a multi-part earlier question whose sub-question offers the extend option counts.
- Decision 3 says Codex and OpenCode sequential runs have no record, but the role's root test would make them emit `root`. The outcome is the same.
