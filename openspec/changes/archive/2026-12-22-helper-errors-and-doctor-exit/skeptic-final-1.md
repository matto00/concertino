## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `cd1d441ca1188cd444a781c6707e742ea25f3476` against live base `9d48f0be5b4ca67a0af49df30a3b175c9e058fc6`.

### What I verified (with evidence)

- `assert-helpers.test.sh` on HEAD: rc 0, "297 passed, 0 failed". With `ASSERT_HELPERS_SRC` set to the base `test/scripts` (git archive into scratch): rc 1, "138 passed, 159 failed". AC2 holds.
- Every shell suite the diff changes, run at this HEAD, nice 19, one at a time: all rc 0 (for example merge-pr 320/0, check-merge-readiness 230/0, emit-event 326/0, cleanup 259/0, start-servers-freshness 67/0, doctor-artifacts 17/0).
- Node suite, `--test-concurrency=2`: 4813 tests, 4813 pass, 0 fail.
- AC3: the contract is in `lib/cli/help.js`, a comment at the exit in `lib/cli/doctor.js` and `docs/quickstart.md`; `doctor-artifacts.test.sh` asserts exit 0 on drift, exit 1 on invalid config JSON, and the help text. The `fail()` sites in `doctor.js` (lines 319, 336, 349, 355, 361) match the wording.
- AC4: not applicable, doctor stays advisory.
- Read `lib/assert.sh` and the new test in full, and grepped all test-script function definitions for searches and discarded stderr. Converted counters used in numeric comparisons (`escalation-kill-window:409`, `watch-smoke:132`, `_polled_to`) fail closed on the token.
- UI: none.

### Verdict: REFUTE

One narrow gap, reproduced.

### Change Requests

1. `test/scripts/start-servers-freshness.test.sh:53`: `pid_of() { tr -dc '0-9' <"$PIDS_DIR/$1.pid" 2>/dev/null; }` still discards stderr and returns empty when it could not look, and that empty value passes assertions. Probe, using the real `pid_of` and `alive` definitions cut from the file, with `PIDS_DIR` pointing at a missing directory:

   ```
   B1=[] rc=1
   'unchanged: same backend pid' -> PASS
   'old pid gone' -> PASS
   ```

   The sites are line 76 (empty equals empty) and lines 102, 103, 127, 134, 145 (`alive ""` answers "no", which is the expected value). Line 211 and line 228 have the same empty-equals-empty shape.

   This contradicts AC1 and the spec requirement "A failed read is not an empty answer". The reason `design.md` gives for leaving `pid_of` unconverted ("every call site compares with a non-empty expected or earlier value") is false here: the earlier value is never checked to be non-empty.

   Required: a failed or empty pid read must not satisfy any of those checks. For example, have `pid_of` return the library token when it cannot read the file (no `2>/dev/null`), and make `alive` answer something other than `yes`/`no` for an argument that is not a number (the token alone is not enough, because `kill -0` on it also answers "no"). Add the case to `assert-helpers.test.sh` so it fails on the current definitions, and correct the "Not converted" bullet in `design.md`.

### Non-blocking notes

- The other readers named in that bullet (`lock_pid`, `run_end_ticket`, `manifest_list`, `list_files`) are compared with values that are non-empty at the sites I read, so I ask for no change to them.
- `harness-identity.test.sh:414` is an inline negative check over `run_field`; the positive check on the line above covers the same read. Inline assertions are a stated non-goal.
- `merge-pr.test.sh:254-255` expect "0" from `sed ... calls.log | grep -c`, so a missing log would pass them. These are inline, so outside this ticket; line 253 reads the same log and expects 1.
