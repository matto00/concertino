# CON-232: set-ticket-state.sh commits to the main checkout and pushes to origin on every ticket-state change

## Description

With the local ticket provider, `core/scripts/set-ticket-state.sh` (around lines 156-172) commits the ticket file to the **main checkout** and then runs `git push origin`, every time a ticket's state changes.

In a fleet, every parallel orchestrator does this, so:

* they race on `main`;
* they push to the remote without anyone asking;
* with no remote configured, the push fails noisily.

**Seen in:** building the fleet-pane sandbox (`~/Development/concertino-sandbox`, which has no remote). A seed run calling the real script committed to `main` and attempted `git push origin`. The push failed only because there was no remote.

**Related:** CON-90 (local status write-back, marked done) and CON-102 (the "push rejected" test case). This looks like a regression or an unintended consequence of the CON-90 fix.

## Proposed (the ticket's acceptance criteria)

* Don't push by default; make pushing a config opt-in.
* Commit only when the main checkout is clean and on the base branch.
* If commits stay, serialise them with a lock.
* Update `test/scripts/set-ticket-state.test.sh` and the docs.

## Constraints carried from CON-90 (must still hold)

* A local-provider delivery run must not raise a spurious dirty-tree or diverged escalation at cleanup as a result of its own state write-backs.
* The state transition is durable, or the docs state plainly when it is not and why.

## Run constraints

* Tests must never push to a real remote: local bare repositories only.
