## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed head: f49eee325402c1f7a6e0261b60254812bac9de87, against base 05b675401e49ddabe07ea35500fd0f506551cdf9.

### Phase 1: Spec Review — FAIL
Issues:
- D3 says one function answers why a passing verdict does not count, that `lib/next` uses it, and that the search for an earlier use of a report takes the whole log. `decide.js` calls that function with the log that has repeats removed (change request 1). `skeptic-design-6.md` states that `decide.js` hands over the whole log; it does not.
- Otherwise: every "Done when" item is implemented, the tasks match the diff, and the spec deltas match the behaviour. No scope creep found. D4 says what happens to runs under way, in `design.md` and `core/scripts/README.md`.

The point of the last design review (skeptic-design-6.md, request 1), which task 2b.5 implements, holds in code: `late-refusal`, `refusedIn` and `stack.cjs final` each pick from their slice and hand the whole log to the search. It is also covered by tests that can fail: with the whole-log hand-off removed by a preload (on a scratch copy), `test/stack-verdict-clean.test.js` goes from 7 passed to 5 passed, 2 failed ("final and late-refusal: a report used before a restart does not count" and "refused-in: a report used before the stack run restarted does not count").

### Phase 2: Code Review — FAIL
Gate: `run-gate.sh CON-352 test` answered `REUSED test` for commit f49eee32. The stored log ends `test runner: 224 of 224 files passed, 0 failed, 0 not run` and `exit status: 0`; the recorded command is `npm test`. No suite was started by this review.

Checked and found in order:
- The rendered copy under `scripts/concertino/` differs from `core/scripts/` only by the generated header line, for each changed file.
- The D5 rows each have a test that shows the failing `git` call was reached.
- Stack reviewers write into the review directory outside the stack's worktree, so their reports do not make it unclean.

Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. [behaviour] `lib/next/decide.js` passes `events` (which is `withoutRepeats(raw)`) to `verdicts.unclean` at all three call sites: `finalVerdicts`, `noVerdict` and the `if` below it. A verdict recorded as not clean that is also an immediate repeat is dropped from `events`, so `decide` cannot see that its report was used. The gate check, `done.js` and the stack readers search the raw log and do see it.
   - How it fails: an evaluator `PASS` with report R recorded `clean: true`; the same emit again within 60 seconds recorded `clean: false`; later the same report emitted again, clean. The gate check answers `fail` ("its report was already used by a verdict not recorded as clean"). `unclean(withoutRepeats(raw), last)` answers `false` while `unclean(raw, last)` answers `true`. With the state helpers of `test/next-decide.test.js`, `decide` answers `raise`, "the evaluator review of HEAD is reported stale", instead of asking for the review again.
   - Fix: pass `raw` to `verdicts.unclean` at the three sites in `lib/next/decide.js` (the verdict objects are the same ones, so the lookup by identity still works). Add a red-first case in `test/next-decide.test.js` with the three verdicts above that expects the evaluator to be asked again ("report already used").
   - Scope: the sequence needs three emits of one report, and the gate check still refuses it, so no unreviewed code can ship by this.

### Non-blocking Suggestions
- `workflow-state.md` in the change folder is untracked and holds local paths. Keep it out of anything published, or remove the paths before delivery.
