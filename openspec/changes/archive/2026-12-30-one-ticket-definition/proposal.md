## Why

Tickets carry facts that go stale and decisions left open, and the only written ticket definition lives in one consuming project. Every concertino project needs the same outcome-first definition, and follow-ups filed by agents have to use it.

## What Changes

- New core source `core/commands/ticket.md`; `sync` renders it for Claude Code as `.claude/commands/concertino-ticket.md` and, for agents to read, `.concertino/ticket.md`, per ticket provider.
- A project adds its own ticket rules with `canonicalDocs` `bindTo: ["ticket"]`.
- `sync` leaves a hand-written `concertino-ticket.md` untouched and says so.
- The Claude Code orchestrator's `standalone` filing and section 17 of the fleet-driver skill point to the definition (`.concertino/ticket.md`).
- Planning binds on `Done when` and `Must not` only, with a stated reading of older tickets.
- `linear-tools.cjs` gains the search tool name.

## Capabilities

### New Capabilities

- `ticket-definition`: the rendered ticket definition, what it covers, how `sync` treats it, and what planning treats as binding.

### Modified Capabilities

- `followup-triage`: a standalone verdict files through the definition.
- `follow-up-policy`: the driver's filing instruction comes from the definition.
- `canonical-docs-binding`: `ticket` is an extra binding target.

## Impact

`core/commands/ticket.md`, `lib/cli/ticket-command.js` (new), `lib/cli/render.js`, `lib/cli/emit.js`, `lib/cli/diff.js`, `lib/cli/doctor.js`, `lib/config.js`, `config/concertino.schema.json`, `core/scripts/lib/linear-tools.cjs` and its tracked render, `core/roles/orchestrator.md`, `skills/concertino-fleet-driver/SKILL.md`, docs, tests. Existing tickets are not touched.
