## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `dbedc2dc64bf5c97d4a3392c26466c2dd9857129` against base `08c853d89719703efa3bf27c34e4e07afcb42c60`.

### Phase 1: Spec Review — FAIL
Issues:
- AC5 ("Docs agree with the behaviour") is not met. `docs/config-reference.md:815` says that in setup (a) "a fresh clone needs `concertino sync`". `init` now ignores `concertino.config.json`, so a fresh clone has no config and `sync` fails. Reproduced in a scratch repo (`init`, `git add -A`, commit, clone, `sync` in the clone): exit 1, `error: no config at <clone>/concertino.config.json — run `concertino init` first.` Following that error is also harmful: with no config, a non-interactive `init` writes the generic one and re-renders over the tracked files.
- AC1-AC4 and AC6: addressed. All task items are done, there is no scope creep, and constraints C1-C3 are honoured by the diff.

### Phase 2: Code Review — PASS
Gates (my own run, `WORKTREE_PATH`, `nice -n 19`):
- `node --test --test-concurrency=2` over all 104 files of `test/*.test.js` and `test/widgets/*.test.js`, in three chunks: 4860 tests, 4860 pass, 0 fail.
- All 64 shell suites of `npm test`, in the foreground: every one exit 0. `agent-merge-permission-render.test.sh` took about 17 minutes: it sat in `doctor`'s Playwright check (`npx playwright --version`, `lib/cli/doctor.js:398`, not touched by this diff) and then passed, 34/0. Later suites were run with stdin from `/dev/null`.

Code (`lib/cli/gitignore.js`, `init.js`, `doctor.js`): small, append-only as described, errors handled, no dead code. Tests exercise the new paths with real `git check-ignore` and a real lane setup in scratch repos.

Issues: none.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. `docs/config-reference.md:813-815` (setup (a)): state that a fresh clone has no `concertino.config.json` because `init` ignores it, so `concertino sync` alone fails there. Say what to do: either track the config (delete its line from the block and commit the file, recommended for setup (a)), or copy the config into the clone before `concertino sync`. Do not send the reader to `concertino init` on a clone that lacks the config, since that writes the generic config over the tracked render.
2. Make the same correction in `openspec/changes/init-gitignore-working-state/design.md:39` (Risks), which repeats "a fresh clone needs `concertino sync`".

### Non-blocking Suggestions
- `lib/cli/gitignore.js:76`: an unanchored `roles/` (or `**/roles/`) line in the project's file is not seen by the roles check, so the appended `!/.concertino/roles/` un-ignores `.concertino/roles/`. This is an edge case, but it is more than the "redundant line" that design.md gives as the worst case for unmatched globs.
- `test/init-gitignore.test.js` lane test: it asserts only manifest paths absent from git. Asserting that `scripts/concertino/.concertino.env` and `speeds.json` exist in the worktree would pin the config-derived copies explicitly (both are in the manifest today).
