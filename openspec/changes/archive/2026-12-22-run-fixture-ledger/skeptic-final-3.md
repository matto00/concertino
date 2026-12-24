## Skeptic Report — final gate (round 2 by the caller's count, skeptic-final-3.md)

Reviewed commit: 4bfc46dbbd1abfdd8a2ce1bc4d84409fabb68154 (merge of origin/main into the branch)
Review base (resolved live, equal to origin/main after a fetch): c852788d1edfe08396edb1754c6551c3efb94e63

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` answered `READY`.
- Merge resolutions, `git show 4bfc46d --remerge-diff`: the three role files keep both
  "Fixtures you create" and "Long commands"; `package.json` keeps both sides' chain
  entries (66 segments, `fixtures.test.sh` and `prior-reports.test.sh` among them);
  `cleanup.test.sh` keeps both blocks and adds two cross-repository cases;
  `fixtures.test.sh` moves to the shared assertion helpers.
- The one new behaviour in the merge, in `cleanup.sh`: `fixtures.sh` is taken from the
  target repository, and the copy beside the script is used only when that directory is
  inside the target. `REPO_ROOT` and `_SCRIPT_DIR_CANON` are both set before this point.
  This is needed for CON-211, because `fixtures.sh` loads the config beside itself.
- Read `core/scripts/fixtures.sh`, `core/scripts/lib/fixtures-ledger.cjs`, the diffs of
  `cleanup.sh`, the four role files, `lib/cli/render.js`, `lib/config.js`,
  `lib/ui/retention.js`, `docs/config-reference.md`, design.md and the spec delta.
  `package.json` `files` includes `core/`, so the `retention.js` require of
  `core/scripts/lib/` ships.
- Rendered copies of `fixtures.sh`, `cleanup.sh`, `lib/fixtures-ledger.cjs` and
  `README.md` differ from `core/scripts/` only by the sync header line.
- `openspec validate run-fixture-ledger --type spec --strict`: valid.
- Gates, my own run on this head, all 66 segments of the `npm test` chain, one segment at
  a time under `nice -n 19`:
  - `node --test --test-concurrency=2`: 4817 tests, 4817 pass, 0 fail, 0 skipped.
  - Segments 2-66: every one exits 0 in its final run. `cleanup.test.sh` 285/0,
    `fixtures.test.sh` 94/0, `rendered-scripts-drift.test.sh` 42/0.
  - Segments 3, 22 and 24 first failed, only on SIGINT cases. Cause: my runner started
    segments with `&` in a non-interactive shell, which ignores SIGINT. Re-run in the
    foreground they pass: 326/0, 31/0, 182/0. This was my harness, not the change.
    `pgrep` showed no `emit-event.sh` process left afterwards.
- Acceptance criteria, traced:
  - AC1: roles record by exact id (`fixtureLedger` block); `teardown` deletes, then
    confirms with `exists`; the orchestrator runs it at Delivery and on halt or park;
    `cleanup.sh` refuses on failure; `devData.exempt` requires a reason.
  - AC2: `modified` items are printed as `not reverted` and never passed to `delete`;
    promoting a modified id to created is refused.
  - AC3: the suite's red arm (a `delete` that does nothing: teardown fails, the id is
    printed, the row is still there) and then the clean run passing were both `ok` in my
    run.
  - AC4: two linked worktrees and a file datastore, as the run scope allows; the other
    run's claim blocks deletion, both fail on a shared claim, `release` resolves it
    (`fixtures.test.sh` output, all `ok`). No database was contacted.

### Not done

- I did not mutate source on a scratch copy and re-run a suite: that run writes the
  config env file in its fixtures, which this spawn's limit excludes for probes. So the
  claim that the two new cross-repository cases fail against the old line rests on
  reading them, not on a run.
- I opened the two earlier skeptic-final reports after being given this change directory;
  my verdict rests on the reading and runs above.

Resources: `uptime`/`free` before each run and samples at least every two minutes during
long segments. Peak sampled 1-minute load 6.24, lowest available memory 44 GB.
No UI. No fixtures or datastore rows created.

### Verdict: CONFIRM

### Non-blocking notes

- A project with no `devData` whose agent records a created item now fails its Delivery
  teardown, and cleanup refuses without `--force-teardown`. Deliberate (design 8) and
  documented; say it in the PR body, since the recording rule is rendered everywhere.
- The CON-211 paragraph in the `cleanup.sh` header does not list `fixtures.sh` among the
  files that follow the target repository.
- `cleanup.sh` with no `TICKET_ID` and a worktree argument ending in `/` can derive an
  empty ticket and report `fixtures=unchecked` (noted in round 2; not re-probed).
- `workflow-state.md` is modified and `evaluation-5.md` untracked in the change dir, as
  is this report; commit them with the next planning commit.
