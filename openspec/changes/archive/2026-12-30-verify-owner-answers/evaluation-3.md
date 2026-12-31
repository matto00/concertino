## Evaluation Report — EVAL_CYCLES=0 (evaluation-3.md)

Reviewed HEAD b3acdd272a9345e3a705a635534f1ef72cd77de0 against 79841ee. Since evaluation-2.md: squash and archive,
main merged (CON-337, CON-331, CON-368), c6c6451 and f46db5c, and the last merge of main.

### Phase 1: Spec Review — PASS

Issues: none.

- The new `next-action` requirement matches `lib/next`: a refused review passes only through
  `gateVerdicts.ownerAnswer`, the gate check's own rule.
- Replay expectations: `test/next-replay.test.js` and `lib/next/replay-explained.js` do not differ from main.
  `docs/next-replay.md` gains one inference line. In the sweep the `finished` and "proceed sends the executor"
  invariants are stricter; `reviewed` now also takes a covered evaluator override.
- The last merge's combined diff is empty; the earlier one touched only the command lists.
- The rendered copies of the core files checked differ from `core/scripts/` by the generated header only.

### Phase 2: Code Review — PASS

Gate: `run-gate.sh CON-339 'test'` answered REUSED for commit b3acdd2. The log
(`.concertino/runs/CON-339/gate-logs/test-1798692688571-3948303.log`) ends "216 of 216 files passed, 0 failed,
0 not run", exit status 0.

The three findings:

1. Coverage by silence: with an override, `facts.js` takes a gate as covered only on a `COVERED <role>` line. A gate with
   neither that line nor `STALE` is a problem. `covers` prints it only when `STALE` and `FAILED` are both clear.
2. Older answer outliving a newer one: `splitSettled`, `letGo` and the gate status all go through `ownerAnswer`, which
   reads only the latest question offering the option after the verdict.
3. Another ticket's id: `ownerAnswer` refuses it (`isEscalationId` with the run's ticket).

`next` and `done` against the gate check: `finished` needs design cleared, and evaluator and final each `ok` or
`override` and covered. `done finished` calls `decide`. I found no path where they pass what
`check-gate-verdicts.sh` refuses.

The merge checks: the `""`, `offer` and `offer-in-stack` modes behave as before. `OFFER` replaces the former non-empty
mode test, and `compare` only wraps `covered` and keeps an earlier STALE. No merge, PR or stack caller passes `covers`,
which never prints `PASS`.

A way out stays stated: a stale override sends the review again, and a budget question still offers the extension and
`halt`.

### Phase 3: UI Review — N/A

No UI review is configured for this project.

### Overall: PASS

### Non-blocking Suggestions

1. `lib/next/decide.js`, the budget `raise`: after a typed "proceed" answer it asks the same question again, and `why`
   does not say that only a verified form answer passes.
2. `lib/next/decide.js`, `staleOverride`: when the refused code is unchanged but the override is stale (a spec change, or
   an answer about another commit), the review runs once more without a `budget.grant`, although the gate script's note
   says to extend first when the rounds are spent. It passes nothing.
3. Still open from evaluation-1.md: `refusedIn` in `stack.cjs`, the skipped unreadable `sub_questions` in `ownerAnswer`,
   and the "GATE = final" heading in `core/roles/skeptic.md`.
