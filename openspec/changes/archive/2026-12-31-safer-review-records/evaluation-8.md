## Evaluation Report — EVAL_CYCLES=2 (evaluation-8.md)

Reviewed head: 58ad0b4616fbbc0ba0d22c258496689a1b98c853, against base 96fd1542bc8bc6902b52f4897e2b719270ff8a95. Since evaluation-7.md: the review reports and one record correction were committed (ad58e665), and main with CON-308, CON-367 and CON-371 was merged in (58ad0b46).

### Phase 1: Spec Review — PASS
Issues: none.
- Both sides survived. Comparing each side's added and removed lines before and after the merge, only `lib/next/planning.js`, the fixture in `test/ticket-id.test.js` and one line of `changed-files.md` differ.
- `planning.js`: CON-371's handling of a change folder moved into the archive is whole, including the comparison at the old path, and this ticket's rule that an unreadable document gives "cannot tell" applies to moved files too.
- `emit-event.sh` drops a caller's `clean` and `dirty` and then canonicalises ticket ids (CON-308), so the worktree is measured for the canonical id. `stack.sh offer` keeps both the canonicalisation and the checked `git status`.
- On a GitHub project the orchestrator writes `GH-<n>` as the ticket id from Setup on, which is the heading the change folder is recognised by.
- CON-371's changes to `decide.js` add no read of a passing verdict.
- `design.md` now says what the `status` in `lib/next/facts.js` decides and what it does not.
- The `ticket-id` fixture moved to the configured change folder, which this ticket's rule for record findings requires.

### Phase 2: Code Review — PASS
Gate: `run-gate.sh CON-352 test` answered `REUSED test` for commit 58ad0b46. The stored log ends `test runner: 226 of 226 files passed, 0 failed, 0 not run` and `exit status: 0`. No suite was started by this review.

- Run here: `next-run` 25, `next-decide` 69, `next-sweep` 7, `next-safe` 16, `ticket-id` 16, `verdict-clean` 28, `verdict-findings` 23, `stack-verdict-clean` 7 passed, none failed.
- The guard's dry run accepts `changed-files.md`.
- The changed files under `scripts/concertino/` differ from `core/scripts/` only by the header line.

Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS
