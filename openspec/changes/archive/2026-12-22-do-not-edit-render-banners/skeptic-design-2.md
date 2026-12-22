## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY ... branch=task/do-not-edit-render-banners/CON-137`. HEAD `16e77d20704c0d2ba7e4fb070def650605b03b51`, equal to `origin/main` locally; only the change dir is untracked.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `workflow-state.md` and round 1's report.
- Round 1 change request 1 (OpenCode plugin): design 3a keeps `PLUGIN_HEADER` byte for byte as line 1, which satisfies `isOwnedPlugin` (`lib/cli/agent-guard.js:221-223`, `startsWith`). Task 1.3 adds the previous-version test. Resolved.
- Change request 2 (workflow-state template): design 3b makes it a documented exception, on the completeness test's list and in the docs. Resolved.
- Change request 3 (pricing-table wording): design 3c and task 1.4 reword the core `_comment` and the docs (`docs/config-reference.md` around line 693) with no new override mechanism. Resolved. `report-cost.sh:191` looks the table up by model id (`table[model]`), so a `_generated` key does not collide.
- Round 1's notes (follow-up-policy.json, conditional outputs in the test config, eject version line, codex role line, file modes) are in design 3d, decision 6 and task 3.1.
- Read `lib/cli/{emit,diff,doctor,eject,upgrade,follow-up}.js` and `test/scripts/rendered-scripts-drift.test.sh`. The write and compare sites match the design's context. `field-answers.js` is loaded by `assert-phase.sh` as a module path, so a leading comment is safe.
- `git grep` over `core/scripts` found no script that reads its own header by line number.
- AC1 and AC5 map to tasks 1.x, 2.1 and 3.2; AC2 to AC4 are re-verified in task 3.3 (`docs/config-reference.md` "Rendered output" already describes both setups).
- No tests were run (design gate). No guard allow/refuse or `.claude/settings.json` change is planned.
- One tool call was refused by the agent guard (rule `env-file-read`): a recursive grep over `scripts/concertino` and `core/scripts`. I used the route the refusal names, `git grep` over tracked files, limited to `core/`, `test/` and `lib/`.

### Verdict: CONFIRM

The three blocking points are settled in the artifacts, and the remaining work has a mechanical acceptance signal (the completeness test, doctor after sync and after a hand edit, the drift test).

### Non-blocking notes
- The committed `scripts/concertino/` copies will carry `v<version>`. If the drift test (task 2.2) compares against the current version, every `package.json` bump turns it red (in PR CI and probably at publish) until this repo is re-rendered. Either re-render in the same commit as a bump and say so where the marker is documented, or have the drift test build the marked form in a way that states this failure clearly. Its current remedy text already says to run `concertino sync`.
- For the same reason, `doctor` in a consuming project will report every copied asset as differing after any upgrade. The existing remedy (run sync) is correct; a mention in the docs is enough.
- Task 2.2: keep one definition of the marked form. The bash drift test should call the JS helper rather than re-implement the placement rules.
