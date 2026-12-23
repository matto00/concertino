## Why

With the local ticket provider, every ticket-state change commits in the main checkout and pushes to the remote, without being asked. Parallel runs race on the base branch, and a repository with no remote gets a failure note on every change (CON-232).

## What Changes

- **BREAKING (behaviour)**: `set-ticket-state.sh` no longer pushes by default. A new `ticketProvider.pushStateChanges` config key (boolean, default `false`) opts in.
- The script commits only when the checkout holding the ticket is on the base branch and clean; otherwise it writes the file, leaves it uncommitted, and says why.
- The check, write, commit and push run under one per-repository lock.
- `cleanup.sh` replays local ticket-state-only commits on top of the fetched base instead of escalating `diverged`, under the same lock. Without this, unpushed state commits would bring back the CON-90 escalation on every run.
- Tests and docs updated; the two assertions disabled by CON-102 are re-enabled with an explicit initial branch.

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `local-ticket-state-durability`: commit is conditional, push is opt-in, writes are serialised, cleanup tolerates unpushed ticket-state commits.

## Impact

`core/scripts/set-ticket-state.sh`, `core/scripts/cleanup.sh`, a shared lock helper under `core/scripts/lib/`, their rendered copies under `scripts/concertino/`, `lib/config.js`, `lib/cli/render.js`, `config/concertino.schema.json`, `docs/config-reference.md`, `core/scripts/README.md`, tests. No change to the agent guard, permissions or `.claude/settings.json`.
