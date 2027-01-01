## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD 60d7d640f09da4ebc0c2e938333c8de5b7c95541 against base 6e93363d4f01b37a37d6813eb55ad1c43d2696c2 (`resolve-review-base.sh` with `main origin`).

### What I verified (with evidence)
- Read the full diff of `core/scripts`, `lib`, `docs` and `test`, plus `lib/ask/away.js`, `lib/ask/rule.js`, the reader in `lib/ui/store.js`, `lib/cli/verify.js` and the `verify` calls in `gate-verdicts.cjs` and `register.js`.
- The rendered `scripts/concertino/lib/answer-verify.cjs` equals the core file apart from the sync header (`diff`).
- Gate `test`: `REUSED`. The log `test-1798808922188-1471531.log` shows `npm test`, commit 60d7d640, 228 of 228 files passed, exit status 0.
- Spot check: `SPOT-CHECK PASS test`, a fresh run with 228 of 228 files passed (log `test-1798812590865-4103340.log`).
- The tests can fail (disposable `git archive` copy, `test/away.test.js`, baseline 57 passed, 0 failed). Each of these changes to `answer-verify.cjs` made at least one test fail: end inclusive; start exclusive; recursion guard removed; finite-time check removed; only the last driver line checked; close, owner-answer, later-opening and 12-hour ends each removed; run logs ignored; log read errors swallowed; the note check in `awayOpening` removed. One further mutation (`!opening || opening.noted` reduced to `!opening`) passed all 57, but it behaves the same, because a noted opening has no `since` and so gives a period that holds no time.
- Real `rule` then `verify` in temporary projects: a ruling reads 10 while away, and still 10 after `away close`, after an owner answer in another run, after a second answered opening and after an unanswered second opening. An unlistable runs folder gives 12 (`EACCES`). A stray file and an empty run folder in the runs folder change nothing.
- Live data, read only: old and new `verify` over every driver ruling in the main checkout's run logs. 15 escalations, all unmarked, all `driver -> driver`. No marked driver ruling exists there to compare.

### Acceptance criteria
1. A marked driver choice timed in no away period is refused: `withoutRecord` calls `allInAwayPeriods` after `delegated`; tests "never away", "before the start", and each end.
2. A choice made in a period is still accepted after it ends: periods are built for every verifying opening, with end tests for all four ends and the 12 hours; my real-`rule` probe agrees. The one limit is that the opening must still verify, so a removed transcript of the `start-away` answer gives 12. This follows "when the away periods cannot be read" and the ticket's note that an opening counts only when `verify` of its answer says it is the owner's; `docs/driver-rulings.md` states it.
3. Away periods that cannot be read: strict `readLog` and `readdirSync`; a missing away log gives no period.
4. Other driver decisions: `!policyRule(expected)` skips the new check; tests for an extra round and a triage; the 15 live rulings are unchanged.
5. Docs: `docs/driver-rulings.md` "Away" and "Limits", and the exit 10 row of `docs/form-answers.md`, match the code.

Must-nots:
- Nothing refused today is accepted: the only change to the judgement is an added refusal. The new `opening` option is set only by `awayOpening`, which acts on status `owner` alone, and a driver result is never `owner`.
- `rule` and `away` act as before: `state` keeps its own readers and the same conditions, now written through the shared predicates with identical bodies.
- No driver choice passes a review or a merge: `gate-verdicts.cjs` accepts only status `owner`.

Bug fix: the cause is stated in the ticket and proposal (`verify` never looked at away), and the "never away" test exercises the fixed path.

### Verdict: CONFIRM

### Non-blocking notes
- `docs/driver-rulings.md` "Limits" lists causes of an honest ruling reading as a mismatch. An `away close`, the 12 hours running out, or a second opening landing between `rule`'s check and its write would do the same as the form answer it names. The sentence does not claim the list is complete.
- `verify` of a marked ruling now verifies every past opening, and reads the transcript of each one that still exists. It will slow down as openings accumulate.
- For the owner, who merges: once Claude Code cleans up the transcript of a `start-away` answer, the marked rulings of that period read as exit 12. Before this change they read as 10 indefinitely.
