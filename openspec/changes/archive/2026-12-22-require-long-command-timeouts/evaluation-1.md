## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD `7710cef585e8a37ebd2251adb74e95aed129b9ad` against base `a7be188c08a6a97ff7251879c97ea308e7bcb17f` (resolve-review-base.sh, origin/main).

### Phase 1: Spec Review — PASS
Issues: none.

- AC1: the rule is rendered from one block (`lib/cli/render.js`, `longCommandRule`) into all five role docs; `test/long-command-timeouts.test.js` checks synced consumers for claude-code, codex and opencode.
- AC2: covered only in part, as design.md states. I repeated the narrow demonstration: in a scratch repo, `git commit` with a 135 s pre-commit hook and a call timeout of 600000 returned in-turn (`hook done`, `rc=0 secs=135`). A full Delivery on a slow-hook consumer is not verified and must be reported that way.
- Tasks are marked done and match the diff. No scope creep. No settings, permission or agent-guard change in the diff.
- `openspec validate require-long-command-timeouts --type change`: valid.
- `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none.

Gates (`npm test`, run in chunks, `nice -n 19`, Node test concurrency 2, load and memory checked before each unit):
- Node tests (101 files, four chunks): 2485 + 1003 + 833 + 484 = 4805 pass, 0 fail, 0 skipped.
- Bash suites named in `package.json` (all of them, four batches): every one rc=0.
- Peak 1-minute load seen 10.37 (the runner paused until it dropped); lowest available memory 40 GB.

Test value:
- The new test, run against the base sources, fails 9 of 9. So it detects the missing rule.
- The narrowing of `d.25` in `test/scripts/auditor-render.test.sh` is acceptable. On a synced orchestrator doc, the `awk` filter removes only the `## Long commands` section (heading through the `---` before the next `##`), which is wholly rendered from the one block. Every other section is still searched for `gh pr checks`, so the assertion keeps its purpose (no `gh pr checks` as a way to judge a base commit). The only thing it can no longer see is such text inside that one block. I did not inject a violation into a scratch copy to see `d.25` fail; this rests on the filter diff.

Auditor reconciliation: the merge-result bullets and the no-retry guardrail agree with each other, and the limit of 3 runs is unchanged.

### Phase 3: UI Review — N/A
No UI review is configured, and the change has no UI.

### Overall: PASS

### Non-blocking Suggestions
- `lib/cli/render.js`, sentinel bullet: "call `await-sentinel.sh ... 540` until it prints `READY`" has no stated bound. If the background job is killed before it writes the status, no sentinel appears. Consider adding that the harness reporting the job ended without a sentinel counts as "ended without a result".
- The rule is an instruction, not a mechanism. The PR body should say so, and should say that AC2 stays unverified until the next slow-hook consumer run.
- design.md numbers its decisions 1, 2, 3, 4, 8, 5, 6, 7 (cosmetic).
