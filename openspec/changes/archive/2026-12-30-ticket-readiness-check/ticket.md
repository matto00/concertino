# CON-336: `concertino ticket check`: say whether a ticket is ready to start

## Description

Before a lane starts, one command says whether its ticket can be worked on without asking anyone.

**Why:** Six open helio milestone tickets were sampled and none could start cleanly: some had unbuilt blockers, others described a model that no longer exists. The run finds that out hours in.

## Acceptance criteria (Done when)

* `concertino ticket check <ID>` passes a ticket that has every required part, `Decide: none` and no open blocker.
* It fails, naming each reason, when a part is missing, a decision is open, a blocker is not done, mechanical work has no check command, or a line or migration number appears outside the notes.
* It has `--json` and a documented exit status, and reads tickets without any MCP tool.
* The driver runs it before dispatch. `concertino queue next` passes over a ticket that fails and shows why.

## Must not

* Edit the ticket.
* Judge whether the goal is a good idea.

## Decide / Surfaces

**Decide:** none
**Surfaces:** none

## Agent notes (as of 8af5024, may be stale)

Design: `docs/superpowers/specs/2026-12-28-ticket-format-design.md`, "Rules". `follow-up-policy.cjs` and `ticket-lookup.cjs` already read Linear with an API key. Tickets in the old format will fail, which is the cue to bring them up to date at pickup.
