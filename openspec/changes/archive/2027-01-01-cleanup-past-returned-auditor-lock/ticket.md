# CON-273: Cleanup is not blocked by the lock of a merge auditor that has already returned

## Description

Cleanup after a merge goes through when the merge auditor has returned without releasing its lock.

**Why:** The auditor's lock is released only by its verdict event. When that event is missing or refused, `cleanup.sh --phase4` refuses every time, and the orchestrator has to check by hand and use `--force-teardown`.

## Done when

* A lock whose auditor is recorded in the run's log as returned, after the lock was taken, no longer blocks cleanup. Cleanup says that it set the lock aside, and why. (fails today)
* A lock whose auditor has not returned, or whose state cannot be read from the log, still blocks cleanup as it does today.
* An auditor that was started again after an earlier one returned still blocks cleanup until it returns too.

## Must not

* Treat a dead process id as a sign that the auditor is done. The id is that of the script that took the lock, which ends at once while the auditor works on.
* Change `--force-teardown`, or the check for live processes in the worktree.
* Change when a merge is allowed.

## Surfaces

data deletion

## Agent notes (not binding)

The log has `agent.spawn` and `agent.return` events (CON-361). Files: `core/scripts/cleanup.sh`, `core/scripts/lib/auditor-lease.sh`. A missing auditor verdict in the log is not part of this ticket.
