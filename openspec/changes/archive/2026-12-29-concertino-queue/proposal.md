## Why

Fleet drivers keep the order of work by hand in long notes files that no program can read. One project-level queue that records intent only, with state worked out from run logs and git on every read, lets anyone see what is running, what is next and why each ticket waits.

## What Changes

- New `concertino queue` command: `queue [--json]`, `add`, `set`, `move`, `drop`, `next`, `plan`.
- New working files in the main checkout: `.concertino/queue.json` (atomic writes, under a lock) and `.concertino/queue-log.jsonl`.
- Worked-out states `running`, `needs-you`, `ready`, `waiting`, `held`, `landed`, each with a plain reason.
- `concertino fleet --json` gains a `queue` field.
- `doctor` checks that the two queue files are git-ignored (`init` already ignores `.concertino/*`).
- The fleet-driver skill uses the queue instead of keeping the order itself.

## Capabilities

### New Capabilities
- `ticket-queue`: the per-project queue file, its commands, derived states, claims, and its place in the fleet snapshot.

### Modified Capabilities

## Impact

New: `lib/queue/`, `lib/cli/queue.js`, `test/queue-*.test.js`, `docs/queue.md`. Small local edits: `bin/concertino`, `lib/cli/{help,completion,fleet,gitignore}.js`, `skills/concertino-fleet-driver/SKILL.md`, `README.md`. No new dependencies, no change to gates or scripts.
