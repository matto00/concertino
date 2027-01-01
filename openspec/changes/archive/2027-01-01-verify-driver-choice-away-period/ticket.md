# CON-372: `concertino verify` accepts a driver's choice only from a time the owner was away

## Description
`concertino verify` calls a driver's choice on a marked question valid only when it was made while the owner was away.

**Why:** `concertino rule` checks that the owner is away before it records such a choice. `verify` does not, so one log line that says the driver decided reads as valid at any time. It passes no review and no merge, and it needs a line written into the log by hand. It is stated as a limit in the docs.

## Done when
* A driver's choice on a marked question, logged at a time when no away period was open, is not accepted by `verify`. (fails today)
* A choice made during an away period is still accepted after that period has ended, in the same way as today.
* When the away periods cannot be read, such a choice is not accepted.
* The driver's other decisions (extra review rounds, follow-up triage) are judged as before.
* The docs say what `verify` now checks, and what a forged log line can still do.

## Must not
* Accept anything that is refused today.
* Change when `concertino rule` or `concertino away` act.
* Let a driver's choice pass a review or a merge.

## Agent notes (not binding)
`core/scripts/lib/answer-verify.cjs` (`delegated`, `withoutRecord`) and `lib/ask/away.js` (`state`), which today knows only the latest opening. An opening counts only when `verify` of its own answer says it is the owner's. `docs/driver-rulings.md`, "Limits". The gate scripts use the same module, so check that they stay as they are. The pull request stays open for the owner.

## Delivery notes (not binding)
Use the away rules the code already has; do not write a second version. Think about several away periods, a choice at an edge, a missing or unreadable log, a hand-written time. Closing forged lines fully is out of scope. CON-343 runs on lib/next and core/roles/orchestrator.md: stay out. CON-345 (open PR) changes lib/ask: keep changes there local, no restyling. The repository's real `.concertino/` logs are live data: read only, and never run `concertino away|ask|rule|answer` against the main checkout.
