## Evaluation Report — EVAL_CYCLES=2 (evaluation-10.md)

Reviewed head: `6dff07c957e539b0a75b773f1ef31e4fc2e36955`, base `54d4eb280a93c98cc6abc2aa207f09e976fa0c95` (the tip of `origin/main` as fetched). Scope: the diff since `14a90bc`: the merge of CON-335 (499890a) and 5480764.

### Phase 1: Spec Review — PASS

- All five notes of evaluation-9.md are done: tests for the three conditions, the origin of a stack's follow-up, what ends a stack, the extra known limit, and `baseRefName` in D12 and the spec scenario.
- No script of this ticket changed. The only script changes come from main, in `emit-event.sh` and `lib/gate-verdicts.cjs`.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from `npm-test-5480764.log`: node 5022 pass, 0 fail, 0 skipped; all 71 shell suites are in it and none reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `5480764`.
- Own run in the foreground: `stack-rule` 115/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**The new tests prove their cases.** Each condition removed in a scratch copy:

| Condition | Red |
| --- | --- |
| a form-hook record is no answer | h1, h3 |
| a failed lookup of the stacks refuses | g2 |
| the stack's final review must come after the rebuild | g3 |
| another base does not count after a merge by hand | g4.2 |

**Does CON-335 disturb a stack run?** No. The merge has no hand edits.

| What it brings | On a stack run |
| --- | --- |
| an `escalation.answered` event with `answer_source=form-hook` | no gate accepts it, for the stack or a member; the stack checks use the same function |
| the folder `form-answers/` in the run folder | the stack scripts read only `attempt-<k>.json`, the log and the reports there |
| the folder `.concertino/asks/` | beside `runs/`, not in it |
| `emit-event.sh`: a switch that only the hook sets | unset for the stack scripts, so they write as before |
| `doctor`: a check of the form hook | no stack script calls `doctor` |

I also ran it: an open stack got a question, a form record, a `form-answers/` folder and a registration. Its state stayed `open`, it still held its tickets, its worktree stayed clean, and readiness and the merge passed.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

None.
