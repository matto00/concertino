## Why

The owner answers only through the driver's form. The terminal dashboard and the older answer paths are unused, and
about 16,500 lines exist only for them. Step 2 of `docs/superpowers/specs/2026-12-28-claude-code-only-design.md`.

## What Changes

- **BREAKING** `concertino watch`, its screens, launch pad, launch queue runner, presets, sessions view, settings,
  tmux handling, run controls and watch lock are removed.
- **BREAKING** `concertino answer`, `emit-event.sh --await`, `--wait-only` and `tui-attached.sh` are removed.
- Bare `concertino` prints the fleet snapshot (what `concertino fleet` prints).
- `concertino watch` and `concertino answer` exit non-zero and say what replaced them and what to run next.
- Cleanup prints the fast-forward warning and never asks.
- The fleet pane shows an open question and its options, with no controls to draft an answer.
- `/concertino-address-failure` is documented as a command the driver runs.
- `dashboard.*` config keys that only the dashboard read stay accepted and are ignored.

## Capabilities

### New Capabilities

- `agent-only-cli`: what the CLI, scripts and pane do once there is no terminal dashboard and no second answer path.

### Modified Capabilities

Dashboard-only capability specs are deleted and mixed ones are edited in place (the list and the rule are in
`design.md`, D8), as CON-330 did.

## Impact

`lib/ui/`, `lib/cli/`, `bin/concertino`, `core/scripts/` (`emit-event.sh`, `cleanup.sh`, `tui-attached.sh`),
`core/roles/`, `adapters/claude-code/`, `skills/`, `hooks/fleet-pane/`, `types/`, `config/`, docs, specs, tests,
the tracked rendered `scripts/concertino/`.

**Projects not yet synced** (helio and graft run older rendered files, and the `concertino` command is this
repository's main checkout): see `design.md` D2. The PR must not be merged before helio has synced and has no run
left on the older files.
