## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed: `e0bb2778eee36263aa72e1a1b43919a63b0c767d` against base `1f28b1735035983ce2e068f944d08afab0376322`.

### Phase 1: Spec Review — PASS
Issues: none blocking.
- AC1 and AC2 (the harness warning) are UNVERIFIED, as recorded in `ticket.md` under the owner's constraint. No attempt was made here to provoke or probe it.
- AC3 holds: nothing is deleted at archive time. A real `openspec archive` (1.10.0) in a fresh scratch repo gave R100 renames for every file of the change, `changed-files.md` included, one added spec, and no deletions.
- `openspec validate keep-handoff-through-archive --strict` passes. All tasks are marked done and match the diff. `CONSTRAINTS` is empty.

### Phase 2: Code Review — FAIL
Gates, run fresh in the worktree (`nice -n 19`):
- `node --test --test-concurrency=2`: 4874 pass, 0 fail.
- All 64 shell suites of `npm test`: exit 0. `squash-branch.test.sh`: 124 passed, 0 failed.

Red first, checked on an extract of the base commit with the new tests copied in:
- `test/archive-step.test.js`: the no-deletion test fails on the base, as it should.
- `squash-branch.test.sh`: 20a, 20d, 20f, 20g, 20h and 20i fail on the base; 20b, 20c, 20e and 20j pass.

Issue:
- **Scenario 20j does not test its claim** (`test/scripts/squash-branch.test.sh`, "20j index-only changed-files.md is still chosen and enforced"). It passes on the base script, which reads only `files-modified.md`. The script prints the whole staged file list, so `stray.txt` appears in the output of a refusal whichever declaration was read: choosing the legacy file refuses on `own-file.txt`, and the output still contains `stray.txt`. The `git_wt cat-file -e` half of the name selection in `core/scripts/squash-branch.sh` therefore has no effective test; no other scenario has an index-only `changed-files.md`. Dropping that clause would let the legacy file widen or replace the allowlist without a test failing (by reading the code and the base run; not run as a mutation).

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. Make 20j discriminate between the two declarations. For example, have `files-modified.md` declare both `own-file.txt` and `stray.txt`, and `changed-files.md` declare only `own-file.txt`. The correct script then refuses, and a script that fell back to the legacy file would pass and fail the scenario. Show that the new form fails on the base script.

### Non-blocking Suggestions
- `core/scripts/squash-branch.sh`: when neither file exists, the chosen name is `files-modified.md`, so the "no usable declaration" message tells the operator to append paths to the legacy file. That conflicts with `core/roles/orchestrator.md` ("unparseable/missing `changed-files.md`"). Consider selecting the legacy name only when it exists on disk or in the index. The rendered copy and the spec delta wording would need the same change.
- `specs/delivery-squash-guard/spec.md` (delta): two scenario titles still name `files-modified.md`.

### Evaluator note
A `sed -i` mutation of a scratch copy was refused by the agent guard (rule `in-place-edit`). The mutation check was dropped, not retried by another route.
