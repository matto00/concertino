## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit c51c2e67692438a914cc7e27cf0fd5919e9632e9 against base 1b4cb07.

### Phase 1: Spec Review — FAIL
Issues:
- design.md D5 says the per-file time limit has "at least 3x room over the slowest file", from measured CI and loaded-machine times. `test/run.js` has `TIMEOUT_SEC = 900`. In attempt 1 of CI run 52696306051 (sharded, 4 at a time) `merge-stack.test.sh` took 358.9 s on Node 16 and `stack-review-reservations.test.sh` 352.3 s. That is 2.5x, not 3x.
- `proof/README.md`, "Slowest files", says the limit "leaves more than 4x". That rests on the old sequential logs and is not true of the parallel CI run.

Everything else checked:
- Both "must not" lines hold. The four `stack-review-*.test.sh` files are contiguous ranges of the old file, in order. The only lines that moved are helper definitions and `STACK_GET`/`UNSTACK`, now in `lib/stack-review.sh`; the only lines dropped are the old header and source line. No wait or case changed. No other existing test file is touched.
- File lists, recomputed from the base: 190 old, 194 new; only `stack-review.test.sh` is gone, and the five new files are the four parts and `runner.test.js`.
- Check lines, recomputed with `compare.js` from the logs of CI runs 52685591022 and 52696306051 attempt 1: 6225 old and 6225 new on both versions. The one differing line is a check renamed by CON-340 on main. Node 22 tests: 5081 to 5114, which is +34 from `rule.test.js` and -1 in `answer-targets.test.js`, both from main. The local branch log against the baseline gives 5081 and 5081, no difference.
- ALONE holds two files, each with its reason written down. LEFT_OUT is empty.
- The check names `test (16)` and `test (22)` are kept, and each aggregates its own version's parts.
- Task 4.3 is open as expected (three CI runs in a row and five full runs are still being recorded). The ticket's three-run criterion is therefore not yet shown; attempt 2 was in progress at review time.
- CONSTRAINTS is empty.

### Phase 2: Code Review — PASS
Issues: none.
- Gate: `run-gate.sh CON-362 'test'` answered REUSED (commit 6de4cb9; HEAD differs only in `proof/README.md`). The log was read: command `npm test`, "194 of 194 files passed, 0 failed, 0 not run", 741.7 s, exit status 0.
- Spot check: `node --test test/runner.test.js` run fresh, 20 of 20 pass.
- CI attempt 1: 95 and 100 files per version, all passed.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. `test/run.js`: raise `TIMEOUT_SEC` from 900 to 1200 (3.3x the slowest measured file), and change "900s per file" in `CONTRIBUTING.md` to match. (If 900 is to stay, amend D5 with the real margin and the reason for accepting it.)
2. `openspec/changes/parallel-test-runner/proof/README.md`, "Slowest files": replace the "more than 4x" statement with the sharded CI figures (slowest about 359 s) and the resulting margin.

### Non-blocking Suggestions
- `stop-servers.test.sh` leaves processes running; the runner stops them and prints a note (seen in CI on both versions). Worth a follow-up.
- `HINTS` for `merge-stack` and the `stack-review` files are below the sharded CI times; only balance depends on it.
