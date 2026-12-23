## 1. Workflow

- [x] 1.1 Add `fail-fast: false` under `jobs.test.strategy` in `.github/workflows/pr-ci.yml`, with a short comment naming CON-196 and the reason.

## 2. Verify

- [x] 2.1 Parse the YAML and confirm `strategy.fail-fast` is boolean `false` and the matrix is still `[16, 22]`.
- [x] 2.2 Confirm the diff of the workflow file touches only the `strategy` block.
- [x] 2.3 Run `openspec validate pr-ci-matrix-fail-fast-off --type change`.
