## 1. Shared away rules

- [x] 1.1 Move the opening rule and the end rules into `core/scripts/lib/answer-verify.cjs`; rebuild `lib/ask/away.js` `state` on them with unchanged behaviour (existing away tests pass untouched)

## 2. Verify

- [x] 2.1 Refuse a marked driver ruling whose time is in no away period, with strict log reading and no recursion
- [x] 2.2 Tests in temporary projects: never away; before the start; exactly at the start; after each of the four ends and exactly at an end (the fourth: a later `start-away` line that does not verify ends the period, and a choice before it is still accepted); still accepted after a period ended; an earlier of several periods; an opening with no verifiable record or with a note; missing and unreadable away log, unreadable run log; a non-number `t`; a policy ruling (extra round, triage) with no away period still exits 10

## 3. Docs and checks

- [x] 3.1 Rewrite the "Limits" text of `docs/driver-rulings.md` (what `verify` checks; a forged time inside a real period still passes; edited or pruned logs; lost transcript; a changed `start-away` description makes older rulings read as mismatch); check other docs and `core/scripts/README.md` for statements now wrong
- [x] 3.2 Confirm the gate scripts judge as before (their tests pass; `gate-verdicts.cjs` uses only status `owner`)
- [x] 3.3 Read only: run the changed `verify` function against the main checkout's existing driver rulings on marked questions and report whether each result is the same as before
