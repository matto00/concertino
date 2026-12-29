# CON-333: `concertino queue`: one descriptive queue per project

## Description

Anyone can see what is running, what comes next in order as lanes open, and why each ticket waits.

**Why:** Drivers keep the order by hand in long notes files. The live one is 232 KB and also holds logs, rules and questions. No program can read it, and a new session has to dig the order out.

## Acceptance criteria (Done when)

* `concertino queue` shows running tickets, then the planned ones in order, each with its state and a plain reason. `--json` returns the same.
* State (`running`, `needs-you`, `ready`, `waiting`, `held`, `landed`) is worked out on reading. Merging, starting or escalating a ticket changes it with nobody editing the queue.
* `add`, `set`, `move`, `drop`, `next` and `plan` work as designed. Every entry needs a "why", and every wait or hold a reason.
* Two sessions calling `queue next` at once get different tickets. A claim with no run after 15 minutes lapses.
* Killing a write midway leaves the old queue readable. An unreadable file is an error, never an empty queue.
* `concertino fleet --json` carries the queue.
* The fleet-driver skill uses it, and one full night in helio runs with no order kept in notes.

## Must not

* Store status in the file, start a lane, or run a command found in it.
* Let the queue clear a gate.

## Decide / Surfaces

Decide: none. Surfaces: none.

## Split criterion

"One full night in helio runs with no order kept in notes" can only happen after the merge. The fleet driver owns it and checks it then. This change delivers the other half: the fleet-driver skill uses the queue. The PR must say the helio night is still to be checked. Do not touch the helio checkout or `~/.claude`.

## Notes (may be stale)

Design: `docs/superpowers/specs/2026-12-28-queue-design.md` (a draft; where it disagrees with the code, the Done when and Must not above are binding and the design is not). The file is `.concertino/queue.json` in the main checkout, with changes logged in `.concertino/queue-log.jsonl`. The dashboard's old `.concertino/cache/queue.json` is unrelated. "Merged" must also hold for a run whose end was never logged (CON-269) and for a batch PR that names several tickets. The owner's personal `overnight-routine` skill already uses the queue when it exists.

`init` and `doctor` must treat the two new files as git-ignored working state (as CON-233 did for other working state). Another lane (CON-323) is changing shared files: put code in new files where natural, keep edits to shared files small and local, do not reorder or reflow. CON-323 introduces run ids `STACK-<n>`: do not build for them, but do not crash on an unrecognised id.
