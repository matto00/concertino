## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `b88c7c37d733a55abc5923dea9d77591cc2871d6`, base `c3e896833529181bfd54bcb80e102be16f77e169` (from `resolve-review-base.sh ... main origin`).

### What I verified (with evidence)
- Spawn-cwd guard: `READY ... branch=bug/fail-closed-bad-protected-paths/CON-222`.
- Diff read in full: `check-merge-readiness.sh` (core and rendered), `auditor.md`, `config-reference.md`, the test file. The rendered copy equals the core script apart from the sync marker line (`diff` after dropping line 2).
- Control flow of condition 4, read in the script: `node` exit 3 sets `PROTECTED_MATCH=1` and runs no diff. `fail` is not called, so the script exits 5 and cannot reach `PASS`. Precedence 1 > 5 > 4 is unchanged. The exit-3 branch sits before the `lib/config.js` require.
- Consumers: `merge-pr.sh` step 4 passes the readiness exit code through unchanged; the auditor table routes 5 to `ESCALATE`, with wording that covers a line naming a config value.
- AC1: string, object, number, boolean, `null`, `""`, `0` and `false` cases assert exit 5, empty stdout and the value in the `PROTECTED` line (P21), plus a long value (P22) and a consuming repo (P24).
- AC2: only `undefined` maps to `[]`; the empty-array path is untouched. The existing baseline cases passed, including the `git merge-base` call count for an empty list.
- AC3, fails before the fix: my own run of the head suite gave `261 passed, 0 failed`, exit 0. The same suite against the base commit's `core/scripts` (extracted with `git archive` into the scratchpad, selected with `CONCERTINO_TEST_SCRIPTS_DIR`) gave `232 passed, 29 failed`, exit 1: 24 in P21, 2 in P22, 3 in P24.
- AC4: exit 5, asserted by P21, P22.1 and P24.1.
- Gates: I ran all 65 segments of the `npm test` chain in chunks, at most 2 at once. Every segment reported `rc=0`. Segment 0 (`node --test`) reported 4839 tests, 4839 pass, 0 fail, 0 skipped. This includes `rendered-scripts-drift.test.sh`.
- `openspec validate fail-closed-bad-protected-paths --strict`: valid, exit 0.
- Debugging law: the root cause (every non-array read as `[]`) is visible in the base source, and the regression cases fail on it.

### Verdict: CONFIRM

### Non-blocking notes
- A non-object `agentMerge` (for example a string or array) still reads as "key absent", so protection nested inside it is silently lost. A misspelled key (`protectedPath`) is also silent at this layer. The design lists the first as a non-goal and the ticket covers only `protectedPaths`; it is a reasonable follow-up.
- `node`'s stderr is captured with `2>&1`, so a Node warning would appear inside the `(got: ...)` text. Cosmetic; the exit code is unaffected.
- No case combines a non-array value with a stale reviewed SHA. Precedence there comes from the shared `PROTECTED_MATCH` flag, read in source.
- I did not run extra mutants (truthiness test for presence, dropped flag): the in-place edit tool was not available to me. By reading the assertions, P21's `""`, `0`, `false` and `null` cases cover the first and every P21 exit-code case covers the second. That is reading, not a run.
- `doctor-base-branch.test.sh` sat with no new output for more than 10 minutes and then passed (`12 passed, 0 failed`). Nothing was killed. It does not exercise the changed files.

### Resources
Highest 1-minute load observed 8.01; lowest available memory observed 43 GB. One sampling gap of about 9 minutes occurred while waiting on the slow segment, longer than the 3-minute interval asked for.
