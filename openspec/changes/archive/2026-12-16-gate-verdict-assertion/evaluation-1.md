## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed at 1276b3a8aafd7981624651be4e7d62008c17ac20, base c9736a68ab507d23d6bf2b8c45602d949cee06fa (resolved live).

### Phase 1: Spec Review — FAIL

Acceptance criteria: A1, A2, A4, B1 and B3 are met. A3 cannot be met as written; D6, the README and the role text say so plainly. B2 and D3 are met except for the issues below.

Issues:
- The `slow` path still skips the evaluator after a double REFUTE (change request 1). The spec says the evaluator reviews every fix made after a final-gate REFUTE.
- An owner's recorded `proceed-to-delivery` is not seen when it was given in a multi-part escalation (change request 2). `evidence/history.md` states the opposite of what the log of HEL-1974 holds.
- A run can be hidden from `check-pr-mergeable.sh`, which then passes without checking any gate (change request 3). D1 says a recorded run is checked, never skipped.

### Phase 2: Code Review — FAIL

Gates I ran myself, one suite at a time, TMPDIR in the scratch folder:

| Suite | Result |
| --- | --- |
| check-gate-verdicts | 162 passed, 0 failed |
| check-merge-readiness | 230 passed, 0 failed |
| assert-phase | 136 passed, 0 failed |
| check-pr-mergeable | 163 passed, 0 failed |
| merge-pr | 320 passed, 0 failed |
| rendered-scripts-drift, rendered-copy, instrumentation-digest | 19, 37, 16 passed, 0 failed |
| auditor, opencode, codex-role, cwd-guard, standalone-triage, agent-guard, agent-merge-permission renders | all passed |
| sync-core-resolution, harness-identity, resolve-speed, squash-branch, tmp-leak-guard | all passed |

Base comparison, in a clone at c9736a6 with the same TMPDIR:
- The five bash suites persist-evidence, triage-followup, phase4-teardown-guard, check-agent-merge-permission and watchdog fail on both sides with the same failing case names.
- The node tests do not match exactly: 15 fail in the worktree and 10 on base. The 5 extra ones are all in `test/eject.test.js`. `full-suite.txt` says this. The cause it gives holds: the output folder lies inside the main checkout, so `concertino` renders the main checkout's `core/`. With TMPDIR in a separate git repo, `eject.test.js` gives 9 of 9. So no failure comes from this change.

Checked and found good:
- The moved stale comparison has the same steps, order, pathspec, exclusion and messages as the old one. Three differences: `git_child`, `BASE` passed in, and the pass when the reviewed commit is the shipped one and the base was not fetched (stated in D3). Exit order 1, 5, 4 is unchanged.
- No existing assertion was removed or weakened. The fixtures now hold complete runs. The two event counts in `assert-phase.test.sh` leave out only the events the fixture writes.
- All tracked copies equal their `core/` source.
- The pre-squash command renders with the prefix `openspec`, which is the right root (not `openspec/changes`).
- Lost ports: `run.start` does carry `dev_port` and `backend_port`.
- The rerun after the archive is covered by a test (X1 to X3) and the role text matches it.
- History: I ran the driver again over both repos. All counts are the same and every judged line is identical. Only two live helio runs (HEL-2161, HEL-837) have a newer head. I read four logs by hand: HEL-1700, HEL-1783 and HEL-2080 match the text, HEL-1974 does not.

### Phase 3: UI Review — N/A

No UI in this repo.

### Overall: FAIL

### Change Requests

1. **`core/roles/orchestrator.md:1004-1008`, `slow` speed, "Both `REFUTE`".** The text says: resume the executor, "then re-run **both** skeptics fresh". It leaves out the evaluator. This contradicts the new text at lines 926-934, the guardrail at the end of the file, D7, and the spec requirement "A gate can be run again at any point of delivery". A run that follows it reaches Delivery with a stale evaluator PASS, and then needs the evaluator and a final skeptic once more. Add the step: the evaluator is resumed and must PASS before the two skeptics run. Add a text case next to D11.

2. **An owner override given in a multi-part escalation is ignored, and the history check misreports the run that shows it.**
   - The log of HEL-1974 holds, after the latest final REFUTE, `escalation.answered` with `sub_answers` = `["proceed-to-delivery", ...]` and `answer_source` = `human`. The options offered were the exact three tokens. `core/scripts/lib/gate-verdicts.cjs:75` reads only `answer`, so the final gate stays refused.
   - The old readiness check ignored it too, but that only stopped the agent merge, and the owner merged by hand. With this change the same run can no longer open its PR or pass `check-pr-mergeable.sh`. That is a legitimate run locked out, and `sub_questions=` is a documented form in the orchestrator's own text.
   - Fix: let an `escalation.answered` event also count when its `sub_answers` (a JSON array, stored as a string) has an element that is exactly the gate's token. Keep all other rules: position after the latest verdict, a verdict of that gate needed, no evaluator override. Add tests for both gates, and for an element that only starts with the token (must not count).
   - If you prefer not to read `sub_answers`, the role text must say at both places (design and final escalation) that this question is raised alone with `options=`, never inside `sub_questions=`, and the README must state the limit.
   - In both cases correct `evidence/history.md:60-63` and the follow-up at lines 82-84. "No override of the form `proceed-to-delivery` was recorded" is false, and "right" is the wrong judgement for that run. If the script changes, run the history check again and commit the new raw output.

3. **`core/scripts/lib/find-run.sh:18-21` hides a run when its log has one line that is valid JSON but not an object.** `map(select(.kind == "run.start"))` raises a jq error on a number, a string or an array. The error is sent to `/dev/null`, the log is skipped, and `check-pr-mergeable.sh` prints "no run is recorded for branch ..." and goes on to `PASS`.
   - Probe: a run with only `run.start` gives exit 1 with all three gates named. After adding a line `42` to the same log the result is `PASS`, exit 0. `"abc"` and `[1]` do the same.
   - `gate-verdicts.cjs` already drops such lines, so the two readers disagree. The case is rare, but it is a skipped gate that passes on the human-merge path.
   - Fix: keep only objects (`select(type == "object")`) before reading `.kind`. Also, when jq fails on a log, refuse or say so instead of going on as if no run existed. Add a test beside B1, and refresh the tracked copy.

### Non-blocking Suggestions

- `core/roles/orchestrator.md:1253`: `<base-remote>` and `<base-branch>` stay as placeholders after the render, so the block is not quite the "one exact command" of D9. Pasted as it is, the shell reads `<base-remote>` as a redirect. `squash-branch.sh` in step 2 uses the same placeholders. Using `$REVIEW_BASE_REMOTE` and `$REVIEW_BASE_BRANCH`, which are recorded in `workflow-state.md`, would make it exact.
- The guardrail "Do not proceed to delivery without both ..." says the scripts refuse a run without a design or final `CONFIRM`. A recorded owner answer clears those two gates. Add "or the owner's recorded answer".
- `evidence/history.md` says "in four groups" and then lists three (A, B, C).
- The orchestrator text does not say how the added evaluator run after a final REFUTE counts. State whether it uses up `EXECUTION_CYCLES`, so a run that passed at its last cycle knows what to do with an evaluator FAIL there.

Follow-ups outside this ticket: none.
