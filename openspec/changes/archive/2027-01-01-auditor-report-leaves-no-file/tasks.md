## 1. Implementation

- [x] 1.1 Add a script-level test that takes the report path and the persist flags for a single PR from
  `core/roles/auditor.md`, then in a scratch repository with an archived change runs the write, persist and verdict
  steps twice: no new line in `git status`, `clean: true`, two different saved reports both named by their verdict's
  `ref`. It fails on the unchanged role. Put it where the test runner picks it up.
- [x] 1.2 Edit `core/roles/auditor.md`, "Step 1: Write report" and the persist call, as design decisions 1, 2 and 4
  say. Keep the change local (CON-345 also edits this file). Change no verdict rule.

## 2. Verify

- [x] 2.1 The new test, the role-text tests and the full test suite pass.
