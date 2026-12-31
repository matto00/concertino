## Why

The owner follows the fleet from the Claude Code fleet pane and cannot see what will run when a lane opens.
`concertino fleet --json` already carries the queue (CON-333); the pane does not draw it.

## What Changes

- The pane gets a read-only "Up next" list under the lane groups and the selected lane's detail, in the CLI's order and
  with its states.
- A missing, empty or unreadable queue each get their own line.
- The queue view gives queued entries without a stored title the run's ticket-document title, the same fallback the
  `concertino queue` text output already applies.
- A failure to load the queue code cannot fail the fleet snapshot.
- Plugin version 0.1.3 to 0.1.4.

## Capabilities

### New Capabilities

- `fleet-pane-up-next`: the fleet pane's read-only list of the project queue.

### Modified Capabilities

## Impact

`hooks/fleet-pane/`, `types/index.d.ts`, `lib/queue/state.js`, `lib/cli/fleet.js`, `.claude-plugin/plugin.json`,
`docs/queue.md`, tests.
