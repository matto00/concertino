## Context

`run-gate.sh` is the one path the roles use to run a configured gate (executor, evaluator, skeptic, and the auditor's spot check). It runs `bash -c "$COMMAND"` with no wait. Every lane has its own worktree, so anything shared must live under the main checkout's `.concertino/`.

## Goals / Non-Goals

Goals: the "Done when" list in `ticket.md`. Non-goals: limiting hand-started runs or CI, fairness between waiters, a limit across repositories.

## Decisions

### D1. Which runs count, and the setting

`gates[].fullRun: true` marks a gate; top-level `fullRunLimit` (integer, at least 1, default 1) is the number of slots. All marked gates share the slots. Gate names are free-form, so nothing can be guessed from a name. With no marked gate nothing changes. `sync` writes both into `gates.json`, and `run-gate.sh` reads them there. A `fullRunLimit` in `gates.json` that is not a positive integer reads as 1.

Rejected: a limit per gate (a project with two test gates could then run two suites at once); limiting every gate (lint would wait for another lane's tests).

### D2. The lock is a kernel lock, so there is no stale rule

Slot `i` (1 to limit) is the file `<main checkout>/.concertino/locks/full-run.<i>.lock`. `run-gate.sh` opens it on fd 9 for appending (`9>>`, never truncating, so a waiter does not empty the holder's information) and takes `flock(LOCK_EX|LOCK_NB)` on that descriptor through `perl` (on Linux and macOS alike; macOS has no `flock` command, and one code path is what gets tested). The lock belongs to the open file, so the shell keeps it after `perl` exits, and the kernel drops it when the shell ends, however it ends. Lock files are never removed. No process id, age or start time is ever compared, so a live run cannot lose its slot and a reused process id means nothing.

Rejected: the lock file of `lib/ticket-state.sh`. It never clears a lock left by a killed process, and adding that needs a stale rule whose removal step races between two waiters.

### D3. The gate command does not get the descriptor

The command runs with `9>&-`. Otherwise a process a gate leaves behind (a dev server) would hold the slot for good. The other side of this: if `run-gate.sh` alone is killed with SIGKILL, its slot is free while its orphaned command may still run. TERM and INT do not do this: bash waits for the command before it acts on them.

### D4. Order and output

The reuse lookup (`plan`) happens first, so a reused pass never waits. The slot is taken after it and held until the script exits. While all slots are taken the script writes to stderr, at once and then about every 60 seconds, that it is waiting and has not run, and who holds the slots (ticket, gate, pid, start time, which the holder writes into its lock file; information only). It polls every 2 seconds.

A run that had to wait prints one line, `run-gate: slot taken, running now`, and then runs the `plan` step again, so the key and commit that `record` stores are those of the code the command runs on, not of the code at the start of the wait (a pass that appeared for that code meanwhile is reused).

Before the first waiting note the script tries once more after 1 second: a holder that has only just taken its slot has not written its line yet (found by the tests: the note said "unknown").

The wait has no limit in `run-gate.sh`, which has no timeout of its own. A run killed while waiting records nothing, because the INT/TERM trap is set only after the slot is held. `duration_ms` starts after the wait.

If the lock cannot be used (no main checkout found, no `perl`, the directory or file cannot be opened, or `flock` fails for any reason other than "held"), the script exits 2, "nothing run", and never runs the command unlocked.

A marked gate whose command calls `run-gate.sh` for another marked gate of the same repository waits for itself for good at limit 1. This is documented, not detected.

### D5. The wait is outside the roles' 30-minute bound

The rendered long-command rule (`longCommandRule` in `lib/cli/render.js`, in all five roles) stops a role as blocked when a command has reported no exit after 30 minutes. A suite here takes 11 to 21 minutes, so a queued lane could pass that while still waiting. The rule gets one sentence: while a `run-gate.sh` call's output says it is waiting for a slot and has not yet said `slot taken`, that time does not count; the 30 minutes start at the `slot taken` line. The role keeps waiting in bounded calls. A holder that never ends keeps waiters waiting, and they say who it is.

## What is covered

| Start | Limited |
| --- | --- |
| `run-gate.sh` for a marked gate: a run, `--fresh`, `--spot-check` | yes |
| `npm test` (or the suite's command) typed by a person or an agent | no |
| CI (it runs the test command itself) | no |
| A gate that is not marked | no |
| A worktree whose branch still has the old `run-gate.sh` | no |
| Another repository or a second clone on the machine | no (separate slots) |
| A git hook that runs the suite during `git commit` or `git push` | no |
| `concertino gates <name>` | no |

## Risks / Trade-offs

- A hung suite holds its slot until it is stopped; waiters say who holds it.
- Waiters are not served in order of arrival.
- The owner's own config must mark the gate before anything is limited here.

## Migration Plan

Add `"fullRun": true` to the test gate and run `concertino sync`. Removing it restores the old behaviour.
