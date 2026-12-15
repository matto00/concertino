## Why

Agents keep printing env files although every brief forbids it. Prompt text alone does not hold: 14 helio transcripts held live credentials, and later lanes still read `/proc/<pid>/environ`, ran `sbt "show Test/envVars"` and `source backend/.env`. CON-261, CON-286 and CON-247 ask for overlapping parts of one fix.

## What Changes

- New `core/scripts/agent-guard.cjs`: one PreToolUse guard that refuses env-file reads, `/proc/*/environ`, env dumps and (executor/evaluator only) in-place source rewrites.
- New `core/scripts/env-keys.cjs`: prints the key names of an env file, never a value. The sanctioned replacement for opening the file.
- `concertino sync` wires the guard into `.claude/settings.json`, `.codex/hooks.json` and `.opencode/plugins/`, merging with what is there. `concertino diff` shows it and `concertino doctor` checks it.
- New config section `agentGuard` (`enabled`, `refuseInPlaceEdits`), both on by default. Turning it off removes what sync added.
- New `core/scripts/redact-secrets.cjs`, applied by `persist-evidence.sh`.
- One shared standing rule rendered into all five role prompts, plus a fleet-driver lane-brief section.
- Docs: what the guard does, what it cannot catch, and the gap per harness.

## Capabilities

### New Capabilities

- `agent-read-guard`: the guard's rules, its failure behaviour, and how sync renders, merges and removes it per harness.
- `secret-redaction`: masking secret-shaped strings when evidence is persisted.

### Modified Capabilities

None. `persist-evidence.sh` keeps its whole contract for files with no secret in them.

## Impact

- `core/scripts/`, `core/roles/*.md`, `lib/cli/` (emit, diff, doctor, render, new `agent-guard.js`), `lib/config.js`, `config/concertino.schema.json`, `skills/concertino-fleet-driver/SKILL.md`, `docs/`, `package.json` test chain, tracked copies in `scripts/concertino/`.
- A consuming repo that tracks `.claude/settings.json` sees a diff there on its next sync.
- No new dependency.
