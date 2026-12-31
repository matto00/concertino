## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `6eb2e2968d38a33ca4ffa377153fbf00707eb08f` against base `e682f0a5a203d24df981a95c630aec9f0d83f480`.

### Phase 1: Spec Review — PASS
Issues: none.

- Workflow test: the whole of `pr-ci.yml` is compared with the expected text, with one rejection case for each bypass in design D1. The older assertions are kept.
- Random case: only `cat >/dev/null` is added to the three fake judges. Checks M.1 to M.6 are unchanged.
- Temp folders: the runner gives each file its own `TMPDIR` and removes it; the two known leaks are fixed at source; the guard test covers paths around `TMPDIR`.
- Tasks are marked done and match the diff. No scope creep; no product code or shipped script changes. `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none blocking. No canonical standard is configured.

Evidence gathered in this review:

- Gate `test`, run with `--fresh`, 3 jobs on 3 cores: 207 of 207 files passed, 0 failed, 0 not run, 567.2s. The result is stored as reusable.
- The same run had a private, empty `TMPDIR`. The only entry afterwards was `node-compile-cache`; a bare `npm --version` in another empty folder creates the same entry, so it is npm's own and no test's.
- New tests without the fix: `test/runner.test.js` of this change against the base `test/run.js` gives 30 pass and 6 fail (the three folder tests and the three signal tests).
- The six test files that use `queue-fixture.js` or `answer-fixture.js`, run alone with `node --test` and an empty `TMPDIR`: 100 pass, 0 fail, folder empty afterwards.
- 500-run claim, checked from the stored log and not repeated: 500 passed, 0 failed, and the file hash the script recorded equals the hash of `check-pr-mergeable.test.sh` at the reviewed commit. The log of the unchanged case shows 486 passed, 14 failed.

Not checked here: Node 16 (CI covers it), and the `strace` measurement, which was not repeated.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- State a limit in the PR text (read from the code, not run). The workflow test runs inside the parts it guards. A `continue-on-error: true` on the `Self-test` step would also swallow that test's own failure in CI, so the required check would be green while the part's log shows the failure. A test inside the suite cannot close this; a local run of the gate does catch it. The "Done when" line (the test fails) is met.
- `test/scripts/tmp-leak-guard.test.sh`: the comment filter `(#|//|\*)` also skips a shell `case` arm that starts with `*)`, for example `*) mkdir /tmp/x ;;`. Skipping only `\*([[:space:]/]|$)` would keep block comments skipped and check such arms.

### Follow-up ideas (nothing filed)
- A CI check outside the test suite that rejects `continue-on-error` in `pr-ci.yml`, or a merge gate rule that reads the part checks as well as the required ones.
