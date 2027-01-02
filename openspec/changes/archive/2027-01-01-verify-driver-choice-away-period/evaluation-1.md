## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed: 0230b3089d833827d900d1b8c010c05a2f9e74a2 against base 6e93363d4f01b37a37d6813eb55ad1c43d2696c2.

### Phase 1: Spec Review — FAIL
Issues:
- "The docs say what `verify` now checks, and what a forged log line can still do": one sentence of that text is false (change request 2).
- Task 2.2 is marked done, but its "fourth end" case does not test the fourth end (change request 1).
- The other "Done when" lines and "Must not" lines are met. No scope creep. The spec delta matches the code. `CONSTRAINTS` is empty. `plan-fixes.cjs list` printed nothing.

### Phase 2: Code Review — FAIL
Issues: the two below. No defect found in the product code.

Gate: `run-gate.sh CON-372 test` answered REUSED. I opened the log (`.concertino/runs/CON-372/gate-logs/test-1798805007526-1131289.log`): command `npm test`, commit 0230b308, 228 of 228 files passed, exit status 0.

The caller's claim ("judged as before, and `rule`/`away` act as before") holds:
- `gate-verdicts.cjs` accepts only status `owner`. The away check is reached only for a driver line, after `delegated` passes, and only when no policy rule matches the options. No gate-passing option set gets there.
- Extra rounds and triage match a policy rule and skip the new check.
- `lib/ask/rule.js` is unchanged. `away.js` `state` applies the same opening, note, limit, close and owner-answer tests as before, through the shared predicates. The inner `opening: true` flag changes only a driver result, which was never `owner`.
- The one indirect effect is the intended one: `concertino ask` (`register.js:114`) now also refuses an id whose marked driver line is outside a period.
- Read only, on the main checkout's logs: old and new `verify` over every driver-ruled escalation (15, all policy rulings, 0 marked) gave 0 differences.
- The rendered `answer-verify.cjs` differs from core only by the sync header line.

Mutation runs of `test/away.test.js`, on a scratch copy of HEAD: the end edge, start edge, close, owner-answer end, 12 hour limit, note, non-number `t`, every-line, strict-read and several-periods mutations each failed a test. The removal of the later-opening end did not (change request 1).

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. [proof] `test/away.test.js`, the case `['a later opening that does not verify', ...]`: it cannot fail. `answerLine` defaults to `answer_source: 'owner'`, so the "later opening" line is also an owner answer of another id, and the period ends through `isOwnerLineAfter`. Mutation: in `core/scripts/lib/answer-verify.cjs` replace `later || []` with `[]`; all of `test/away.test.js` still passes. That end is the only thing that stops this sequence from reading exit 10: a verified opening, then an unverifiable `start-away` line with no owner source, then a driver line. Fix: pass `{ t: end, answer_source: 'dashboard' }` in that case. I ran it: it passes on the code as it is and fails with the mutation. The product code needs no change.
2. [proof] `docs/driver-rulings.md`, "Limits": "after `concertino sync` changed the description of `start-away`" is false. `concertino verify` reads the policy of the installed concertino (`lib/cli/verify.js` requires `core/scripts/lib/answer-verify.cjs`, which reads the `answer-policy.json` beside it), not the project's rendered copy. Probe on a temporary project with a marked ruling inside a period: after changing `<project>/scripts/concertino/lib/answer-policy.json` the exit stayed 10; after changing the installed `core/scripts/lib/answer-policy.json` it was 12. Fix: replace that phrase with "after an upgrade of concertino changed the description of `start-away`".

### Non-blocking Suggestions
- No test covers an owner answer that is in the away log itself (for example a later `away open` answered `stay`). Mutation `const all = [away, ...` to `const all = [...` passes the whole file. The code is right; one case would hold it.
- Passing `configDir` to the opening's check has no test (dropping it passes). Only `ask-doctor` passes a `configDir`, and not for a marked question.
- For the owner: an older marked ruling also reads as a mismatch once Claude Code has cleaned up the transcript of the `start-away` answer. The docs say so; it is a limit on "still accepted after that period has ended".
