## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `18db245284f4f16134ed46d33f6d2c07ed39e9cb` against the live base `b151e2b025c39784ba9595f6276c01778294cb31`.
`tasks.md` R4.1-R4.3 and C1-C2 were taken over `design.md`. The design gate was cleared by the owner:
`concertino verify CON-341-1798741861022-f0f354` exits 0, `status: owner`, "Build it".

### What I verified (with evidence)

- Gate `test`: `run-gate.sh` answered `REUSED`; the log names `npm test`, commit 18db2452, `221 of 221 files passed,
  0 failed, 0 not run`, `exit status: 0`.
- Spot check: the gate ran again here, `221 of 221 files passed`, `SPOT-CHECK PASS test`.
- R4.1-R4.3 tests can fail: on a disposable `git archive` copy, `test/next-decide.test.js` exits 0 unchanged. Removing
  the executor count from the final round key fails test 39; removing `!executorChanged(e)` from `finalVerdicts` fails
  tests 40 and 41; removing the `replaces` splice fails test 43.
- C2: `lib/next/decide.js` answers `halt`, the open question and the unreturned agent (lines 311-332) before the list
  step (line 450).
- Gaps of CON-331: list step (`listDue`, decide.js); `state.worktree` set only after the ownership and branch proofs
  (facts.js); no reviewer over a dirty tree (`run()` in decide.js).
- The execution, review and budget prose and the budget fields of `workflow-state.template.md` are removed (diff);
  `CONSTRAINTS` stays.
- Added lines and commit messages: no home path, user name or secret. The one `HEL-` id in added lines is a moved
  sentence of the base.
- A recorded return is required after an executor run (probe, see change request 1; positive control included).

### Acceptance criteria

- Gaps closed: met. Prompt sections and state budget gone: met. Constraints still delivered: met.
- Fresh orchestrator continues at each action: covered by `test/next-run.test.js`, which passed in the suite.
- Same-session continuation: not met in one configuration (change request 1).
- Five deliveries, ten helio tickets, tokens before and after: after the merge (change request 2 for the plan text).

### Verdict: REFUTE

### Change Requests

1. [behaviour] With cost tracking off, the run stops at the first executor. `core/roles/orchestrator.md`.
   `next` and `done` now need an `agent.return` for every executor run. A successful one is written only by the
   `SubagentStop` usage hook, and `concertino sync` wires that hook only while `costTracking` is on
   (`lib/cli/claude-settings.js:82-90`). `docs/config-reference.md` says a project with `"enabled": false` already
   written out stays off. The prompt tells the orchestrator to record a return only on `error`/`empty` (line 274), or,
   under `wait`, "For one it did not start". For a child it did start it says only that the child "is its own blocking
   call".
   How it fails (probe on `decide`/`done`, no `agent.return` after the executor spawn, code committed, tree clean):
   `done <spawn id>` gives "a return of the executor with a result" missing; `next` answers `wait` for the executor;
   `done <wait id>` gives "an agent.return or a verdict from the executor" missing. The prompt then ends in "still not
   done after you carried it out twice" and raises a blocker, on every executor step. With the return event added,
   `done` is true and `next` spawns the evaluator. This repository has the hook wired, so its own five runs would not
   show the fault; the same happens wherever the hook writes nothing.
   Fix: in "Building and review" say that when the blocking call for a child has returned with a result and `next`
   answers `wait` for that child (or before calling `done`), the orchestrator runs
   `inputs.if_it_returned_unrecorded` (with the agent id it was given). Change the `wait`/`for=agent` bullet so it does
   not limit the recording to children it did not start. Add a role-text assertion that fails without the sentence.

2. [record] The plan does not say how the after-merge criteria are measured.
   `openspec/changes/next-drives-execution-review/proposal.md`. `ticket.md` lists five deliveries, ten helio tickets
   and orchestrator tokens before and after; `proposal.md`, `design.md` and `tasks.md` name no source or method.
   Edit: add to `proposal.md` a section "## After the merge": orchestrator tokens per ticket are the sum of the four
   token counts of the `run.cost` events with `role=orchestrator` in `.concertino/runs/<ticket>/events.jsonl`, "before"
   being the delivered runs started before the project synced this prompt and "after" those started after; the five
   runs here and the ten helio tickets are checked in the same logs for a `run.end status=delivered`, no manual nudge
   and no evaluator pass made stale by order (name who checks, and where the result is recorded on CON-341).

### Non-blocking notes

- `core/roles/orchestrator.md`, "After each review verdict": "increment ... for a skeptic verdict and append one
  `CONSTRAINT_REVIEWS` entry" can be read as appending an entry for an evaluator verdict too, which
  `check-constraints-carryover.sh` would report as a count mismatch. "After each skeptic verdict" removes the doubt.
- `lib/next/replay.js` counts the `AWAY-0` folder as a log (also noted by the evaluator).
