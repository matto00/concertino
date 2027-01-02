## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `ticket.md`, proposal, design, tasks and the spec delta read in full. `openspec validate limit-concurrent-full-runs --type change`: valid (exit 0).
- `prior-reports.sh`: `READY count=1`. `verdict-findings.cjs round`: `ROUND 2`.
- `core/scripts/run-gate.sh` and `core/scripts/lib/gate-records.cjs` read in full, checked against D3 and D4. Running `plan` again after the wait rewrites the state file that `record` reads, so the stored key and commit become those of the code the command runs on.
- `longCommandRule` and the `gates` block in `lib/cli/render.js`; `test/long-command-timeouts.test.js`.
- `core/scripts/watchdog.sh` default `FLEET_SEC=900`: a lane waiting in bounded 540 s or 600 s calls stays under it.
- `.concertino/locks/` is ignored by git (`git check-ignore`, `.gitignore:4`).
- No test suite was run; this is a design review.

### Stated selection criterion
"The lock is a kernel lock, so there is no stale rule" (D2 heading), with "on Linux and macOS alike; macOS has no `flock` command, and one code path is what gets tested".

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "A waiting run will make its lane give up. D4 says \"A tool call that outlasts its own timeout is handled by the roles' existing long-command rule\", and that \"waiting cannot turn into a failure\". [...] The design must say how the wait is kept out of that bound [...], and add the task, the spec scenario and the test for the rendered rule. [...] State there too that a marked gate whose command calls `run-gate.sh` for another marked gate of the same repository waits forever at limit 1."
  - wait kept out of the 30 minutes: design D5 counts from the `slot taken` line, which D4 prints.
  - task, scenario and test: tasks 3.3 and 4.2; spec scenario "The wait is not counted against the role's time bound".
  - nested marked gate: D4, last paragraph; task 3.4 documents it.
- skeptic-design-1.md #2: RESOLVED — "The record can name code the command never ran on. [...] Compute the key and commit after the slot is taken (the reuse lookup can still happen first), correct that sentence, and test it: commit while a run waits, then check that `gate.result.commit` is the new HEAD."
  - key and commit after the slot: D4 runs `plan` again after a wait; the old sentence about the existing check covering the wait is gone.
  - test: task 4.1 and spec scenario "Code changes during the wait".
- skeptic-design-1.md #3: RESOLVED — "`docs/config-reference.md` is in neither Impact nor tasks. [...] Add a task for the `fullRunLimit` row, the `fullRun` row, and a short statement of which starts are not limited." (proposal Impact names the file; task 3.4 lists all three.)

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Non-blocking notes
- The three non-blocking notes of round 1 are taken up (append open in D2, no main checkout exits 2 in D4, two added rows in the coverage table).
- D2 and D4: the holder opens its lock descriptor with `9>>`, so writing its ticket, gate, pid and start time needs a separate truncating write of the file after the slot is taken, or the lines of earlier holders pile up. Waiters should then report only the current holder's line.
