## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: 178a543157c62e6bac8d2664b2abd372e0c404b8
Review base (resolved live): d34927e5bf346c6e6c14060627964a8e05fc1af2
No earlier skeptic-final report was opened.

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` answered `READY`.
- Full suite, run by me: `taskset -c 0-2 nice -n 19 npm test`, exit 0. Node step:
  `# tests 4800`, `# pass 4800`, `# fail 0`, `# skipped 0`. The bash chain ran
  to its last entry (`7 passed, 0 failed`). `package.json` adds
  `fixtures.test.sh` to the chain.
- Read in full: `core/scripts/fixtures.sh`, `core/scripts/lib/fixtures-ledger.cjs`,
  `test/scripts/fixtures.test.sh`, and the diffs of `cleanup.sh`, the four role
  files, `lib/cli/render.js`, `lib/config.js`, `lib/ui/retention.js`, the schema,
  the docs and the cleanup and retention tests.
- AC1 (no rows left, or a recorded exemption): roles record by exact id
  (`fixtureLedger` block); teardown deletes and then confirms with `exists`;
  `cleanup.sh` refuses on failure; the orchestrator runs teardown at Delivery and
  on halt or park; `devData.exempt` requires a reason and each exempt item is
  printed. Unrecorded rows are found only by `probe`; the docs say so.
- AC2 (modified rows reported, not reverted): `verify` prints `MODIFIED ... not
  reverted` and never passes those items to `delete`; promoting a modified item
  to created is refused; the orchestrator copies the lines into the closing
  comment or final report.
- AC3 (red arm reachable): the suite's first case uses a `delete` that does
  nothing and asserts exit 1, `REMAINING user u1` and the row still present,
  then the clean run passes. All four red-arm lines were `ok` in my run. I did
  not repeat the source-mutation run recorded in the evaluator's reports.
- AC4 (concurrent run): the suite uses two real linked worktrees and shows
  CON-2's row surviving CON-1's teardown, both runs failing on a shared claim,
  and `release`. `otherClaims` fails closed on an unreadable or damaged ledger.
- Command safety: ids reach project commands through the environment only; the
  suite's `$(touch ...)` id case passed. `envValue` single-quotes the rendered
  commands, so variables in them are not expanded when the config is sourced.
  Inherited `CONCERTINO_DEVDATA_*` values are unset first.
- Scope: the diff touches no `.claude/settings.json`, hook or agent-guard file.
  The drift test for the tracked copies under `scripts/concertino/` passed as
  part of the suite.

No real datastore was contacted. I created no fixtures and no env file of my
own; the existing suites ran in their own temporary directories. No UI.

Resources, point samples during the run: peak 1-minute load 6.02, lowest
available memory 44 GB.

### Verdict: CONFIRM

### Non-blocking notes

- A project with no `devData` block whose agent records a created item now fails
  its Delivery teardown, and cleanup refuses without `--force-teardown`. This is
  deliberate (design decision 8) and documented, but it is worth saying in the
  PR body, since the recording rule is rendered for every project.
- `cleanup.sh` with no `TICKET_ID` and a worktree path ending in `/` derives an
  empty ticket, reports `fixtures=unchecked` and removes the worktree. The
  derivation of `T` predates this change and the outcome is announced on stderr.
  Stripping the trailing slash would close it.
- A second teardown counts earlier removals as `absent` from the ledger without
  asking `exists` again. The first confirmation was real, so this is acceptable.
