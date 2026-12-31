## Why

`squash-branch.sh` accepts only full file names in `changed-files.md`, the executor is never told so, and the guard first runs after every review. A list written with braces or globs then stops a finished ticket at the owner.

## What Changes

- `core/roles/executor.md` step 4 names the documented form and what not to write.
- `squash-branch.sh` gives its two list refusals their own exit codes and fixed first words: `3` / `LIST-FORMAT` (the list has a line that is not in the documented form, or is badly handed over) and `4` / `LIST-UNDECLARED` (every line is in the form, so a file is simply not declared). What it accepts does not change.
- The orchestrator runs the existing guard as a check (`DRY_RUN=1`) before each evaluator run until the change has been archived, and sends a refusal back to the executor.
- At Delivery the same check runs before the squash: exit `3` goes to the executor (list only). Exit `4` and every other refusal still stop at the owner.
- That run passes `REVIEWED_RUN`: a refused file that differs from the reviewed commit is `4`, never `3`.

## Capabilities

### Modified Capabilities

- `delivery-squash-guard`: refusals are classified, and the guard runs before the reviews.

## Impact

`core/scripts/squash-branch.sh`, `core/roles/executor.md`, `core/roles/orchestrator.md`, their rendered copies, `test/scripts/squash-branch.test.sh`. No new dependency.
