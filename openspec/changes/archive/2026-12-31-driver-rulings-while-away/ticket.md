# CON-365: The driver can record small, reversible choices while the owner is away

## Description

At night a lane with a small internal question goes on, and in the morning the owner sees each choice the driver made and
can reverse it.

**Why:** The owner lets the driver decide internal choices that are easy to undo while they sleep. Since CON-340,
`concertino rule` accepts only follow-up triage and one extra round per gate, so a lane with any other question waits
until morning.

## Done when

* `concertino rule` accepts a choice between options that the raising agent marked as internal and reversible, with a
  reason, but only while the owner is away.
* "Away" is opened and closed on the owner's word, is written in the log with its times, and ends by itself after a limit.
* A question is refused, and stays the owner's, if it passes a refused gate, halts a run, has several parts, was not
  marked, or touches something the user of the product sees, security, data, cost, dependencies, permissions, merge rules
  or scope.
* One command lists every driver ruling since the owner went away: ticket, question, choice, reason and how to undo it.
* The reviewers' reports and the fleet pane show such a ruling as the driver's.

## Must not

* Clear any gate.
* Apply while the owner is there.
* Let the agent that raises a question widen what the driver may decide by how it words the options.

## Notes

Decide: none. Surfaces: ci-merge. The owner's `overnight-routine` skill already says: record with `concertino rule`, and
park the lane if it refuses. It needs no change when this ships. The mark comes from the raising agent, so say plainly
what it can and cannot prove.
