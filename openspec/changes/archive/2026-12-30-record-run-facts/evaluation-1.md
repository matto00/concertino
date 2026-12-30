## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD 539cb3d04c21b377e3c2914823cbbde6f53e7e4c against live origin/main (415cda0997b36feee9afff458fd2e851392b1cb8).

### Phase 1: Spec Review — FAIL

Issues:
- AC6 and the spec scenario "Forgotten return" are not met when `cleanup.sh` runs from the worktree's own copy: the check is skipped without a word (change request 1).
- The orchestrator prompt asks for `reason=` on fewer events than D1, D4 and the spec require (change request 2).

Checked and held:
- AC1 and AC2 are narrowed: a spawn's id comes from joining it to its return, and ids and returns need Claude Code with usage recording on. design.md D2 and Risks say so, and the design gate confirmed it. The PR description should state it.
- AC3: `lib/cli/answer.js` records `sub_answers` only when every part is in, so a partial answer does not raise a false gap.
- AC4 and AC5: instructions are present; all 475 saved logs went through the check and the dashboard fold with 0 errors (read only).
- No gate, budget or order change found. No new hook entry.
- Prompt: `core/roles/orchestrator.md` went from 22572 to 22278 words. The removed text restates "Harness resume model" or the `agent.spawn` list; I found no rule removed. I did not verify the rendered word count, which should be in the PR.
- The `cleanup.sh` merge conflict kept both sides: CON-274's `WT_OK` refusal first, then the run-facts block, then `run.end`.
- The "31 of 40" sentence is replaced and the recording-first line added.
- CONSTRAINTS is empty.

### Phase 2: Code Review — FAIL

Gate: `run-gate.sh CON-361 'test'` answered REUSED for commit 539cb3d; its log ends with "203 of 203 files passed, 0 failed, 0 not run" and "exit status: 0".

Checked and held:
- `recordReturn` (core/scripts/lib/usage.cjs) passes the child only PATH, HOME, CONCERTINO_PROJECT and CLAUDE_CODE_SESSION_ID, with stdio ignored. The last two reach the event only as the `project` and `session` fields every event already carries. No transcript text is written (a test asserts this).
- The scripts/concertino copies differ from core only by the render header.

Issues:
- The new `cleanup.sh` block has no test at the `cleanup.sh` level, which is how the defect below passed the suite.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. `core/scripts/cleanup.sh`, the CON-361 block before `run.end`: `[ -f "${SCRIPT_DIR}/lib/run-facts.cjs" ]` looks beside the running script and runs after the worktree has been removed. When the script is the worktree's own copy, the file is gone and nothing is reported. Reproduced in a scratch repository with one `agent.spawn` event that has no gate and no return:
   - main checkout's copy: exit 0, 2 `RUN-FACT` lines, 1 `gate.warning gate=run-facts`;
   - worktree's copy: exit 0, 0 `RUN-FACT` lines, 0 `gate.warning`, `run.end` written.
   Resolve the file the way the script already resolves the programs it runs (the CON-211 `_helper` rule: the target's `scripts/concertino/` first, else beside this script; `_helper` tests `-x`, so use a `-f` test for the `.cjs`), or compute the lines before the removal. Add a `test/scripts` case that runs `cleanup.sh --phase4` with a log missing a fact, from the worktree's copy as well as the main one, asserting the `RUN-FACT missing:` line, exit 0 and `run.end`. Re-render `scripts/concertino/cleanup.sh`.

2. `core/roles/orchestrator.md`, the new `gate=` paragraph: "A resume states `agent_id=`; an executor, evaluator or skeptic one after the `pr` event, `reason=`." "one" reads as "resume", so a fresh spawn after the PR (the skeptic is only ever spawned fresh) would carry no reason, and the check would then name it. design.md D1 and the spec require it on a spawn or resume. Say so, for example "an executor, evaluator or skeptic spawn or resume after the `pr` event also states `reason=`". Keep the prompt no longer than origin/main's.

### Non-blocking Suggestions

- `openspec/changes/record-run-facts/workflow-state.md` is untracked and contains a local machine path; the lane's own notes already say to remove it before archiving.
