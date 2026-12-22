## Why

`start-servers.sh` reuses any healthy server on the port whose process runs from this worktree (CON-165). It never asks whether that process was started from the current code, so a reviewer can be handed the previous cycle's binary and be told all is well.

## What Changes

- Each server the script launches gets a launch record: a fingerprint of the worktree's code at launch, the start configuration, and the identity (pid and start time) of the launcher and of the listener.
- A healthy server is reused only when the record matches the current code, configuration and listener. The log line names that check.
- Otherwise the script stops the old server (only processes it can show belong to this run) through `stop-servers.sh` and starts a new one; when it cannot show that, it fails loudly.
- The same rule applies to the frontend dev server.

## Capabilities

### New Capabilities

### Modified Capabilities
- `dev-server-process-identity`: reuse additionally requires proof that the server was started from the current code; an indeterminable process identity no longer permits reuse on the health check alone.

## Impact

`core/scripts/start-servers.sh`, `core/scripts/stop-servers.sh` (label scoping), their tests, `core/scripts/README.md`, the evaluator role text, and any committed rendered copies. Behaviour change: a server started by hand or by an older script is restarted once (or reported), not reused. No new dependency, no config key, no permission or agent-guard change.

Limitation: the check is on the code, not on build output. A start command that serves a prebuilt git-ignored artifact without building it can still be reused after a later rebuild; see design.md.
