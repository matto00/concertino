## Why

Delivery commands that run hooks, tests or CI waits often exceed the Bash tool's 120s default. The harness moves them to the background and the agent ends its turn, so the run stalls until a human nudges it (CON-184: 4 of 5 helio runs).

## What Changes

- A single long-command rule, rendered from one source into all five role docs on every harness.
- On Claude Code it requires `timeout: 600000` on the listed commands; on Codex and OpenCode it requires the harness's longest per-call timeout.
- It says what to do when a command is backgrounded anyway: wait in-turn, never start a duplicate, never end the turn.
- The orchestrator's example `await-sentinel.sh` call (900s, longer than any foreground call) is corrected to fit one call.

## Capabilities

### New Capabilities

- `long-command-timeouts`: rendered role docs require a long per-call timeout on hook-, test- and CI-running commands and define in-turn recovery.

### Modified Capabilities

## Impact

`lib/cli/render.js` (new block), `core/roles/*.md` (placeholder and the sentinel example), one new Node test. No script, settings or agent-guard change.
