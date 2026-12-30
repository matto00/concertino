## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: fce30df52a15f9ef2418f62cd50c5387b215f2be against base 09e5ee74964de43e82cda4df0bd8309b8ecc07b6 (resolved live).

### Phase 1: Spec Review — PASS
Issues: none.

- The ticket's three rows are tested and end in FAIL on the stack path; the single-PR path gives FAIL as before. The change is inside `dropSuperseded`, which only the stack path calls.
- "Failed, then passed in a newer run" stays green (tested).
- D1 to D6 match the code. The cancelled-run decision is D4, with its reason.
- Tasks 1.1 to 3.1 are done. `openspec validate --strict` accepts the change. The MODIFIED requirement keeps every existing scenario.
- The diff holds the rollup module and its copy, tests and stubs, `docs/ticket-stacks.md` and the change dir. No config, gate or single-PR script changed. No local paths or private data in the committed diff.
- `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none.

Evidence, all run by the evaluator:

- Full `npm test` under `taskset -c 0,1 nice -n 19`: exit 0 (node tests 5049 pass, 0 fail; shell suites passed).
- New and changed tests against the base module (scratch copy): 48 pass, 14 fail, which matches the handoff.
- Mutants of the new conditions (scratch copy): 9 of 10 are caught. The survivor is in suggestion 1.
- "Nothing refused before may pass now": argued from the code, the only additions to the judged list are failed, cancelled or running entries, and `judge` returns before PASS on each. A random comparison of the old and new module (400000 stack inputs) found 2503 new PASS verdicts, none of which the old module refused, and 746 inputs the old module passed that are now refused.
- The rendered copy differs from core by its one sync header line.

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions
1. (fold in) `core/scripts/lib/ci-rollup.cjs`, the line `if (kind === 'success' || kind === 'neutral') return false;`: no test fails when the `neutral` half is removed. D1 states that neutral entries of a superseded run are left out. Removing it only refuses more, so it is not a safety gap. A case with an old SKIPPED entry of a name the newer run does not have would pin it.
2. (fold in, or discard) The header comments in `core/scripts/check-stack-readiness.sh:18` ("superseded workflow runs do not count") and `core/scripts/lib/ci-gate.sh:16` are now broader than the rule. They could point to `ci-rollup.cjs`.
3. (discard) Run order is read from run ids. A lower-id run that executes after a higher-id one without a re-run (for example, held by a concurrency group) is not detected. This is unchanged from before and named in the design's risks only for re-runs.
