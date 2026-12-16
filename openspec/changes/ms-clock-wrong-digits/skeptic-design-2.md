## Skeptic Report: design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 1bf85896579eb0cbd8fa04e7eaf4173f6fd01625 plus the uncommitted change directory.

### What I verified (with evidence)

- **Round 1, request 1: resolved.**
  - The failed logs of main runs 47035115043, 47287347483, 49677096975 and 49706688500 each end in the `start-servers.sh` suite with `37 passed, 1 failed`, as the corrected Root cause says.
  - The `start-servers.sh` red case is now in design Testing, task 1.1, the gate-telemetry spec and the task 3.2 mutations, with the same numbers in each.
- **Round 1, request 2: resolved.**
  - D1 and Risks now describe `emit-event.sh` correctly. A copy on its own, with no `lib/`, writes a valid line and exits 0 today (run).
  - Task 2.5 lists the fixtures by name. My own search of `test/` found one unlisted copy; see the notes.
  - The missing-helper behaviour is decided in D1, specified in the spec, and covered by a test and a mutation.
- **The red and green cases work as designed.** In a scratch clone, with a uutils stub (.095123456, then .120000000) and `BASH_ENV` unsetting `EPOCHREALTIME`:
  - `start-servers.sh` gives `duration_ms` -831 before and 25 after a D2 prototype. This run took the ownership-failure path of an already healthy server, not the passing reuse path, because the probe's listener ran outside the worktree. Both paths use the same two clock calls.
  - `assert-phase.sh setup` gives -831 before and 25 after.
- **The fallback works.** The prototype `emit-event.sh` with no `lib/` wrote valid JSON with a whole-second `t` and exited 0.
- **D1 premise.** `assert-phase.sh`, `start-servers.sh` and `cleanup.sh` all source `lib/` under `set -e`; `emit-event.sh` has no `-e`.
- **Clock inventory.** A grep for `%N` forms finds no site missing from D4 and the tasks.
- **Consistency.** Proposal, design, tasks and specs agree. Every acceptance criterion that can be met before merge has a task. `openspec validate ms-clock-wrong-digits --type change`: valid.

I did not run the full test suite.

### Verdict: CONFIRM

### Non-blocking notes

- `escalation-loop.test.sh` line 253 also copies `emit-event.sh` by hand, into a `mktemp` file with no `lib/`. It will use the whole-second fallback. That is harmless, but task 2.5 should list it or say it is left alone.
- D2 step 4 (node fails as well, so whole seconds times 1000) has no scenario or mutation. One case in `now-ms.test.sh` would cover it, and it is the step that fixes the `cleanup.sh` printing 0.
- In the `start-servers.sh` red case the listener must run inside the worktree, or the script takes the ownership-failure path. Assert `status` pass as well as the duration.
- `cleanup.sh` 659 and 695 still use a local variable called `now_ms`. It works, but is confusing next to the shared function.
