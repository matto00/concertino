## Why

What an orchestrator does between the first executor and the last review is a state machine written as prose. Nothing can
run it or test it. See `ticket.md`.

## What Changes

- New `concertino next <ticket> [--json]`: one action for building, the evaluator, the final review and their budgets,
  or a statement that the run's part is not covered.
- New `concertino done <ticket> <action-id> [--json]`: whether that action is on record.
- A replay of saved run logs through the same function, and its checked-in result `docs/next-replay.md`.
- No prompt, gate script or event changes. Nothing calls `next` yet.

## Capabilities

### New Capabilities

- `next-action`: the `next` and `done` commands and the replay.

## Impact

New files under `lib/next/`, `lib/cli/next.js`, tests and `docs/next-replay.md`. Small additions to `bin/concertino`,
`lib/cli/help.js` and `lib/cli/completion.js`.
