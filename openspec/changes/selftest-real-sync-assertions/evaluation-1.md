## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit: 3401b4fe1fe0a5497ddbaa0b3b1fbddc7f988ad8 (base a2d9452713f193148817655bdf67c45700c38ec4, resolved live).

### Phase 1: Spec Review — PASS

- Enumeration and "no real sync" answer: design.md "Current behaviour".
- Real sync into a fresh scratch directory with content and count assertions: `test/scripts/selftest.test.sh`, `test/scripts/lib/selftest-assert.js`; no `--dry-run`.
- Red demonstrated: four committed red cases, each requiring only its own assertion id (below).
- Wired into `npm test` (and so PR CI, Node 16 and 22); CONTRIBUTING.md corrected.
- Scope: no change to `lib/`, `core/`, adapters, settings or the agent guard. CONSTRAINTS is empty.

Can the selftest fail: yes. Conditions: sync exits non-zero; an expected prompt, script or law file is missing or undersized; a `.sh` copy is not executable; `speeds.json` does not parse or differs from the pinned budgets; a pinned project name, ticket id or trailer is absent; the manifest disagrees with disk; fewer than 81 files; an unrendered token; a `{{var:...}}` use that resolves to nothing.

The transcript pair asked for by tasks 3.1/3.2 is not a file in the change directory, so the executor's own report was not checked; the runs below are mine.

### Phase 2: Code Review — PASS

Gates, run by me in the worktree under `nice -n 19`:
- `npm run test:selftest`: exit 0, "5 passed, 0 failed", "rendered 81 files, 17 prompt files and 26 var uses checked". Red cases reported `[token]`, `[empty-var]`, `[size]`, `[pinned]`.
- `npm test` (same chain, with `--test-concurrency=2` added to `node --test`): exit 0; node tests 4770 pass, 0 fail, 0 skipped; every shell suite completed, selftest last.
- Node 22.23.2 locally; Node 16 was not run here (CI covers it).

Code: scratch output is scoped by `tmp-scratch.sh` and removed on exit; HOME is a scratch directory; expectations are pinned or read from the repo's `core/`, not from the input under test. No tracked file changed by the runs (only the pre-existing uncommitted `workflow-state.md` edit). No issues requiring change.

One optional probe of my own (a removed law plus an altered budget) was refused by the agent guard (rule `in-place-edit`, matched a `node -e` script writing a file) before anything ran. It was dropped, not retried. The verdict does not rest on it.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- `.claude/settings.json` and `.codex/hooks.json` are covered only by the manifest and the file count; their content is not asserted (not even that they parse as JSON).
- Script copies are checked for size (at least the source's) and the `.sh` executable bit, not for content.
- Adapters are always read from the repo, so no red case can inject a broken adapter template.
- Confirm the PR body carries the pass/fail transcripts and the can-fail/does-not-cover statement (tasks 3.1, 3.2).
