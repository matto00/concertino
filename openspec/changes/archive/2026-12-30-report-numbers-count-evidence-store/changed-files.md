- `core/scripts/next-report-number.sh` — count the live and archived change folders and every run's evidence store; fail on a folder that cannot be judged; header updated
- `core/scripts/README.md` — the script's row
- `scripts/concertino/next-report-number.sh` — rendered copy
- `scripts/concertino/README.md` — rendered copy
- `test/scripts/next-report-number.test.sh` — new cases for the evidence store, archived folders and the failure cases

Root cause: in the script layer, `next-report-number.sh` scanned only the change directory, so reports that had been moved to the evidence store or archived were not seen.

Probe: the new cases run against the unchanged script (`node test/run.js test/scripts/next-report-number.test.sh`).

Probe output (excerpt, before the fix):

```
  FAIL evidence N=3, empty worktree: 4
  FAIL persisted and removed report 1: 2
  FAIL archived in the worktree: 2
  27 passed, 66 failed
```

After the fix: `93 passed, 0 failed`.
