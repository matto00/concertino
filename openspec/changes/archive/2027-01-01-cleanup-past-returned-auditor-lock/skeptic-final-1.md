## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `ba928007cd3f57b8f78bd3a5e58209d7e0e3a6b2`, base `6b921362dd819663e391163ecdf2ede9e77a1987` (from `resolve-review-base.sh`, exit 0).

### What I verified (with evidence)
- `assert-cwd.sh`: READY on `bug/cleanup-returned-auditor-lock/CON-273`. The ticket read from Linear matches `ticket.md`.
- Read the diff of `cleanup.sh`, `lib/auditor-lease.sh`, `orchestrator.md` and `cleanup.test.sh`. The rendered copies differ from `core/` only by the sync header line (`diff`).
- AC1 (returned auditor no longer blocks; says so and why): `lease_auditor_returned` and the loop in `cleanup.sh`, which prints "set aside auditor lease <path>: the run log records the auditor as returned ...". Covered by the test that writes its events with `emit-event.sh`, return recorded twice.
- AC2 (not returned or unreadable still blocks): no log, unparseable line, non-object line, no start, no return, early return, same-second return, `empty`, `error` are each a test case. A missing or failing `node` answers no.
- AC3 (started again still blocks): cases for spawn and resume, a late duplicate, an earlier auditor ending late, and a truncated start marker.
- Must not: the lease pid is read only for the refusal message; the `--force-teardown` branch and the process probe are not in the diff; no merge script calls the new helper.
- R1, on `git archive` copies in a temporary directory, running `test/scripts/cleanup.test.sh`: HEAD 403 passed, 0 failed; with the base `cleanup.sh` and lease library 394 passed, 9 failed (the "fails today" cases); distinct-id count removed, 16 failed; later-second comparison removed, failures including "return before the lease" and "return in the lease's second".
- Premature returns: over the 164 run logs (read only), no `agent.return agent=auditor` is followed by an auditor-written event before the next auditor start. No line in them fails to parse. This sample holds 12 logs with an auditor return, so it is supporting evidence only.
- Gate `test` through `run-gate.sh`: REUSED for this commit; the stored log ends `227 of 227 files passed, 0 failed`, `exit status: 0`. The spot check then ran it again: `SPOT-CHECK PASS test` (227 of 227, exit status 0).
- UI review: N/A. No servers started, no datastore rows created.

### Verdict: CONFIRM

### Fix before merge
- `openspec/changes/cleanup-past-returned-auditor-lock/proposal.md`, Impact: replace "(the sentence saying cleanup refuses while the lock is held) and its rendered copy." with "(the sentence saying cleanup refuses while the lock is held)." The diff holds no rendered orchestrator file.

### Non-blocking notes
- `core/scripts/cleanup.sh` header (the CON-171 paragraph, "refuses to remove the worktree while ... the auditor's script-owned lease is held") does not mention the new exception. The comment above the loop does.
- `test/scripts/cleanup.test.sh` has no case that only the "return after the last start" position test refuses (the evaluator reports that removing it leaves the suite green). A case: `still_blocks "no return after the last start" "$(start_ev -100)" "$(return_ev 5000 a1)" "$(return_ev 6000 a2)" "$(start_ev 7000)"`.
- A hook-written `outcome=error` keeps blocking, as the approved design says. This is the fail-closed direction; `--force-teardown` remains the way out.
