## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Ticket: `ticket.md` matches the Linear issue CON-242 (same five "Done when" items and two "Must not").
- `openspec validate limit-concurrent-full-runs --type change` says the change is valid. `prior-reports.sh` says `READY count=0`.
- `core/scripts/run-gate.sh` read in full; the tracked copy differs only by the render marker.
- The lock mechanism of D2, probed in a scratch folder: a `perl` flock on fd 9 stays held by the shell after `perl` exits (second taker: exit 1) and is free after the descriptor closes (exit 0).
- `.concertino/locks/` is ignored by git (`git check-ignore`, `.gitignore:4`, and the `/.concertino/*` pattern `init` writes).
- `core/scripts/lib/gate-records.cjs` `plan` and `record` (what is computed before the command and what is stored).
- `lib/cli/render.js` `longCommandRule` and the `gates` block; `docs/config-reference.md` top-level table and `gates` section.
- Recorded `test` gate durations in this repository's run logs (last 25 runs): 683 s to 1243 s.

### Stated selection criterion
"The lock is a kernel lock, so there is no stale rule" (D2 heading), with "on Linux and macOS alike; macOS has no `flock` command, and one code path is what gets tested".

### Verdict: REFUTE

The lock itself is sound. The problems are around the wait.

### Change Requests
1. [behaviour] A waiting run will make its lane give up. D4 says "A tool call that outlasts its own timeout is handled by the roles' existing long-command rule", and that "waiting cannot turn into a failure". The rule (`longCommandRule`, `lib/cli/render.js`) says: "If no exit is reported after 30 minutes in total, report the task id or PID and stop as blocked." The time spent waiting for a slot counts toward those 30 minutes. The suite here takes 11 to 21 minutes (recorded `test` gate results), so at the default limit of 1 a second lane can wait up to about 20 minutes and then run for up to 20, and a third lane passes 30 minutes while still waiting. That lane's executor, evaluator, skeptic or auditor ends its turn as blocked, with its run still queued or running. The design must say how the wait is kept out of that bound (for example: `run-gate.sh` writes one stderr line when it takes the slot, and the rule counts the 30 minutes from that line, not while the last line says it is waiting), and add the task, the spec scenario and the test for the rendered rule. One sentence in the gates block is not enough, because the rule it must override is rendered into all five roles. State there too that a marked gate whose command calls `run-gate.sh` for another marked gate of the same repository waits forever at limit 1.
2. [behaviour] The record can name code the command never ran on. The plan step computes the key and commit before the wait, and `record` uses them: the stored `commit` (and the log header) is the pre-wait one, and `const key = rc === 0 && (stopped || now.key !== before) ? '' : before` keeps the pre-wait key for a failure. Input: slot held; lane starts a marked gate at commit X; commit Y, which breaks a test, lands during the wait; the run fails on Y and is filed as a failure of X's code, after which X "has failed on this code". D4's sentence that the existing key check "also covers a change during the wait" covers only passes. Compute the key and commit after the slot is taken (the reuse lookup can still happen first), correct that sentence, and test it: commit while a run waits, then check that `gate.result.commit` is the new HEAD.
3. [contract] `docs/config-reference.md` is in neither Impact nor tasks. It lists every top-level key and every `gates[]` field, so after this ships `fullRunLimit` and `gates[].fullRun` are missing from it, and the per-project limit cannot be found there. Add a task for the `fullRunLimit` row, the `fullRun` row, and a short statement of which starts are not limited.

### Non-blocking notes
- Coverage table: a git hook that runs the suite during `git commit` or `git push`, and `concertino gates <name>`, also start runs that are not limited. Rows for them would make "what is not covered" plainer.
- D2: say that the lock file is opened without truncating (`9<>` or `>>`), or a waiter empties the holder's information on every attempt.
- D2: say what happens when `run-gate.sh` finds no main checkout (`MAIN` empty). The fail-safe reading is exit 2.
