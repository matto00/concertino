## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: 3401b4fe1fe0a5497ddbaa0b3b1fbddc7f988ad8. Base resolved live: a2d9452713f193148817655bdf67c45700c38ec4.

### What I verified (with evidence)

- Diff: `package.json`, `CONTRIBUTING.md`, `test/scripts/selftest.test.sh`, `test/scripts/lib/selftest-assert.js` and change artifacts. No `lib/`, `core/`, adapter, settings or agent-guard change. No UI.
- `nice -n 19 npm run test:selftest`: exit 0, "rendered 81 files, 17 prompt files and 26 var uses checked", "5 passed, 0 failed". The four red cases each report only their own assertion (`token`, `empty-var`, `size`, `pinned`).
- The same script on a clean `git archive HEAD` export: exit 0, same counts, so it does not depend on untracked files.
- AC "enumerate / real sync?": design.md "Current behaviour" matches the removed command (`--dry-run`, exit status only) and `lib/cli/sync.js`.
- Full `npm test`: not re-run by me. I rely on evaluation-1.md (exit 0, 4770 node tests pass). Node 16 not run locally.
- My own probes: one real sync of the clean export into scratch, then `selftest-assert.js` run against damaged copies of that output:

| Damage to the rendered output | Result |
| --- | --- |
| `scripts/concertino/.concertino.env` emptied | **exit 0 (passes)** |
| `.claude/settings.json` and `.codex/hooks.json` both emptied | **exit 0 (passes)** |
| `.claude/agents/concertino-executor.md` with its opening frontmatter lines cut off | **exit 0 (passes)** |
| one law file removed (control) | exit 1: `missing`, `count`, `manifest` |

### Verdict: REFUTE

The ticket exists because a green selftest was not evidence, and it asks for assertions on the actual rendered file contents. proposal.md promises non-emptiness and config-derived values, and the spec delta says the run fails unless the expected files are non-empty and carry those values. The three passing probes are renders that are unusable at runtime (no base branch or ports for the scripts, no hook wiring or permissions, an agent file Claude Code cannot load) and the selftest reports them healthy.

### Change Requests

1. `test/scripts/lib/selftest-assert.js:118` — `.concertino.env` is checked for presence only (the trailing comment "the count check covers the rest" is not true: the count check never looks at content). Assert it is non-empty and carries pinned literal values from the helio example (for example the `CONCERTINO_BASE_BRANCH`, `CONCERTINO_WORKTREE_BASE` and both port-base lines; key names in `lib/cli/render.js` `renderEnv`).
2. Same file — assert that no written file is empty (one loop over `written`), and that `.claude/settings.json` and `.codex/hooks.json` parse as JSON and hold the entries sync is expected to write for this config (at least a non-empty hooks section; take the expected shape from a real render).
3. Same file, `stripFrontmatter` (line 72) — it is a no-op when there is no frontmatter, so a lost or broken header passes. For `.claude/agents/*.md`, require a leading `---` block containing `name: concertino-<role>`; for `.claude/commands/*.md`, require the leading block to exist.

Add one red case (or more) in `test/scripts/selftest.test.sh` for the new assertions if it can be driven through `--core`/`--config`; if it cannot, say so in the report and show the failure once by damaging a scratch render.

### Non-blocking notes

- Script copies are checked for size and the executable bit only, not content.
- Adapters are always read from the repo, so no red case can inject a broken adapter template.
- The pass/fail transcripts and the "can fail on / does not cover" statement (tasks 3.1, 3.2; the ticket's last AC) are not in the change directory. Put them in the PR body.
