## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` answered READY on `bug/cleanup-returned-auditor-lock/CON-273`; HEAD `6b921362dd819663e391163ecdf2ede9e77a1987`; only the change folder is untracked.
- `verdict-findings.cjs round` answered ROUND 2; `prior-reports.sh` answered `READY count=1` and I read that report in full.
- `git diff c36c33ca 5d6cb32d` on `design.md`, `proposal.md`, `tasks.md`: condition 4, the rejected alternatives, one risk line, Impact, and tasks 2.3 and 3.2 changed.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and the current `phase4-teardown-safety` requirement. The MODIFIED requirement keeps all four of its scenarios.
- Tried condition 4 against inputs, by hand: earlier auditor with `empty` and no id, then a late return after the second start (2 starts, 1 id: refuses); two outstanding starts with one return (refuses); a repeated record of one return (same id: refuses); three starts with the newest running (needs three ids: refuses); started again and returned (2 ids: sets aside).
- `core/roles/orchestrator.md:280-307` and `core/roles/auditor.md:17`: the auditor is spawned fresh and never resumed; a hand-written return uses the id the `Agent` result names.
- All run logs under `.concertino/runs` (read only): none has more distinct finished auditor ids than starts; CON-352's double record shares one id.
- `check-stack-readiness.sh:71` takes a stack's lease under `STACK-<n>`, beside that stack's own log.
- `yield-guard.cjs` acts only on the orchestrator sub-agent, so it does not continue an auditor after its return is recorded.
- `test/scripts/cleanup.test.sh:97` already copies `auditor-lease.sh` into its fixtures, and the helper adds no new file.

### Stated selection criterion
"answers yes only when ALL of these hold; otherwise no (blocks as today)". For the matching rule: "Alternatives rejected: a process-id check (the recorded process ends at once); counting return lines against starts (returns are logged twice); looking only at the newest start (an earlier auditor that ends late would close it)."

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "[behaviour] `design.md` Decisions 3 and 4 (and the spec requirement and tasks 3.2 that repeat them) let cleanup set aside the lock of an auditor that is still running."
  - Rule: RESOLVED. `design.md` Decision 4 now needs at least as many different `agent_id`s among finished auditor returns as there are starts, which refuses the input given in round 1.
  - Rejected-alternative sentence: RESOLVED. It now rejects counting return lines, and looking only at the newest start.
  - Spec requirement and "started again" scenario: RESOLVED. The requirement states the distinct-id count and the scenario covers a repeated record and a late earlier auditor.
  - Task 3.2 cases: RESOLVED. Earlier auditor with no return (and `empty` without id) followed by its late return, and two starts with one return, are listed.
  - Accepted consequence: RESOLVED. First bullet under Risks.

### Criterion drift
Unchanged. The fail-closed criterion is the same; the matching rule under it was tightened and the rejected alternatives extended: refinement.

### Verdict: CONFIRM

### Non-blocking notes
- Task 3.2 could also cover a finished return in the same second as the lock, and a truncated start line with no `agent` field; both are conditions in Decisions 2 and 3.
- A hook-written `outcome=error` also keeps blocking (the design gives its reason for the orchestrator's records). That is the fail-closed direction.
