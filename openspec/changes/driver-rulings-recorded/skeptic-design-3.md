## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Spawn-cwd guard: `READY ambient=<main checkout> branch=feature/driver-rulings-recorded/CON-340`.
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, and both earlier reports through `prior-reports.sh` (`READY count=2`).
- `openspec validate driver-rulings-recorded --type change`: "Change 'driver-rulings-recorded' is valid". The MODIFIED header matches the base requirement in openspec/specs/escalation-resolution-telemetry/spec.md.
- Code read: try_resolve_from, try_resolve, --wait-only, kill/deadline and stale-answer paths of core/scripts/emit-event.sh; store.resolveTarget and writeAnswer; lib/cli/answer.js; gate-verdicts.cjs answersWith; the escalation, split, budget, triage and resume sections of core/roles/orchestrator.md.
- `git grep` for readers of `escalation.answered` and `answer_source` under lib, core, hooks and skills: no decision-making reader is missing from the Decision 5 table (run-end-status.sh only mentions the event in a comment). No role or script calls `answer --channel=self-approved`; tests that do are under test/.
- HEAD 54d4eb280a93c98cc6abc2aa207f09e976fa0c95; only the change directory is untracked. No implementation exists, so nothing was run against one.

### Stated selection criterion
none stated

### Prior change requests

- skeptic-design-1.md #1:

  > **An inline resume of a spawned run still passes the topology check.** Decision 3 and task 3.1 emit `run.topology` only "right after setup and after the address-failure re-entry restores the worktree", and `rule` passes when every such record since the last `run.start` says `spawned`. But core/roles/orchestrator.md:211-214 has any session resume from `workflow-state.md` without re-running setup, and `/concertino-deliver <T> --inline` (adapters/claude-code/command.md:37-48) runs the orchestrator that way in the main session. A run started spawned and continued inline records nothing new, so `rule` accepts it. That breaks the acceptance criterion "In an --inline run ... it is refused". Require the record on every entry into the orchestrator role (fresh, resume from `workflow-state.md`, cold `RESUME` spawn, address-failure), before it can raise anything. Name the resume site in task 3.1, and add the spawned-then-inline case to task 4.1 and the spec scenario. Also say what happens on the Phase 4 fold-in path, which re-creates the worktree (a new `run.start`).

  - record on every entry into the orchestrator role: RESOLVED (design.md Decision 3, "every entry into the orchestrator role", listing setup, resume, cold RESUME, address-failure, fold-in).
  - name the resume site in task 3.1: RESOLVED (task 3.1, "Workflow State").
  - spawned-then-inline case in task 4.1 and the spec: RESOLVED (task 4.1; spec scenario "Spawned run continued inline").
  - fold-in path: RESOLVED (Decision 3 and task 3.1 record again after the re-creation).

