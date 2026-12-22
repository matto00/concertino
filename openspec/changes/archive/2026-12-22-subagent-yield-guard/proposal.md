## Why

A sub-agent orchestrator that ends its turn with a child still running is never woken again: the
child's result goes to the root session and the run stalls until a person notices. Prose has not
stopped it. The CON-146 spike (`spike-findings.md`) showed that a `SubagentStop` hook can block
that stop, and that the child's result then reaches the orchestrator.

## What Changes

- New opt-in config block `yieldGuard` (`enabled`, default `false`; `maxWaitMinutes`, default 240).
- New hook script `core/scripts/yield-guard.cjs`: records the background agents an orchestrator
  launches or resumes (`PostToolUse`), and blocks the orchestrator's `SubagentStop` while one of
  them is still running.
- `concertino sync` wires both hook entries into `.claude/settings.json` when enabled and removes
  them when disabled; `diff` shows the same; `doctor` warns when enabled but not wired.
- `docs/yield-guard.md`, a `yieldGuard` section in `docs/config-reference.md`.
- Claude Code only. Codex and OpenCode get nothing.
- CON-141's remainder is covered for the yield case: the outstanding child is read from the
  harness's own hook data, so no `agent.return` event is needed.

## Capabilities

### New Capabilities
- `orchestrator-yield-guard`: opt-in mechanical prevention of an orchestrator ending its turn with
  an outstanding child agent.

### Modified Capabilities

## Impact

`core/scripts/` (and the tracked `scripts/concertino/` copy), `lib/cli/` (settings planner, doctor),
`lib/config.js`, `config/concertino.schema.json`, types, docs, tests. A project that does not opt in
gets no hook; it does get the inert script file.
