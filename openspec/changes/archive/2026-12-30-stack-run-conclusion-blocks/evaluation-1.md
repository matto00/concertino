## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: `8b0add4d39476f723bf5b85fb4730dab9ff6d456`, base `e525fc82aabba0f19818b60f75fbdbcf2ca174f6`.

### Phase 1: Spec Review — PASS

- AC1 (a failed, cancelled or timed-out run blocks unless a newer run of the same workflow really ran and passed): met by `core/scripts/lib/ci-rollup.cjs` `dropSuperseded`. The reading of "really ran and passed" is design D3 and is written into the spec delta.
- AC2 (a test pins the skipped-plus-successful case): met. With `allRan: didRun` in place of `allRan: n.allRan && didRun` (mutated in memory only), 75 tests pass and 1 fails, the new one.
- AC3 (comments say what the code does): met in `check-stack-readiness.sh` step 4 and `lib/ci-gate.sh`.
- Must not change single-PR merges: `dropSuperseded` runs only when `opts.runs` is set, and `lib/ci-gate.sh` changes a comment only.
- Stack merging stays off: no config file is in the diff.
- CON-358: the check-entry filter is equivalent after the `ranAgain` / `ranAgainIn` refactor.
- Tasks are all marked done and match the diff. No scope creep. `CONSTRAINTS` is empty.

Issues: none

### Phase 2: Code Review — PASS

Gate: `run-gate.sh CON-366 test` answered `REUSED` (passed on `cc323eb`). The log shows `npm test`, 197 of 197 files passed, 0 not run, exit status 0, and the C13 case passing. `cc323eb..HEAD` differs only in `tasks.md`.

Probes:
- The new test file against the base module: 66 pass, 10 fail.
- Differential run of 1,500,000 random inputs, base module against new: no input that the base did not pass now passes, and no PASS has a running run or a bad run without a newer successful one of the same workflow and event.
- Rendered copies under `scripts/concertino/` differ from `core/` only by the sync header line.

Issues: none

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions

- `docs/ticket-stacks.md`, "Not tested against GitHub", bullet "A cancelled older `ci-complete`": one line was left much longer than the rest; rewrap it.
- A name that one run holds both as a skipped and as a successful check can never be matched by an identical newer run (`n.count` includes the skipped entry and `allRan` is false), so such a run's bad end is cleared only by re-running it. This only refuses more, and the docs give the way out.
