# CON-216: concertino answer cannot target a specific escalation, and answer.json is write-once, so a second ruling on one ticket is silently impossible

## Description

`concertino answer <TICKET> "<value>"` has no way to name which escalation it answers: it always binds to the last `escalation.raised` in the log. `answer.json` is one file per ticket and is written once, so while two escalations are open only one ruling can be recorded, and only for the latest raise. In run CON-192 the owner ruled on three escalations and one ruling never reached the log.

Suggested in the ticket: an optional `--escalation-id`; storage per escalation (or an append-only answers log); fail loudly with the candidate ids when an answer cannot be attributed; `escalation.answered` carries the id it resolves.

## Acceptance criteria

1. Two escalations raised in one run can each be answered, and each `escalation.answered` references the correct `escalation_id`.
2. (Replaced by the owner's ruling of 2026-12-16, recorded on the ticket and in the run log; the original said "the oldest unanswered raise".) When several escalations are open and an answer names none, the command records nothing, exits non-zero, says that nothing was recorded, and lists the open escalations, each with a ready-to-run command that names its id. With exactly one open, it behaves as today.
3. An answer that cannot be attributed fails with a clear message listing candidate ids; it never silently attaches to the wrong raise.
4. A test covers the two-escalations-one-ticket case and **fails before the fix**.
5. Existing single-escalation runs keep working, and historical `answer.json` files remain readable.

## Driver constraints

- The new CLI must work with an older rendered emit-event.sh and with answer.json files already on disk; a test proves it.
- An answer to one escalation must never clear another gate.
- `--channel` behaviour is unchanged. No historical event is rewritten. emit-event.sh keeps its "always exits 0" contract (CON-215 is out), and CON-284 and CON-295 are out.
- CON-306 (one answer logged twice, the second time as a dashboard answer) is a separate ticket: do not fix it here and do not make it worse.
- Live helio lanes answer through this repository's main checkout: an answer that names an id must work, and every refusal exits non-zero and says that nothing was recorded.
