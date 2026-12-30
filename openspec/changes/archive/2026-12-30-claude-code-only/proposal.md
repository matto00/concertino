## Why

Every logged run used Claude Code. Carrying Codex, OpenCode and Ollama routing puts an exception in every rule,
prompt and renderer.

## What Changes

- **BREAKING** `adapters/codex`, `adapters/opencode`, their emitters, guard wiring, CLI choices, doctor checks and
  docs are removed. `providers.ollama` (all routing, the gateway, the `provider:` label) is removed.
- **BREAKING** The per-ticket `harness:` label, `validate --ticket`, and harness detection are removed. `run.start`
  no longer carries `harness` or `provider`.
- **BREAKING** `setup-worktree.sh` takes `<TICKET_ID> <BRANCH> [SPEED] [STACK_MEMBERS]`; `resolve-speed.sh` takes
  `[SPEED]`.
- A config that names a removed harness or provider is refused with file, line and what to delete.
- The dashboard stays, without its harness and provider choices.
- The tracked OpenSpec skill and command files under `.codex/`, `.opencode/` and `.cursor/` are removed.

## Capabilities

### New Capabilities
- `claude-code-only`: one supported harness, and the refusal of configs that name a removed one.

### Modified Capabilities
None as delta files. Specs of removed behaviour are deleted or edited directly in this change (design.md D8).

## Impact

`core/`, `lib/`, `adapters/`, `config/`, `bin/`, `test/`, `docs/`, `openspec/specs/`, `package.json`, plugin manifests,
tracked `scripts/concertino/` copies.
