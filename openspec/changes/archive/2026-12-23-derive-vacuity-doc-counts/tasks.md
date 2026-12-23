## 1. Check

- [x] 1.1 Write the figures script (check by default, `--write` regenerates) and `test/verification-vacuity-figures.test.js`
- [x] 1.2 Every mutation case asserts its specific diagnostic, with the unmutated copy as control

## 2. Document

- [x] 2.1 Classify every section B and section E entry in place, preserving the recorded reasons
- [x] 2.2 Replace hand-typed figures and id lists with generated blocks; fix the #7 family omission, the untrue ordinal/control claims and the stale ledger path (design decisions 6-8)
- [x] 2.3 Verify the previous figures against the entries and the reproducible section F figures at their commit; record the evidence

## 3. Verify

- [x] 3.1 Mutation cases red, add-instance case green after regeneration
- [x] 3.2 Declared gates and `openspec validate derive-vacuity-doc-counts --type change`

## Standing Constraints

- [C1] Run tests under `nice -n 19` with at most 2 parallel workers (`node --test --test-concurrency=2`); check `uptime` and `free -g` first and at least every 3 minutes; pause while 1-minute load is above 10 or available memory under 8 GB. Shell suites in the foreground, in chunks.
- [C2] Edit files only through the Write/Edit tools (no sed -i, heredoc, python or git apply rewrites). The figures script's `--write` is exercised on temporary copies only; apply the real document's changes with Edit.
- [C3] Never kill a process (including via `timeout`), never look up parents or children; if something stalls, report PIDs.
- [C4] Never read, search, print or name in a command any env file or `.claude/settings.local.json`; never dump the environment; prefer `git grep`.
- [C5] Work only in this worktree; never touch helio, tessera.service, the CON-157 worktree, or Linear. A refused call is parked and reported, not rephrased or delegated.
