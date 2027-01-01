## 1. Helper

- [x] 1.1 Add the "has this lock's auditor returned?" function to `core/scripts/lib/auditor-lease.sh` per design.md (prints the reason on yes)

## 2. Cleanup

- [x] 2.1 In `core/scripts/cleanup.sh`, set aside (remove and report) every matching lock the helper accepts; refuse as today on the first it does not
- [x] 2.2 Update the rendered copies under `scripts/concertino/`
- [x] 2.3 In `core/roles/orchestrator.md`, add only one clause to the CON-171 paragraph of Phase 4: a lock whose auditor the log records as returned is set aside (CON-343 edits this file; touch nothing else)

## 3. Tests

- [x] 3.1 `test/scripts/cleanup.test.sh`: returned after the lock (and logged twice) tears down, says why, and removes the lock
- [x] 3.2 Still refuses: no log; unparseable line; no start; no return; return before the lock; `outcome=empty`; started again with no new return; started again with only a late duplicate of the earlier return; earlier auditor with no return (and with `empty` without id) followed by its late finished return after the second start; two starts outstanding with one return
- [x] 3.3 Started again and returned with a new agent id tears down; two locks on one worktree, one not returned, refuses
