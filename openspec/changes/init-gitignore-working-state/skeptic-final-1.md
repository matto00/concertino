## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `d006e91775c22a0baab16fd8e2ae09e200e05853` against live base `08c853d89719703efa3bf27c34e4e07afcb42c60` (`resolve-review-base.sh`, exit 0).

### What I verified (with evidence)
- Read the full diff of `lib/`, `docs/` and `test/`, plus ticket.md, design.md, the spec delta, evaluation-2.md and skeptic-design-2.md.
- `nice -n 19 node --test --test-concurrency=2 test/init-gitignore.test.js`: 19 tests, 19 pass, 0 fail.
- `bash test/scripts/rendered-copy.test.sh`: 37 passed, 0 failed, rc=0.
- The new tests can fail: in a scratch copy of HEAD with the `ignoreWorkingState(out)` call in `init.js` and the `checkWorkingStateIgnored` call in `doctor.js` removed, 7 of 19 fail (1, 2, 14, 15, 16, 17, 19).
- My own scratch repo with all three harnesses and the agent guard on: `init` appended the block. `git check-ignore --stdin` over the 92 manifest paths matched only the four `.concertino/laws/*.md` files, the workflow-state template, `.concertino.env`, `.instrumentation-manifest.json` and `speeds.json`. No script, agent, command, hook or plugin file is ignored. `doctor` then reported the working state as ignored.
- Ignoring the config could leave worktrees without it. I searched tracked scripts and roles for `concertino.config.json`: the readers I saw (`check-pr-mergeable.sh`, `check-merge-readiness.sh`, `merge-pr.sh`, `ci-rollup.cjs`, the orchestrator's `ci.requiredChecks`) name the main checkout or its root variable. I did not trace every `GV_ROOT` assignment.

Acceptance criteria:
1. Marked block, file created if absent: `lib/cli/gitignore.js` `ensureGitignore`, called in `cmdInit` before rendering. Test 1 and my probe.
2. Idempotent, append-only, no duplicates: `missingLines` and `appendFileSync`; tests 2 to 13.
3. No rendered script, agent or command ignored; lanes set up: my manifest probe and test 19.
4. Doctor warning: `exposedWorkingState` / `checkWorkingStateIgnored`; tests 16 to 18.
5. Docs: `config-reference.md` "Rendered output" and `adapting-to-your-project.md` describe the block, the setup (a) consequence and the fresh-clone step.
6. Scratch repos only: tests use `mkTmpDir` with an isolated HOME and git config.

No UI is configured. Debugging law: the defect is a missing feature, and the tests fail without the fix.

### Verdict: CONFIRM

### Non-blocking notes
- `docs/adapting-to-your-project.md:36-37` still says the config is "not tracked in git", while setup (a) in `config-reference.md` recommends tracking it. "By default" would remove the tension.
- `.concertino/laws/` and the workflow-state template are renders that `init` now ignores by default. This is inside AC3's wording (scripts, agents, commands) and documented, but a setup (a) user who wants the laws tracked has to edit the block by hand. Worth a line in the PR body.
- `evaluation-2.md` is untracked in the worktree and needs to be committed with the change.
