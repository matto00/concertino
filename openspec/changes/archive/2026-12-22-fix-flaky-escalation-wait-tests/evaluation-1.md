## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit: e14ba2ada28a4a1adf7279c708ab84c21cdab4c9 (base fab74ba271119ae53f4ccb463b23cf76b997a7cb)

### Phase 1: Spec Review — PASS
Issues: none.
- Both races fixed at source (D1, D2); test waits are condition-based (D3, D4); deterministic regression tests exist (D5).
- Spec delta matches the behaviour. `scripts/concertino/emit-event.sh` is byte-identical to core.
- C1-C4 honored: no change to permissions, `.claude/settings.json` or the agent guard.
- The "main green on several consecutive runs" criterion can only be shown after merge; not verified here.

### Phase 2: Code Review — PASS
Issues: none.

Gates, run fresh in WORKTREE_PATH under `nice -n 19` (`node --test --test-concurrency=2`, then each bash file of `npm test` in sequence):
- node tests: 4753 pass, 0 fail.
- every bash test file: rc=0 (emit-event 326, loop 75, raise-wait 31, waiter-target 30, kill-window 182, cleanup 177).
- `taskset -c 0`: the six affected bash suites and `answer-targets-old-render.test.js` all rc=0.
- `git status --short` clean afterwards.

Mutation checks on a scratch copy (all failed as they should):
- base `emit-event.sh` with the new tests: 5 failures (immediate answer x3, second boundary x2).
- restore-on-failed-append removed: 2 failures (failed raise).
- move-aside done before the line is built: 3 failures (answer during the build).

Kill-window anchors: the diff only adds swept points (A_WRITE, A_ASIDE, A_RECORD replace A_DISCARD) and adds a recorded-as-discarded assertion.

UI/skipped hooks: no skipped commit hook disclosed or observed.

Resources: peak observed 1-minute load 3.82; lowest available memory 52 GB (sampled before each test file).

### Phase 3: UI Review — N/A
Issues: none.

### Overall: PASS

### Non-blocking Suggestions
- `test/scripts/emit-event.test.sh:936` — the section comment still names `discard_stale_answer()`, which no longer exists.
- `core/scripts/emit-event.sh` `restore_stale_answer` — when `mv -n` declines because a newer `answer.json` exists, the `.answer-stale.$$` file stays in the run directory.
- `--raise-only` has no kill trap, so a kill between the move-aside and the record leaves the old answer set aside and unrecorded (narrow window, comparable to the previous remove-then-record one).