- skeptic-design-1.md #2:

  > **A ruling whose event write fails still wakes the waiter and goes unlogged.** Decision 4 writes the answer file first, then records the event, and makes `try_resolve` record nothing but still print the answer for a `source: driver` file. When the event write fails (the design's own exit 3), the waiter returns the ruling and the run goes on with no `escalation.answered` anywhere. The decision is then not logged as the driver's, and check 4 cannot count it, so a second extra round for that gate is accepted. Today the `answer` path does not have this hole, because the waiter records the event itself. Specify that a driver-marked file resolves only once the log holds the matching `answer_source=driver` event for that escalation id (otherwise keep polling), or another mechanism that guarantees the record. State it for `--await`, `--wait-only` and the kill/deadline path, and add a test.

  - a driver-marked file resolves only once the event is logged: RESOLVED (Decision 4, second paragraph's first bullet; a failed write removes the file, second bullet).
  - stated for --await, --wait-only and kill/deadline: RESOLVED (Decision 4, try_resolve bullet).
  - a test: RESOLVED (task 4.3a).

- skeptic-design-1.md #3:

  > **The driver can rule on a reviewer split, which the role treats as a blocker for the owner.** The slow-speed second-skeptic split is raised with exactly `proceed-to-delivery,extend-final-gate,halt` (core/roles/orchestrator.md:1093-1110). That section calls it a `BLOCKER` to the human and says "a human decides whether the second skeptic's concern is real". Under the exact-set match it is indistinguishable from final-gate budget exhaustion, so `rule <id> extend-final-gate` is accepted. The design source assigns blockers to the owner, and the ticket says everything outside the two delegated decisions is refused. Either give the split an option set that matches no driver rule (keeping `proceed-to-delivery`, which the gate check reads; test/scripts/check-gate-verdicts.test.sh D10 pins the current text), or record in the design why a split's loop-back counts as the delegated extra round and why that is within the ticket.

  - split given its own option set: RESOLVED (Decision 1, `proceed-to-delivery,rework-after-split,halt`; spec requirement "A reviewer split is the owner's"; tasks 3.1 and 4.1).

- skeptic-design-2.md #1:

  > **The stale-file replacement can overwrite a live ruling's file, and then an owner's answer.** Decision 4, third bullet: `store.writeAnswer` replaces a driver-marked file whenever the question is open and no driver event is logged. That is also the normal state of a running `rule`, between writing the file and `emit-event.sh` appending the event (a bash and node child, so a real window). `store.writeAnswer` does not look at `rule.lock`. An owner answer from the dashboard or `concertino answer` in that window replaces the file. Then:
  >    - `rule` still logs `answer_source=driver answer=X` and reports success, while the file holds the owner's Y. A waiter sees a file with no driver mark, so it records a second `escalation.answered` (human, Y) and the run goes on with Y. The log says the driver closed the question with X.
  >    - If the event write fails instead, "`rule` ... removes the answer file it created" deletes the owner's answer.
  > 
  >    This contradicts the same decision's "first write wins, so a racing owner answer is never overwritten". Specify how a live `rule` is told apart from a dead one. For example, a file may be replaced only when no live process holds `rule.lock` (the lock records its pid), and the replacer takes the lock while replacing. Say what the owner's writer reports while a live ruling holds it, and make sure a lock left by a killed `rule` does not block the owner, as the bullet already promises. State that `rule` removes the file only while it still holds the lock under which it wrote it. Add the concurrent case to task 4.3a.

  - tell a live rule from a dead one: RESOLVED, no longer needed (Decision 4: no writer ever replaces an existing answer file, so nothing has to decide whether the writer is alive).
  - what the owner's writer reports: RESOLVED (Decision 4, marker-file bullet: records nothing, says a ruling is being written or was never logged, names the file; store.writeAnswer returns it as its own reason).
  - a lock left by a killed rule must not block the owner: RESOLVED. Only rule takes rule.lock; the owner's writers look at the answer file, not the lock. A dead ruling's marker file does block the owner until removed by hand; that is a stated trade-off (Risks, second item), not automatic replacement.
  - rule removes only what it wrote: RESOLVED (Decision 4: the only file rule can ever remove is the one it created in this call, and no other writer can replace it).
  - concurrent case in task 4.3a: RESOLVED (task 4.3a, owner answer between a live ruling's file write and its event).


### Criterion drift
Unchanged: rounds 1 and 2 recorded `none stated`, and none is stated now.

### Verdict: CONFIRM

### Non-blocking notes
- Decision 3 says the topology is recorded before the entry can raise anything, and also "after setup". The pre-setup premise escalation precedes both. Harmless, since its options match no driver rule, but the role text should not claim otherwise.
- A split answered `rework-after-split` does not count in check 4, so a later final-gate budget escalation in the same run can still get the driver's one round. That follows from treating a split as a blocker; docs/driver-rulings.md could say it.
- The executor should update the existing `--channel=self-approved` tests (test/answer.test.js, test/answer-targets.test.js) to the refusal; the emitter's own channel test stays as it is (Decision 6).
