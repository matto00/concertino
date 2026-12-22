## Why

`.claude/settings.local.json` can hold secrets under `"env"`, and the agent guard does not protect it, so an agent can
print an API key into a transcript.

## What Changes

- The agent guard treats `.claude/settings.local.json`, in any directory including the home directory, as a protected
  file for Read, Grep and shell calls, including globs, symlink targets, copies and recursive directory walks.
- Refusals for this file name a safe route: test the variable by name.
- The secrets rule in the role prompts, the fleet-driver skill (section 19) and `docs/agent-guard.md` name the file.

## Capabilities

### New Capabilities

### Modified Capabilities
- `agent-read-guard`: the set of protected files gains `.claude/settings.local.json`.

## Impact

`core/scripts/lib/guard-paths.cjs`, `core/scripts/lib/guard-shell.cjs`, `core/scripts/agent-guard.cjs`,
`lib/cli/render.js` (secretsRule block), `skills/concertino-fleet-driver/SKILL.md`, `docs/agent-guard.md`, tests.
Consuming repos get it on their next `concertino sync`.
