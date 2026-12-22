## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit: 2922107916d7246d03de92991ee4bf975444a28f
Review base: d34927e5bf346c6e6c14060627964a8e05fc1af2
This is the first verdict of the run (evaluation-1.md ended in ESCALATION).

### Phase 1: Spec Review — FAIL

All four acceptance criteria are addressed. AC4 is verified hermetically (two
linked worktrees and a file datastore), as the ticket's run scope asks. Tasks
are done and match the diff. No scope creep found. `.claude/settings.json` is
unchanged. CONSTRAINTS C1 is honored by the diff.

Issues:
- `design.md` does not match the implemented behavior (change request 3).
- The `RESULT` line format documented for the orchestrator is stale (change
  request 2).

### Phase 2: Code Review — FAIL

Gates, run fresh in WORKTREE_PATH under `nice -n 19`:
- `node --test --test-concurrency=2 test/*.test.js test/widgets/*.test.js`:
  4800 pass, 0 fail, 0 skipped.
- All 63 bash suites in `package.json`'s `test` script, one at a time: every
  one exit 0. Includes `fixtures.test.sh` (93 passed), `cleanup.test.sh`
  (196 passed) and `rendered-scripts-drift.test.sh` (20 passed).
- Peak 1-minute load 4.57, lowest available memory 47805 MB (15 s samples).

Mutation check (task 1.3), on plain copies of `core/scripts` in the session
scratchpad. The Edit tool was not available, so each copy of
`fixtures-ledger.cjs` was rewritten with Write. `diff` against the original
showed exactly one changed line in each.

(a) `seen = await exists(ctx, it); // this answer alone decides` ->
`seen = { answer: "absent" };` — `FIXTURES_SRC=<copy> bash
test/scripts/fixtures.test.sh` exit 1, `86 passed, 7 failed`:

    FAIL red arm: a delete that does nothing fails teardown
         expected [1] got [0]
    FAIL red arm: the left id is printed
         expected [REMAINING user u1: still present after delete] in: RESULT fixtures=pass created=1 removed=1 absent=0 remaining=0 exempt=0 modified=0 unrecorded=0
    FAIL red arm: result is fail
    FAIL check fails on a left fixture
    FAIL check names it
    FAIL clean run counts
    FAIL clean run: the row is removed
         still in datastore: user u1

(b) `if (claims.length) {` -> `if (false) {` — exit 1, `84 passed, 9 failed`:

    FAIL two live claims: run 1 fails
         expected [1] got [0]
    FAIL two live claims: the other ticket is named
    FAIL two live claims: run 2 fails
    FAIL two live claims: nothing is deleted
         missing from datastore: user shared
    FAIL release with a reason
    FAIL release is printed by later runs
    FAIL release does not delete
    FAIL a damaged other ledger naming the id fails closed
    FAIL and the row is not deleted

Both guards are proven by the suite. The unmutated suite passes.

Code reading: no correctness or safety defect found in
`fixtures-ledger.cjs`, `fixtures.sh`, the `cleanup.sh` step, the retention
guard or the `devData` validation. Ids reach project commands through the
environment only.

Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. `lib/cli/render.js`, `case 'fixtureLedger'`, the `modified` bullet: it omits
   the `CONCERTINO_ROLE=<your role>` prefix that the `created` bullet has.
   `append()` takes the role from that variable, so an agent following the
   instruction records `unknown` and every `MODIFIED` line reads
   `(unknown: ...)`, which loses who changed a shared row. Change the command to
   `CONCERTINO_ROLE=<your role> scripts/concertino/fixtures.sh record <TICKET_ID> modified <kind> <id> "<what changes>"`
   and re-render any tracked copies.
2. `core/roles/orchestrator.md`, Phase 4 step 1 (about lines 1695-1697): the
   documented `RESULT worktree=... base=<...>` format lacks the trailing
   `fixtures=<none|pass|fail|unchecked|not-attempted>` field that
   `core/scripts/cleanup.sh:110` now prints. Add it, say that `unchecked` with
   exit 0 means no ledger was checked, and re-render.
3. `openspec/changes/run-fixture-ledger/design.md`: add the two implemented
   behaviors it omits. `fixtures.sh` exits 3 for a ticket argument that is not
   a ticket id (decision 3 gives only the pass and fail statuses), and
   `cleanup.sh` then reports `fixtures=unchecked`, as it also does for a render
   with no `fixtures.sh` and no ledger (decision 9).

### Non-blocking Suggestions

- `package.json` `test` script: `fixtures.test.sh &&bash` lacks a space. It
  runs correctly; fix it while editing.
- `docs/config-reference.md`, Limits: say that a row recorded only as
  `modified` that `probe` also returns counts as unrecorded and fails teardown,
  and that `release` refuses it (no live claim), so only `--force-teardown`
  passes `cleanup.sh`. This follows design decision 6 and is fail-closed, but a
  project whose `probe` attributes modified rows to a ticket will hit it.
