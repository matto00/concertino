## Why

`setup-worktree.sh` derives each worktree's ports from the ticket number, and some results (6665, 6667, ...) are ports that browsers refuse, so the UI review cannot load the page.

## What Changes

- A derived dev or backend port that is on the browsers' blocked list is moved by a fixed large step; every other port is unchanged.
- The blocked list is plain data with its sources named, in `core/scripts/setup-worktree.sh` and its mirror `derivePorts()` in `lib/ui/screens/launchplan.js`.
- The two docs that state the port formula mention the step.

## Capabilities

### New Capabilities
- `worktree-ports`: the dev and backend ports a worktree gets can be opened in a browser

### Modified Capabilities

## Impact

`core/scripts/setup-worktree.sh` (and its tracked render `scripts/concertino/setup-worktree.sh`), `lib/ui/screens/launchplan.js`, tests, `docs/config-reference.md`, `docs/adapting-to-your-project.md`.
