## Context

The lock lives at `<runs>/<TICKET>/locks/auditor.lease`; the run's log is `<runs>/<TICKET>/events.jsonl`. The orchestrator writes `agent.spawn` before the auditor starts (so before the lock is taken). `agent.return` is written by the usage hook (`role=script`, with `agent_id`) and may be written again by the orchestrator. The lock records `ts` to the second; events record `t` in milliseconds.

## Decisions

One helper in `auditor-lease.sh`, given the lock file, answers "has this lock's auditor returned?". It reads only the log beside the lock, and answers yes only when ALL of these hold; otherwise no (blocks as today):

1. The lock's `ts` parses, and the log can be read and every non-blank line parses as a JSON object.
2. The log holds at least one auditor start: `agent.spawn` or `agent.resume` with `agent=auditor`. A start line with no `agent` field at all (a truncated marker) counts as an auditor start.
3. After the LAST start in file order there is an `agent.return` with `agent=auditor`, `outcome=finished`, and `t >= ts + 1s` (a later second than the lock, because `ts` drops the milliseconds).
4. When the log holds more than one auditor start, the finished auditor returns anywhere in the log carry at least as many DIFFERENT `agent_id`s as there are starts. Every start is then accounted for: a second record of the same return shares its id, a record without an id does not count, and an earlier auditor that ends late counts only for itself.

Alternatives rejected: a process-id check (the recorded process ends at once); counting return lines against starts (returns are logged twice); looking only at the newest start (an earlier auditor that ends late would close it).

`outcome=error` or `empty` is not treated as returned: the orchestrator writes `empty` after waiting without a result, which is not proof that the auditor ended. Such a lock blocks as today.

`cleanup.sh` loops over the matching locks: a lock the helper accepts is removed with `rm -f` and reported on stderr; the first lock it does not accept (or cannot remove) refuses exactly as today. The `--force-teardown` branch is untouched. The helper runs `node` inline, so no new file has to be rendered or copied by test fixtures; a missing or failing `node` answers no.

## Risks / Trade-offs

- With more than one start, a log where any auditor never got a finished return with an id keeps blocking, even if the newest one returned: intended, fails closed.
- "Returned" means the log says the auditor's turn ended with output. It depends on the hook naming the right ticket, as the ticket itself does.
- Removing the lock before the process check means a later refusal leaves no lock. That is correct: the auditor has returned.
