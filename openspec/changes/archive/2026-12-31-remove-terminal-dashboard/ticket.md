# CON-345: Remove the terminal dashboard and the old ways to answer

## Description

The driver's form is the only place the owner answers, and concertino has no terminal interface.

**Why:** Since escalations got ids in September, none was answered only from the dashboard. About 16,500 lines exist only for it.

**Done when**

* `watch`, its screens, launch pad, queue, presets, sessions view and tmux handling are gone, with their tests and specs.
* `concertino answer`, `--await`, `--wait-only` and `tui-attached.sh` are gone.
* The fleet pane shows an open question but has no buttons to draft an answer.
* Bare `concertino` prints the fleet snapshot.
* Cleanup no longer asks about a failed fast-forward. It prints the warning it already has.
* `/concertino-address-failure` works when the driver runs it.
* `fleet`, `report`, `prune`, `validate` and the fleet pane still work in helio.
* The PR lists every test it removes, each for a removed feature.

**Must not**

* Remove a module that another command still uses.

**Decide:** none
**Surfaces:** public-contract, ci-merge

## Agent notes (as of 8af5024, may be stale; not binding)

Design: `docs/superpowers/specs/2026-12-28-claude-code-only-design.md`, step 2. Thirteen `lib/ui` modules are still needed elsewhere: escalations, fleet-ticket-cache, format, linear, reducer, retention, run-terminal, shquote, store, ticket-provider, ticket-text, ticket and tickets/local. `cleanup.sh` uses `tui-attached.sh` and `--await`.

"queue" above is the launch pad's queue runner (`lib/ui/queue.js`), not `concertino queue` (`lib/queue/`), which stays.
