## Why

A lane can start on a ticket that cannot be worked without asking someone (open blocker, open decision, missing parts), and the run finds that out hours in. The ticket definition (CON-332) is now in core, so a script can check it before dispatch.

## What Changes

- New command `concertino ticket check <ID> [--json]`: ready (exit 0), not ready with every reason (exit 3), could not be checked (exit 2). Reads Linear by API key or GitHub by `gh`; never writes.
- `queue next` checks the ticket it is about to claim, passes over one that is not ready and keeps the reason on the entry; a ticket that could not be checked is never handed out.
- The definition says how mechanical work is marked (tracker label `mechanical`), so "no check command" can be decided.
- Fleet-driver skill and docs: run the check before a new dispatch.

## Capabilities

### New Capabilities
- `ticket-readiness`: the check, its rules, outcomes, JSON form and providers.

### Modified Capabilities
- `ticket-queue`: claiming the next ticket includes the readiness check.
- `ticket-definition`: adds how mechanical work is marked.

## Impact

`lib/ticket/` (new), `lib/cli/ticket.js` (new), `lib/cli/queue.js`, `bin/concertino`, help and completion, `core/scripts/lib/ticket-lookup.cjs` (exports its HTTP transport; tracked copy re-rendered), `core/commands/ticket.md`, fleet-driver skill, docs. No new dependency. `lib/queue/state.js` is not changed.
