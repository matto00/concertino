## Skeptic Report — final gate (round 4, skeptic-final-4.md)

Reviewed commit: 7a0e2d49bf436027b475d12197f74692d4193253
Review base (resolved live at the start of the review): 1f28b1735035983ce2e068f944d08afab0376322

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` answered `READY`.
- Merge resolution, `git show --remerge-diff 7a0e2d4`: one conflict, in
  `test/scripts/cleanup.test.sh`. Both appended blocks are kept, with `rm -rf "$BASE"`
  and a separator added to close the CON-157 block. Nothing else was resolved by hand.
- Read `core/scripts/fixtures.sh` and `core/scripts/lib/fixtures-ledger.cjs` in full,
  the diffs of `cleanup.sh`, the four role files, `lib/config.js`, `lib/ui/retention.js`
  and the `fixtureLedger` block in `lib/cli/render.js`, and design.md.
- Tracked copies of `cleanup.sh`, `fixtures.sh`, `lib/fixtures-ledger.cjs` and
  `README.md` differ from `core/scripts/` only by the sync header line.
- `openspec validate run-fixture-ledger --type spec --strict`: valid.
- Gates, my own run on this head, all 66 segments of the `npm test` chain, in the
  foreground under `nice -n 19`:
  - `node --test --test-concurrency=2` over 105 files in groups of 8: 4876 tests,
    4876 pass, 0 fail, 0 cancelled, 0 skipped.
  - Segments 2-66: each exits 0. `cleanup.test.sh` 341/0, `fixtures.test.sh` 94/0,
    `rendered-scripts-drift.test.sh` 42/0, `set-ticket-state.test.sh` 131/0.
- My own probe of the ledger (scratch root, a directory of files as the datastore,
  `fixtures-ledger.cjs` run directly with the commands in the environment):
  - Red arm: a `delete` that does nothing gives `REMAINING user mine`, `fail`, exit 1,
    row still there. `check` also fails and deletes nothing.
  - Clean run: only the created row is removed, `pass`, exit 0. The modified row and
    another run's row survive.
  - Recording a modified id as created is refused (exit 2).
  - A claim shared with another ticket: not deleted, `fail`; after `release`, `pass`,
    row still there.
  - A row returned only by `probe`: `UNRECORDED`, `fail`, not deleted.
  - A broken `exists` and missing commands: both `fail`, nothing deleted.
- Acceptance criteria:
  - AC1: ledger of exact ids, `exists` after `delete`, orchestrator step 0b plus the
    halt/park rule, `cleanup.sh` refusal; exemptions need a reason.
  - AC2: `MODIFIED ... not reverted`; a modified-only item never reaches `delete`.
  - AC3: the red and clean arms above, and in the suite.
  - AC4: the other-run claim guard, probed above with two ledgers; the suite uses two
    real linked worktrees (`fixtures.test.sh`, in my run). No database was contacted.

No UI. No datastore rows created. Resources: load and memory checked before every
segment and node group; highest 1-minute load seen 5.33, lowest available memory 44 GB.

### Verdict: CONFIRM

### Non-blocking notes

- `origin/main` moved during this review: `ea7c6d4` (CON-226, PR #184) is now ahead of
  the base reviewed. `git merge-tree --write-tree HEAD origin/main` exits 0 (no textual
  conflict); it touches the role files, `lib/cli/render.js` and `squash-branch.sh`. I did
  not test the merged tree. This verdict covers 7a0e2d4 only.
- A project with no `devData` whose agent records a created item fails its Delivery
  teardown, and cleanup refuses without `--force-teardown`. Deliberate (design 8); the PR
  body should say so, since the recording rule is rendered everywhere.
- The CON-211 paragraph in the `core/scripts/cleanup.sh` header does not list
  `fixtures.sh` among the files that follow the target repository.
- The modified `workflow-state.md` and the untracked reports in the change dir
  (including this one) still need to be committed.
