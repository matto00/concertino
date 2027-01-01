## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` answered READY on `bug/cleanup-returned-auditor-lock/CON-273`; HEAD `6b921362dd819663e391163ecdf2ede9e77a1987`; only the change folder is untracked. `prior-reports.sh` answered `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta.
- `core/scripts/lib/auditor-lease.sh`: the lease records `ts` to the second, is rewritten on re-acquire, and `lease_find_by_worktree` returns the first match, so a remove-and-find-again loop works.
- `core/scripts/cleanup.sh:451-535`: Signal A refuses before any destructive step; the `--force-teardown` branch and Signal B are separate, as the design says.
- `core/scripts/lib/usage.cjs` (`outcomeOf`, `recordReturn`, `subagentTicket`): the hook writes `agent.return role=script` with `agent_id` and `outcome`, attributed by the prompt's ticket assignment unless `CONCERTINO_TICKET` is set.
- `core/roles/orchestrator.md:280-305` and its `wait` section: the orchestrator writes `agent.return outcome=empty` or `error` for a child it gave up on, with `agent_id` only "if known".
- `core/scripts/emit-event.sh`: an over-cap line keeps `kind` and drops `agent`, which matches the design's handling of a marker start line. Lease release is at the auditor `verdict` only.
- Real run logs (CON-330 to CON-369): auditor spawns precede hook returns; CON-352 holds the double record; older runs hold auditor spawns with no return.

### Stated selection criterion
"answers yes only when ALL of these hold; otherwise no (blocks as today)" and "fails closed". The stated reason for the chosen matching rule over alternatives: "Alternatives rejected: a process-id check (the recorded process ends at once); counting starts against returns (returns are logged twice)."

### Verdict: REFUTE

### Change Requests
1. [behaviour] `design.md` Decisions 3 and 4 (and the spec requirement and tasks 3.2 that repeat them) let cleanup set aside the lock of an auditor that is still running. Condition 4 only rejects a return whose `agent_id` an auditor return *before* the last start already carries. An earlier auditor that had no recorded return, or only an id-less one, before the second start passes that test with its own late record. Input, in file order:
   `agent.spawn agent=auditor` (A); `agent.return agent=auditor outcome=empty` with no `agent_id` (the orchestrator gave up waiting), or no return at all; `agent.spawn agent=auditor` (B); B takes the lock; `agent.return role=script agent=auditor agent_id=A outcome=finished` (A ends late).
   All four conditions hold: the ts parses, there are two starts, the finished return follows the last start in a later second, and `agent_id=A` is carried by no earlier return. The lock is removed while B has not returned, which breaks "An auditor that was started again after an earlier one returned still blocks cleanup until it returns too" and "A lock whose auditor has not returned ... still blocks", on a data-deletion path. The same happens when two auditor starts are both outstanding and the first one returns first.
   Required: change the multi-start rule so that every logged auditor start is accounted for, not only the newest. One way that survives the double record: with more than one start, require the number of *distinct* `agent_id`s among finished auditor returns to be at least the number of auditor starts (duplicates share an id, id-less records do not count), in addition to the later-than-the-lock return. Any other rule is fine if it refuses the input above. Update the rejected-alternative sentence (counting distinct ids is not defeated by double records), the spec requirement and its "started again" scenario, and add to task 3.2 both cases: earlier auditor with no return (or `empty` without id) followed by its late finished return after the second start, and two outstanding starts with one return. State the accepted consequence: a log with an earlier auditor start that never got a finished return keeps blocking.

### Non-blocking notes
- `core/roles/orchestrator.md` (around line 1625) says cleanup refuses while the auditor's lease is held; after this change that has an exception. One added clause would keep it accurate. The change's Impact list does not name the file.
- The hook's `outcome=finished` means the sub-agent's turn ended with output. The design relies on that as "returned", which is the ticket's own definition; worth one line under Risks, together with the dependence on the hook attributing the return to the right ticket.
