## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed `12ebe8049244ecfbd0a1f6889425519336f3af58` against the live base `9f18eba62d95b7cc0d0242109ced50ac814ee603`.
`tasks.md` R4.1-R4.3 and C1-C2 were taken over `design.md`.

### What I verified (with evidence)

- Since round 1 (`git diff <SINCE> <NOW>`): the round-1 fix (orchestrator prompt, spec, proposal, role-text asserts)
  and the merge of CON-238. No file under `lib/next` changed. `squash-branch.sh` is identical to main's.
- Gate `test`: `run-gate.sh` answered from the record (a `gate.reused` event); the log reads `221 of 221 files passed,
  0 failed, 0 not run`, `squash-branch.test.sh: 194 passed`, `exit status: 0`.
- Spot check: the suite ran again here, `221 of 221 files passed`, `SPOT-CHECK PASS test`.
- Round-1 request 1: "A child's return", the `wait` bullet and "Before `done`" tell the orchestrator to record a
  return the hook did not write, for every child. `joinAgents` closes the spawn's slot with it and takes the id from
  it, so a later resume has one; a hook return that also arrives lands on the same slot. The asserts can fail: on a
  `git archive` copy with the "A child's return" paragraph removed, `check-gate-verdicts.test.sh` exits 1 with 218
  passed and 3 failed (D22-D24; D25-D28 stay green, as they guard other text).
- Round-1 request 2: `proposal.md` "After the merge" names who checks, the command, the field, before and after, and
  how each delivery criterion is read. Its figures hold: `concertino report tokens --json` gives the four means
  176 / 549,780 / 23,685,398 / 85,776 over the 17 complete tickets without CON-238 (which has completed since), and
  the baseline file holds 123 tickets, all `unknown`.
- The merge: the list check now sits in "Building and review", before an evaluator step, records the executor run,
  calls no `done` for the answer it set aside and asks `next` again. Delivery points to it. The list check run on this
  branch passes (`READY dry run: guard passed`), and `changed-files.md` matches the diff outside the change folders.
- Added lines of the diff hold no home path.

### Acceptance criteria

- Gaps of CON-331 closed (list step, proven worktree, no reviewer over a dirty tree) and the planning-only-fix gap:
  met (traced in round 1; code unchanged since, tests pass).
- Execution, review and budget prose and the budget fields of `workflow-state.md` gone; constraints stay: met.
- A fresh orchestrator continues at each action: covered by `test/next-run.test.js`, which passed.
- How an in-flight run goes on and what happens when `next` cannot be followed: in the prompt; met.
- A run with cost tracking off can pass an executor step: met (round-1 request 1).
- Five deliveries, ten helio tickets, tokens before and after: open until after the merge, with the measure in
  `proposal.md`.

### Verdict: CONFIRM

### Fix before merge

- `openspec/changes/next-drives-execution-review/design.md`, D6, the bullet "`wait` for an agent": replace "a child
  this session started is its blocking call. For one it did not start, check for its commit or report and, when there,
  record its return (`outcome=finished`)." with "a child this session started is its blocking call. After any child
  returns with a result and no hook recorded it, the orchestrator records `agent.return` itself (`outcome=finished`);
  `next` and `done` need it. For a child it holds no call for, it checks for the commit or report first."

### Non-blocking notes

- A list check that resumes the executor between a sub-agent's question and its answer's hand-back would drop that
  answer from `inputs.answers` (`decide.js`, `owed`). I found no way to reach it: the check passed on the same commit
  before that sub-agent was first started.
