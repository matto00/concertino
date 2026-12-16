## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 62eb89ca05083d0e2052ffa8a0678d15aaa7cace. The change directory is uncommitted at that head.

### What I verified (with evidence)

Round 1 change requests:

1. **Permission check skipped on a Claude Code run: resolved.** D3 step 2 skips only on exactly `codex` or `opencode` with `CLAUDECODE` unset, which is the test in `setup-worktree.sh` `detect_harness`. `unknown` and a missing value run the check. The criteria map names a test for each case.
2. **Per-run override loses merging: resolved.** The merge-script rule is also accepted from the main checkout's `.claude/settings.local.json`. Nothing in `lib/` or `core/` mentions that file today, so sync does not touch it. Fix texts are split by case, task 3.1 covers `withAgentMergeFixHint` and `render.js`, both spec requirements have deltas, and there is a before-and-after-sync test.
3. **RACED list names the PR's own commits: resolved.** Reproduced in a scratch repo, with a branch holding a base merge and one raced commit. Squash, `<base>..<landed>^1`: lists only the raced commit. Rebase, `--cherry-pick --right-only`: lists only the raced commit.
4. **A second call after a merge reports "not merged": resolved.** D3 step 3 handles `MERGED` at the audited head, with spec scenarios, a test row and auditor text. The base it derives is right: `merge-base(landed^1, head)` for squash and `merge-base(landed, head)` for rebase both gave the checked base in the scratch repo, raced or not.

Fresh checks:

- `openspec validate merge-gate-base-containment --type change --strict` is valid. All 7 MODIFIED headers match `openspec/specs/agent-merge/spec.md` exactly. No other living spec describes the reconcile that D2 removes.
- Tree equality: with the base unmoved, the squash and rebase trees equal the audited head's tree, including when the branch holds a base merge. With a raced commit they differ.
- Fail-open: every error in D1 is non-zero, condition 2b in `check-merge-readiness.sh` still ties local HEAD to the PR head, the merge is pinned, and no argument or `GH_REPO`/`GH_HOST` value changes the target.
- Permission surface: no deny or ask rule exists in the user settings or in helio, rama, concertino or tessera, so D6 locks none of them out. helio, rama and concertino have agent-merge on and claude-code as a harness, so sync gives them the rule.
- `run.start` records `worktree`, `branch` and `harness` (`RUN_START_ARGS` in `setup-worktree.sh`), so every derived value has a source.
- `core/scripts/lib/*.cjs` reaches consuming repos the way `ci-rollup.cjs` does, and `lib/config.js` already requires that one, so D7 follows a working precedent.
- Stale review (3b) compares only paths the branch touched, so B4 needs no change.
- The `BASE-MOVED` loop is bounded at 3 and then needs a human. Every criterion in ticket.md has a row with a proof.
- Over-building: nothing I would cut. The race report is the largest extra part and R1 requires it.

### Verdict: CONFIRM

### Non-blocking notes

- D4: "follows the base branch's CI on that commit to its end" has no bound and does not say whether Phase 4 waits. Say in the role text that it does not hold up Phase 4, that the wait is bounded like other CI waits, and what to do when the base branch has no CI for that commit.
- D8: "after a tool timeout it runs the same command again" has no count. Count those repeats in the same limit of 3 as exit 3.
- D5: say how `update-again` allows 3 more, for example by setting `BASE_UPDATES` back to 0, so a resumed orchestrator counts the same way.
- D6: `withAgentMergeFixHint` also serves the reason "check-agent-merge-permission.sh not found" in `lib/config.js`. There the script cannot print its own fix, and `concertino sync` is the right advice. Keep it for that one.
- D6: the removal must leave a `permissions` or `permissions.allow` of the wrong type alone. `planClaudeSettings` checks those types only with agent-merge on today.
- The skip for codex and opencode runs is in the design only. One sentence in the `merge-base-containment` spec would keep it from being lost.
- D3 step 1: compare physical paths, so a symlinked checkout is not refused.
- D3: unsetting `GH_REPO` does not fully make `gh` and `origin` the same repo, because in a fork `gh` can default to the parent repo. The cross-repository and head checks make that a refusal, not a wrong merge. Soften the sentence.
- Task 3.3 should also cover `docs/harness-capabilities.md` and `README.md`, which describe the auditor's conditions.
- P1 says only where claude-code is a harness. Add or name a test with agent-merge on and no claude-code.
