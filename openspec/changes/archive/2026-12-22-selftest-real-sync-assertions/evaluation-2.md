## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit: b18132456238bdce77b5404f356accc6ab897eb0 (base a2d9452713f193148817655bdf67c45700c38ec4, resolved live). Reviewed delta since cycle 1: 3401b4f..b181324, against skeptic-final-1.md.

### Phase 1: Spec Review — PASS

- CR1 (`.concertino.env` content): met in part, on purpose. The four pinned lines (base branch, worktree base, both port bases) are asserted on `renderEnv()` output for the config under test; the written file is only stat'ed, for existence and a byte size equal to that text. The file is not opened, because the owner's secrets rule forbids reading it. A written file with wrong content of the same size would pass; `verification.md` says so. Accepted.
- CR2 (no empty file; hook files parse and are wired): met.
- CR3 (frontmatter on claude-code agents and commands): met.
- Two new red cases (port base, guard hook) drive the new assertions through `--config`; damage that no input can drive is shown in `verification.md`.
- `verification.md` now carries the pass and fail transcripts and the can-fail / does-not-cover statement (tasks 3.1, 3.2, last AC).
- Scope unchanged: no change to `lib/`, `core/`, adapters, settings or the agent guard. CONSTRAINTS is empty.

### Phase 2: Code Review — PASS

Gates, run by me in the worktree under `nice -n 19`:
- `npm run test:selftest`: exit 0, "7 passed, 0 failed", 81 files, 17 prompt files, 26 var uses. Each red case reported only its own assertion id.
- `npm test` chain (with `--test-concurrency=2` added to `node --test`):
  - First run: exit 1. Node tests 4770 pass, 0 fail; `start-servers.test.sh` had 37 passed, 1 failed ("exit 0 (explicit ticket id, non-ticket basename)"), and the chain stopped there.
  - That suite alone, unchanged: 38 passed, 0 failed.
  - Second full run, unchanged: exit 0, 4770 node tests pass, every shell suite completed, selftest last.
  - The failure is intermittent and in a file and script this change does not touch. Cause not established; the test picks a random port (20000-39999) for its listener, so a collision with another process is one possibility.
- Node 16 was not run here (CI covers it).
- My own probe: a real sync into scratch, `.codex/hooks.json` replaced with `{}`, assertion script exits 1 with `[hooks]`.

Code: the new assertions are small and each has a distinct id. No tracked source file changed by the runs. No issues requiring change.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- `start-servers.test.sh` failed once in the full run; worth a follow-up ticket if it recurs.
- `PINNED_ENV` and `HOOK_FILES` are pinned literals, so a deliberate change to the guard hook command needs this test updated too. That is intended by the design's pinning rule.
- design.md Decision 4 does not list the frontmatter, emptiness and hook assertions; it says "at least", so it is not wrong.
